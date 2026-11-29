import * as aiService from "../services/ai.service.js";
import {
  verifyChatOwnership,
  prepareUserMessage,
  fetchMemoryAndHistory,
  extractAttachmentParts,
  saveModelResponse,
} from "./chat.memory.js";

const CUSTOM_TOOL_PATTERNS = [
  /\b(save|add|create|write|remember|store|record|list|show|get|fetch|view|read|check|my)\b.*\b(note|notes|reminder|reminders)\b/i,
  /\b(note|notes|reminder|reminders)\b.*\b(save|add|create|list|show|get|fetch|view|read|check)\b/i,
  /\b(note\s+this|remember\s+this|yad\s+rakhna|yaad\s+rakhna|note\s+kar|notes\s+dikha|notes\s+bata)\b/i,
  /\b(generate|create|draw|make|paint|sketch|render|design)\b.*\b(image|picture|photo|pic|art|artwork|illustration|wallpaper|logo|avatar|portrait)\b/i,
  /\b(draw|sketch|paint)\s+(me\s+)?(a|an|the)?\b/i,
  /\b(image\s+banao|photo\s+banao|tasveer\s+banao)\b/i,
];

const shouldUseCustomTools = (text = "") => {
  const normalized = text.trim();
  if (!normalized) return false;
  return CUSTOM_TOOL_PATTERNS.some((pattern) => pattern.test(normalized));
};

/**
 * Registers chat-related socket event listeners on a connected socket.
 */
const registerChatHandlers = (socket) => {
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
      const ownedChat = await verifyChatOwnership(chatIdStr, socket.user._id);
      if (!ownedChat) {
        socket.emit("ai-error", {
          message: "Chat not found or access denied",
          chat: chatIdStr,
        });
        return;
      }

      const { vectors, userMessageId } = await prepareUserMessage({
        chatId: chatIdStr,
        userId: socket.user._id,
        userIdStr,
        userContent,
        attachment,
        isRegenerate,
        editMessageId,
      });

      if (userMessageId) {
        socket.emit("ai-user-saved", {
          chat: chatIdStr,
          messageId: userMessageId,
        });
      }

      const { memory, chatHistory } = await fetchMemoryAndHistory({
        chatId: chatIdStr,
        userIdStr,
        vectors,
      });

      // [STUDY NOTE]: Short-term memory & multimodal base64 parts — attaches binary images/PDFs to the latest user
      // turn as Gemini `inlineData` parts, and decodes text/code files from base64 (capped at 24k chars).
      const stm = chatHistory.map((item, idx) => {
        const isLastUserMessage =
          idx === chatHistory.length - 1 && item.role === "user";
        const parts = [{ text: item.content }];

        if (isLastUserMessage && attachment?.data) {
          parts.push(...extractAttachmentParts(attachment));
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

      // [STUDY NOTE]: Safe tool routing — never mix built-in grounding (`googleSearch`/`urlContext`) with custom
      // `functionDeclarations` in the same Gemini request to avoid 400 tool conflicts.
      const useCustomTools = shouldUseCustomTools(userContent);
      const fullContents = [...ltm, ...stm];

      let responseText = "";
      try {
        const streamOptions = {
          mode,
          signal: abortController.signal,
          onChunk: (chunk) => {
            socket.emit("ai-chunk", {
              chat: chatIdStr,
              chunk,
            });
          },
        };

        const streamResult = useCustomTools
          ? await aiService.generateAgentResponseStream(fullContents, {
              ...streamOptions,
              userId: socket.user?._id,
              onStatus: (status) => {
                socket.emit("agent-status", status);
              },
            })
          : await aiService.generateResponseStream(fullContents, {
              ...streamOptions,
              tools: [{ googleSearch: {} }, { urlContext: {} }],
            });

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
        const responseMessageId = await saveModelResponse({
          chatId: chatIdStr,
          userId: socket.user._id,
          userIdStr,
          responseText,
        });

        socket.emit("ai-done", {
          chat: chatIdStr,
          messageId: responseMessageId,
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

export default registerChatHandlers;
