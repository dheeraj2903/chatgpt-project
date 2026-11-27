import { Server } from "socket.io";
import * as cookie from "cookie";
import jwt from "jsonwebtoken";
import userModel from "../models/user.model.js";
import chatModel from "../models/chat.model.js";
import * as aiService from "../services/ai.service.js";
import messageModel from "../models/message.model.js";
import { createMemory, queryMemory } from "../services/vector.service.js";

const initSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 10 * 1024 * 1024, // 10 MB so PDF/image base64 attachments up to 5 MB are not dropped
    cors: {
      origin: ["http://localhost:5173", 
        "https://chatgpt-project-duvl.onrender.com"
      ],
      allowedHeaders: ["Content-Type", "Authorization"],
      // methods: ["GET", "POST"],
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const cookies = cookie.parse(socket.handshake.headers?.cookie || "");

    if (!cookies.token) {
      return next(new Error("Authentication error: No token provided"));
    }

    try {
      const decoded = jwt.verify(cookies.token, process.env.JWT_SECRET);

      // socket.user = decoded; ye bhi kar sakte sahi hai

      const user = await userModel.findById(decoded.id || decoded._id);

      if (!user) return next(new Error("Authentication error: User not found"));

      socket.user = user;

      next();
    } catch (err) {
      next(new Error("Authentication error: Token Invalid"));
    }
  });

  io.on("connection", (socket) => {
    console.log("Connected:", socket.id, socket.user.email);

    // [STUDY NOTE]: Per-socket AbortController — tracks the active Gemini stream so `stop-generation` or socket
    // disconnect can abort in-flight generation cleanly without wasting tokens.
    let activeAbortController = null;

    socket.on("disconnect", (reason) => {
      if (activeAbortController) {
        activeAbortController.abort();
        activeAbortController = null;
      }
      console.log("Disconnected:", socket.id, reason);
    });

    socket.on("stop-generation", () => {
      if (activeAbortController) {
        activeAbortController.abort();
      }
    });

    socket.on("ai-message", async (messagePayload) => {
      console.time("TOTAL");

      // [STUDY NOTE]: Pinecone .toString() ID casting — converts Mongoose ObjectIds to plain strings so Pinecone
      // vector IDs and metadata filters match reliably across chats without BSON serialization issues.
      const userIdStr = socket.user._id.toString();
      const chatIdStr = messagePayload?.chat?.toString();
      const userContent = (messagePayload?.content || "").trim();
      const mode = messagePayload?.mode || "general";
      const attachment = messagePayload?.attachment || null;
      const isRegenerate = Boolean(messagePayload?.regenerate);
      const editMessageId = messagePayload?.editMessageId || null;

      if (!chatIdStr || (!userContent && !attachment && !isRegenerate)) {
        socket.emit("ai-error", { message: "Invalid message payload" });
        return;
      }

      if (activeAbortController) {
        activeAbortController.abort();
      }
      const abortController = new AbortController();
      activeAbortController = abortController;

      try {
        // [STUDY NOTE]: WebSocket chat ownership IDOR check — ensures the authenticated socket user owns `chatIdStr`
        // before loading history, querying vector memory, or persisting new messages.
        const ownedChat = await chatModel.findOne({
          _id: chatIdStr,
          user: socket.user._id,
        });
        if (!ownedChat) {
          socket.emit("ai-error", {
            message: "Chat not found or access denied",
            chat: chatIdStr,
          });
          return;
        }

        let vectors = null;
        let userMessageId = null;

        if (isRegenerate) {
          const latestMsg = await messageModel
            .findOne({ chat: chatIdStr })
            .sort({ createdAt: -1 });
          if (latestMsg && latestMsg.role === "model") {
            await messageModel.deleteOne({ _id: latestMsg._id });
          }
          const lastUserMsg = await messageModel
            .findOne({ chat: chatIdStr, role: "user" })
            .sort({ createdAt: -1 });
          const textForVector = lastUserMsg?.content || userContent || "context";
          vectors = await aiService.generateVector(textForVector);
        } else {
          if (editMessageId) {
            const targetMsg = await messageModel.findOne({
              _id: editMessageId,
              chat: chatIdStr,
              user: socket.user._id,
            });
            if (targetMsg) {
              await messageModel.deleteMany({
                chat: chatIdStr,
                createdAt: { $gte: targetMsg.createdAt },
              });
            }
          }

          const storedText =
            userContent || (attachment?.name ? `Attached: ${attachment.name}` : "");

          console.time("USER MESSAGE");
          const [message, generatedVectors] = await Promise.all([
            messageModel.create({
              chat: chatIdStr,
              user: socket.user._id,
              content: storedText,
              role: "user",
              attachmentName: attachment?.name || null,
              attachmentType: attachment?.mimeType || null,
            }),
            aiService.generateVector(storedText),
          ]);
          console.timeEnd("USER MESSAGE");

          vectors = generatedVectors;
          userMessageId = message._id.toString();

          socket.emit("ai-user-saved", {
            chat: chatIdStr,
            messageId: userMessageId,
          });

          createMemory({
            vectors,
            messageId: userMessageId,
            metadata: {
              chat: chatIdStr,
              user: userIdStr,
              text: storedText,
            },
          }).catch(console.error);
        }

        console.time("Memory + History");

        // [STUDY NOTE]: Cross-chat Pinecone vector memory + recent MongoDB history — fetches top-3 semantic memories
        // scoped by `user: userIdStr` alongside the latest 20 messages of the current chat in parallel.
        const [memory, chatHistory] = await Promise.all([
          queryMemory({
            queryVector: vectors,
            limit: 3,
            metadata: {
              user: userIdStr,
            },
          }),

          messageModel
            .find({
              chat: chatIdStr,
            })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean()
            .then((messages) => messages.reverse()),
        ]);

        console.timeEnd("Memory + History");

        // [STUDY NOTE]: Short-term memory & multimodal base64 parts — attaches binary images/PDFs to the latest user
        // turn as Gemini `inlineData` parts, and decodes text/code files from base64 (capped at 24k chars).
        const stm = chatHistory.map((item, idx) => {
          const isLastUserMessage =
            idx === chatHistory.length - 1 && item.role === "user";
          const parts = [{ text: item.content }];

          if (isLastUserMessage && attachment?.data) {
            const isPdf =
              attachment.mimeType === "application/pdf" ||
              attachment.name?.toLowerCase().endsWith(".pdf");
            const resolvedMimeType = isPdf
              ? "application/pdf"
              : attachment.mimeType || "text/plain";
            const cleanBase64 = String(attachment.data)
              .replace(/^data:[^;]+;base64,/, "")
              .trim();

            const isBinaryMultimodal =
              resolvedMimeType.startsWith("image/") ||
              resolvedMimeType === "application/pdf";

            if (isBinaryMultimodal) {
              parts.push({
                inlineData: {
                  data: cleanBase64,
                  mimeType: resolvedMimeType,
                },
              });
            } else {
              try {
                const decodedText = Buffer.from(cleanBase64, "base64").toString(
                  "utf-8"
                );
                parts.push({
                  text: `\n\n[Attached file: ${attachment.name}]\n\`\`\`\n${decodedText.slice(0, 24000)}\n\`\`\``,
                });
              } catch {
                // Ignore malformed base64 text
              }
            }
          }

          return {
            role: item.role,
            parts,
          };
        });

        const ltm = [
          {
            role: "user",
            parts: [
              {
                text: `
                          
                          Use these memories only if relevant.
  
                          ${memory.map((item) => item.metadata.text).join("\n")}
  
                          `,
              },
            ],
          },
        ];

        console.time("GEMINI");

        // [STUDY NOTE]: Token streaming & abort wiring — passes `mode` and `abortController.signal` into Gemini's
        // `generateResponseStream` and emits each token chunk to the client via `ai-chunk`.
        let responseText = "";
        try {
          const streamResult = await aiService.generateResponseStream(
            [...ltm, ...stm],
            {
              mode,
              signal: abortController.signal,
              onChunk: (chunk) => {
                socket.emit("ai-chunk", {
                  chat: chatIdStr,
                  chunk,
                });
              },
            }
          );
          responseText = streamResult?.text || "";
        } catch (geminiErr) {
          console.timeEnd("GEMINI");
          if (abortController.signal.aborted || geminiErr?.name === "AbortError") {
            socket.emit("ai-done", {
              chat: chatIdStr,
              messageId: null,
              content: "",
            });
            return;
          }
          console.error("[GEMINI ERROR]", geminiErr);
          socket.emit("ai-error", {
            message: geminiErr?.message || "Failed to process request with AI",
            chat: chatIdStr,
          });
          return;
        }

        console.timeEnd("GEMINI");

        if (responseText) {
          const [responseMessage, responseVectors] = await Promise.all([
            messageModel.create({
              chat: chatIdStr,
              user: socket.user._id,
              content: responseText,
              role: "model",
            }),
            aiService.generateVector(responseText),
          ]);

          createMemory({
            vectors: responseVectors,
            messageId: responseMessage._id.toString(),
            metadata: {
              chat: chatIdStr,
              user: userIdStr,
              text: responseText,
            },
          }).catch(console.error);

          socket.emit("ai-done", {
            chat: chatIdStr,
            messageId: responseMessage._id.toString(),
            userMessageId,
            content: responseText,
          });
        } else {
          socket.emit("ai-done", {
            chat: chatIdStr,
            messageId: null,
            userMessageId,
            content: "",
          });
        }
      } catch (err) {
        if (abortController.signal.aborted || err?.name === "AbortError") {
          socket.emit("ai-done", {
            chat: chatIdStr,
            messageId: null,
            content: "",
          });
        } else {
          console.error(err);
          socket.emit("ai-error", {
            message: err?.message || "Something went wrong",
            chat: chatIdStr,
          });
        }
      } finally {
        if (activeAbortController === abortController) {
          activeAbortController = null;
        }
        console.timeEnd("TOTAL");
      }
    });
  });
};

export default initSocketServer;
