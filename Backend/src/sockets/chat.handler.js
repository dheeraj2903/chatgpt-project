import chatModel from "../models/chat.model.js";
import messageModel from "../models/message.model.js";
import * as aiService from "../services/ai.service.js";
import { createMemory, queryMemory } from "../services/vector.service.js";

const MAX_TEXT_ATTACHMENT_CHARS = 24000;

/**
 * Builds short-term memory (STM) turns from recent chat history and attaches
 * any uploaded image, PDF, or text file to the latest user turn.
 */
const buildShortTermMemory = (chatHistory, attachment) => {
  return chatHistory.map((item, idx) => {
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
            text: `\n\n[Attached file: ${attachment.name}]\n\`\`\`\n${decodedText.slice(0, MAX_TEXT_ATTACHMENT_CHARS)}\n\`\`\``,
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
};

/**
 * Formats Pinecone semantic matches into a long-term memory (LTM) context turn.
 */
const buildLongTermMemory = (memory) => [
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

/**
 * Handles the user-side turn before AI generation:
 * - For regenerate: removes the trailing model reply and embeds the last user message.
 * - For edit/new message: trims edited tail (if any), saves the user message and
 *   generates its embedding in parallel, emits `ai-user-saved`, and upserts to Pinecone.
 */
const prepareUserTurn = async ({
  socket,
  chatIdStr,
  userIdStr,
  userContent,
  attachment,
  isRegenerate,
  editMessageId,
}) => {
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
    const vectors = await aiService.generateVector(textForVector);

    return { vectors, userMessageId: null };
  }

  // If editing an earlier message, delete that message and everything after it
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

  // Save user message to MongoDB and generate its embedding in parallel
  console.time("USER MESSAGE");
  const [message, vectors] = await Promise.all([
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

  const userMessageId = message._id.toString();

  socket.emit("ai-user-saved", {
    chat: chatIdStr,
    messageId: userMessageId,
  });

  // Persist user message vector to Pinecone without blocking response generation
  createMemory({
    vectors,
    messageId: userMessageId,
    metadata: {
      chat: chatIdStr,
      user: userIdStr,
      text: storedText,
    },
  }).catch(console.error);

  return { vectors, userMessageId };
};

/**
 * Registers chat, streaming, and generation-abort handlers on a connected socket.
 */
export const registerChatHandlers = (io, socket) => {
  // Per-socket AbortController so `stop-generation` or disconnect can cancel active streams
  let activeAbortController = null;

  socket.on("disconnect", () => {
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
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
      // 1. Verify the authenticated user owns the target chat (IDOR protection)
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

      // 2. Persist/prepare the user turn and compute its query embedding
      const { vectors, userMessageId } = await prepareUserTurn({
        socket,
        chatIdStr,
        userIdStr,
        userContent,
        attachment,
        isRegenerate,
        editMessageId,
      });

      // 3. Fetch Pinecone LTM and recent MongoDB STM in parallel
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

      const stm = buildShortTermMemory(chatHistory, attachment);
      const ltm = buildLongTermMemory(memory);

      // 4. Stream Gemini tokens back to the client via `ai-chunk`
      console.time("GEMINI");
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

      // 5. Save the model response to MongoDB and Pinecone in parallel, then emit `ai-done`
      if (responseText) {
        const [messageResult, vectorResult] = await Promise.allSettled([
          messageModel.create({
            chat: chatIdStr,
            user: socket.user._id,
            content: responseText,
            role: "model",
          }),
          aiService.generateVector(responseText),
        ]);

        const responseMessage =
          messageResult.status === "fulfilled" ? messageResult.value : null;
        const responseVectors =
          vectorResult.status === "fulfilled" ? vectorResult.value : null;

        if (messageResult.status === "rejected") {
          console.error("[MODEL MESSAGE SAVE ERROR]", messageResult.reason);
        }
        if (vectorResult.status === "rejected") {
          console.error("[MODEL VECTOR ERROR]", vectorResult.reason);
        }

        if (responseMessage && responseVectors) {
          createMemory({
            vectors: responseVectors,
            messageId: responseMessage._id.toString(),
            metadata: {
              chat: chatIdStr,
              user: userIdStr,
              text: responseText,
            },
          }).catch(console.error);
        }

        socket.emit("ai-done", {
          chat: chatIdStr,
          messageId: responseMessage ? responseMessage._id.toString() : null,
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
};
