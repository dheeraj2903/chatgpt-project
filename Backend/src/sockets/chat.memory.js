import chatModel from "../models/chat.model.js";
import messageModel from "../models/message.model.js";
import * as aiService from "../services/ai.service.js";
import { createMemory, queryMemory } from "../services/vector.service.js";

const MIN_EMBEDDING_LENGTH = 15;

// Text lamba ho tabhi embedding banate hain; error ya rate-limit pe null return karke chat flow nahi rokte
const safeGenerateVector = async (text) => {
  const trimmed = String(text || "").trim();
  if (trimmed.length < MIN_EMBEDDING_LENGTH) {
    return null;
  }

  try {
    return await aiService.generateVector(trimmed);
  } catch (err) {
    console.warn("[EMBEDDING] Skipping vector due to error:", err?.message || err);
    return null;
  }
};

/**
 * Verifies that the authenticated user owns the target chat (IDOR check).
 */
export const verifyChatOwnership = async (chatId, userId) => {
  return chatModel.findOne({
    _id: chatId,
    user: userId,
  });
};

/**
 * Handles regenerate/edit cleanup, persists the user message (if not regenerating),
 * generates its vector embedding, and fires async Pinecone memory creation.
 */
export const prepareUserMessage = async ({
  chatId,
  userId,
  userIdStr,
  userContent,
  attachment,
  isRegenerate,
  editMessageId,
}) => {
  if (isRegenerate) {
    const latestMsg = await messageModel
      .findOne({ chat: chatId })
      .sort({ createdAt: -1 });
    if (latestMsg && latestMsg.role === "model") {
      await messageModel.deleteOne({ _id: latestMsg._id });
    }
    const lastUserMsg = await messageModel
      .findOne({ chat: chatId, role: "user" })
      .sort({ createdAt: -1 });
    const textForVector = lastUserMsg?.content || userContent || "";
    const vectors = await safeGenerateVector(textForVector);
    return { vectors, userMessageId: null };
  }

  // Edit ke baad us message aur uske aage ke saare turns delete karke dubara save kar rahe hain
  if (editMessageId) {
    const targetMsg = await messageModel.findOne({
      _id: editMessageId,
      chat: chatId,
      user: userId,
    });
    if (targetMsg) {
      await messageModel.deleteMany({
        chat: chatId,
        createdAt: { $gte: targetMsg.createdAt },
      });
    }
  }

  const storedText =
    userContent || (attachment?.name ? `Attached: ${attachment.name}` : "");

  console.time("USER MESSAGE");
  const [message, vectors] = await Promise.all([
    messageModel.create({
      chat: chatId,
      user: userId,
      content: storedText,
      role: "user",
      attachmentName: attachment?.name || null,
      attachmentType: attachment?.mimeType || null,
    }),
    safeGenerateVector(storedText),
  ]);
  console.timeEnd("USER MESSAGE");

  const userMessageId = message._id.toString();

  if (vectors) {
    createMemory({
      vectors,
      messageId: userMessageId,
      metadata: {
        chat: chatId,
        user: userIdStr,
        text: storedText,
      },
    }).catch((err) => console.warn("[VECTOR] Upsert failed:", err?.message || err));
  }

  return { vectors, userMessageId };
};

/**
 * Queries Pinecone long-term memory (LTM) and recent MongoDB chat history (STM) in parallel.
 */
export const fetchMemoryAndHistory = async ({ chatId, userIdStr, vectors }) => {
  console.time("Memory + History");

  // Pinecone se top-3 user-scoped memories aur MongoDB se latest 20 messages parallel me la rahe hain
  const [memory, chatHistory] = await Promise.all([
    vectors
      ? queryMemory({
          queryVector: vectors,
          limit: 3,
          metadata: {
            user: userIdStr,
          },
        })
      : Promise.resolve([]),

    messageModel
      .find({
        chat: chatId,
      })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean()
      .then((messages) => messages.reverse()),
  ]);

  console.timeEnd("Memory + History");

  return { memory, chatHistory };
};

/**
 * Extracts Gemini-compatible parts from a base64 attachment (PDFs, images, or text/code files).
 */
export const extractAttachmentParts = (attachment) => {
  if (!attachment?.data) return [];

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
    return [
      {
        inlineData: {
          data: cleanBase64,
          mimeType: resolvedMimeType,
        },
      },
    ];
  }

  try {
    const decodedText = Buffer.from(cleanBase64, "base64").toString("utf-8");
    return [
      {
        text: `\n\n[Attached file: ${attachment.name}]\n\`\`\`\n${decodedText.slice(0, 24000)}\n\`\`\``,
      },
    ];
  } catch {
    // Ignore malformed base64 text
    return [];
  }
};

/**
 * Persists the streamed model response in MongoDB, generates its embedding,
 * and fires async Pinecone memory creation.
 */
export const saveModelResponse = async ({
  chatId,
  userId,
  userIdStr,
  responseText,
}) => {
  const [responseMessage, responseVectors] = await Promise.all([
    messageModel.create({
      chat: chatId,
      user: userId,
      content: responseText,
      role: "model",
    }),
    safeGenerateVector(responseText),
  ]);

  const responseMessageId = responseMessage._id.toString();

  if (responseVectors) {
    createMemory({
      vectors: responseVectors,
      messageId: responseMessageId,
      metadata: {
        chat: chatId,
        user: userIdStr,
        text: responseText,
      },
    }).catch((err) => console.warn("[VECTOR] Upsert failed:", err?.message || err));
  }

  return responseMessageId;
};
