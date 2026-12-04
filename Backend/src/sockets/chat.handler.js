import * as aiService from "../services/ai.service.js";
import {
  verifyChatOwnership,
  prepareUserMessage,
  fetchMemoryAndHistory,
  extractAttachmentParts,
  saveModelResponse,
} from "./chat.memory.js";

// Live web/URL queries detect karne ke liye patterns; baaki sab messages default agent tools pe jaate hain
const WEB_SEARCH_PATTERNS = [
  /https?:\/\/\S+/i,
  /\b(latest|today'?s?|current|live|recent|breaking|2025|2026)\b.*\b(news|price|rate|rates|score|weather|stock|market|gold|silver|match|update|updates|result|results)\b/i,
  /\b(news|weather|price|rate|rates|stock|gold|silver|score)\b.*\b(today|now|live|current|latest|india)\b/i,
  /\b(search\s+(the\s+)?web|google\s+it|look\s+up|find\s+online)\b/i,
];

const FRIENDLY_AI_ERROR =
  "Aurora hit a temporary connection issue. Please try again.";

// Raw JSON SDK errors hide kar rahe hain taaki user ko clean error message dikhe
const formatUserErrorMessage = (err) => {
  const raw = String(err?.message || "").trim();
  if (!raw || raw.startsWith("{") || raw.includes('"error"')) {
    return FRIENDLY_AI_ERROR;
  }
  return raw;
};

const shouldUseWebSearch = (text = "", mode = "general") => {
  if (mode === "image") return false;
  const normalized = text.trim();
  if (!normalized) return false;
  return WEB_SEARCH_PATTERNS.some((pattern) => pattern.test(normalized));
};

/**
 * Registers chat-related socket event listeners on a connected socket.
 */
const registerChatHandlers = (socket, io) => {
  // Tracks the active Gemini stream so stop-generation or disconnect aborts it immediately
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

    // Cast ObjectIds to strings so Pinecone vector IDs and metadata filters match reliably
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

      // Generate a concise AI title in the background on the chat's first user message
      if (userMessageId && !isRegenerate && !editMessageId && chatHistory.length === 1) {
        aiService
          .generateChatTitle(
            chatIdStr,
            userContent || attachment?.name,
            io,
            userIdStr
          )
          .catch(() => {});
      }

      // Attach binary images/PDFs as inlineData on the latest user turn; decode text/code files inline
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

      // Default agent tools (notes, image generation) chalate hain jab tak live web search zaroori na ho
      const effectiveUserPrompt =
        userContent ||
        [...chatHistory].reverse().find((m) => m.role === "user")?.content ||
        "";
      const useWebSearch = shouldUseWebSearch(effectiveUserPrompt, mode);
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

        const streamResult = useWebSearch
          ? await aiService.generateResponseStream(fullContents, {
              ...streamOptions,
              tools: [{ googleSearch: {} }, { urlContext: {} }],
            })
          : await aiService.generateAgentResponseStream(fullContents, {
              ...streamOptions,
              userId: socket.user?._id,
              onStatus: (status) => {
                socket.emit("agent-status", status);
              },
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
          message: FRIENDLY_AI_ERROR,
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
          message: formatUserErrorMessage(err),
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
