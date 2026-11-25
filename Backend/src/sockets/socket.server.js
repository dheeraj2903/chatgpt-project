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

      const userIdStr = socket.user._id.toString();
      const chatIdStr = messagePayload?.chat?.toString();
      const userContent = messagePayload?.content;

      if (!chatIdStr || !userContent) {
        socket.emit("ai-error", { message: "Invalid message payload" });
        return;
      }

      if (activeAbortController) {
        activeAbortController.abort();
      }
      const abortController = new AbortController();
      activeAbortController = abortController;

      try {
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

        console.time("USER MESSAGE");

        const [message, vectors] = await Promise.all([
          messageModel.create({
            chat: chatIdStr,
            user: socket.user._id,
            content: userContent,
            role: "user",
          }),

          aiService.generateVector(userContent),
        ]);

        console.timeEnd("USER MESSAGE");

        createMemory({
          vectors,
          messageId: message._id.toString(),
          metadata: {
            chat: chatIdStr,
            user: userIdStr,
            text: userContent,
          },
        }).catch(console.error);

        console.time("Memory + History");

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

        const stm = chatHistory.map((item) => {
          return {
            role: item.role,
            parts: [{ text: item.content }],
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

        const { text: responseText } = await aiService.generateResponseStream(
          [...ltm, ...stm],
          {
            signal: abortController.signal,
            onChunk: (chunk) => {
              socket.emit("ai-chunk", {
                chat: chatIdStr,
                chunk,
              });
            },
          }
        );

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
            content: responseText,
          });
        } else {
          socket.emit("ai-done", {
            chat: chatIdStr,
            messageId: null,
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
