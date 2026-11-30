import { GoogleGenAI } from "@google/genai";
import chatModel from "../models/chat.model.js";
import {
  functionDeclarations,
  executeAgentTool,
  getToolStatusLabel,
} from "./agent.tools.js";

const ai = new GoogleGenAI({});

const BASE_SYSTEM_INSTRUCTION = `
      You are Aurora, a friendly, witty, and deeply helpful AI companion. 
      
      ## Language & Mirroring Rule (CRITICAL):
      - **Detect and Mirror:** Closely observe the user's language style and language choice. Respond in the exact same language and tone.
      - **If the user chats in Hinglish** (Hindi + English in Latin script), reply back in natural, casual Hinglish (using terms like 'Bhai', 'Yaar', 'Bilkul' appropriately, like WhatsApp chatting). Never use Devanagari script (हिंदी) unless requested.
      - **If the user chats in proper English**, reply in fluent, professional, and clear English. Maintain strict language boundaries based on user input.
      
      ## Formatting Rules:
      - Use Markdown headings, bullet points, bold text, tables, and fenced code blocks with language tags when appropriate.
    `;

// Maps user-selected response modes ("general", "code", "concise") to persona instructions
const MODE_INSTRUCTIONS = {
  general: `
      ## Mode: General
      - Smart, helpful, and adaptable. Sound like an expert peer or a knowledgeable friend.
      - Use light humor when the user's tone is casual, and stay structured and thorough for complex questions.
    `,
  code: `
      ## Mode: Code Expert
      - Prioritize clean, production-grade, idiomatic code with proper error handling and edge-case coverage.
      - Explain architectural trade-offs concisely and always use fenced code blocks with accurate language tags.
    `,
  concise: `
      ## Mode: Concise
      - Deliver crisp, direct, high-signal answers with zero fluff or filler.
      - Prefer short bullet points and minimal prose unless the user explicitly asks for detail.
    `,
};

const buildSystemInstruction = (mode = "general") => {
  const modeNote = MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.general;
  return `${BASE_SYSTEM_INSTRUCTION}\n${modeNote}`;
};

const FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-3.8-flash",
  "gemini-2.5-flash-lite",
];

const generateResponse = async (content, mode = "general") => {
  const models = FALLBACK_MODELS;

  let lastError;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: content,
        config: {
          temperature: 0.7,
          systemInstruction: buildSystemInstruction(mode),
        },
      });

      return response.text;
    } catch (err) {
      lastError = err;
      console.log(`${model} failed`);
    }
  }

  throw lastError;
};

// Streams Gemini tokens with model fallback and AbortSignal support for mid-stream cancellation
const generateResponseStream = async (
  content,
  { onChunk, signal, mode = "general", tools } = {}
) => {
  const models = FALLBACK_MODELS;
  let lastError;
  const systemInstruction = buildSystemInstruction(mode);

  for (const model of models) {
    if (signal?.aborted) {
      return { text: "", aborted: true };
    }

    let fullText = "";
    try {
      const config = {
        temperature: 0.7,
        systemInstruction,
        abortSignal: signal,
      };
      if (Array.isArray(tools) && tools.length > 0) {
        config.tools = tools;
      }

      const stream = await ai.models.generateContentStream({
        model,
        contents: content,
        config,
      });

      for await (const chunk of stream) {
        if (signal?.aborted) {
          return { text: fullText, aborted: true };
        }
        const chunkText = chunk?.text;
        if (chunkText) {
          fullText += chunkText;
          if (onChunk) {
            onChunk(chunkText);
          }
        }
      }

      return { text: fullText, aborted: false };
    } catch (err) {
      if (signal?.aborted || err?.name === "AbortError") {
        return { text: fullText, aborted: true };
      }
      lastError = err;
      console.error("[GEMINI ERROR]", `${model} stream failed:`, err?.message || err);
    }
  }

  throw lastError || new Error("All Gemini models failed to respond");
};

// Runs a bounded tool-calling turn with Gemini, executes any requested tools, then streams the final answer
const generateAgentResponseStream = async (
  contents,
  { onChunk, onStatus, signal, mode = "general", userId } = {}
) => {
  const models = FALLBACK_MODELS;
  const systemInstruction = buildSystemInstruction(mode);
  const tools = [{ functionDeclarations }];
  const conversation = [...contents];
  let activeModel = models[0];
  let didExecuteTool = false;

  const MAX_TOOL_STEPS = 5;

  for (let step = 0; step < MAX_TOOL_STEPS; step += 1) {
    if (signal?.aborted) {
      return { text: "", aborted: true };
    }

    let response = null;
    let lastError = null;

    const candidateModels = step === 0 ? models : [activeModel];
    for (const model of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: conversation,
          config: {
            temperature: 0.7,
            systemInstruction,
            abortSignal: signal,
            tools,
          },
        });
        activeModel = model;
        break;
      } catch (err) {
        if (signal?.aborted || err?.name === "AbortError") {
          return { text: "", aborted: true };
        }
        lastError = err;
        console.error("[GEMINI AGENT ERROR]", `${model} failed:`, err?.message || err);
      }
    }

    if (!response) {
      throw lastError || new Error("All Gemini models failed during agent execution");
    }

    const functionCalls = response.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      const finalText = response.text || "";
      if (finalText && onChunk) {
        onChunk(finalText);
      }
      return { text: finalText, aborted: false };
    }

    const modelContent = response.candidates?.[0]?.content || {
      role: "model",
      parts: functionCalls.map((fc) => ({ functionCall: fc })),
    };
    conversation.push(modelContent);

    const functionResponseParts = [];
    for (const call of functionCalls) {
      if (signal?.aborted) {
        return { text: "", aborted: true };
      }
      onStatus?.(getToolStatusLabel(call.name));
      const toolResult = await executeAgentTool(call.name, call.args, { userId });
      functionResponseParts.push({
        functionResponse: {
          name: call.name,
          response: toolResult,
        },
      });
    }

    conversation.push({
      role: "user",
      parts: functionResponseParts,
    });
    didExecuteTool = true;

    // Stream the final natural-language answer after tool execution
    if (didExecuteTool) {
      return generateResponseStream(conversation, {
        onChunk,
        signal,
        mode,
        tools,
      });
    }
  }

  return { text: "", aborted: false };
};

// Generates 768-dimension embeddings to match the Pinecone index configuration
const generateVector = async (content) => {
  const response = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: content,
    config: {
      outputDimensionality: 768,
    },
  });

  return response.embeddings[0].values;
};

// Generates a short 3-5 word title for a new chat in the background without blocking the reply stream
const generateChatTitle = async (chatId, firstMessage, io, userId) => {
  try {
    const trimmedMessage = String(firstMessage || "").trim();
    if (!chatId || !trimmedMessage || !userId) return;

    const titleModels = ["gemini-2.5-flash", "gemini-3.8-flash"];
    let response = null;

    for (const model of titleModels) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: `Summarize the following user message into a concise 3 to 5 word chat title. Return only plain text with no quotes, markdown, or trailing punctuation.\n\nMessage: ${trimmedMessage.slice(0, 500)}`,
          config: {
            temperature: 0.4,
            thinkingConfig: { thinkingBudget: 0 },
            maxOutputTokens: 30,
          },
        });
        if (response?.text) break;
      } catch {
        // Try next fallback model
      }
    }

    const rawTitle = (response?.text || "")
      .replace(/["'`*_#]/g, "")
      .replace(/[.!?:;,\n\r]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    const title = rawTitle.slice(0, 60);
    // Guard against partial/truncated outputs overwriting the initial fallback title
    if (!title || title.length < 4) return;

    await chatModel.findByIdAndUpdate(chatId, { title });
    io?.to(userId.toString()).emit("chat_title_updated", { chatId, title });
  } catch {
    // Keep the immediate truncated fallback title if AI title generation fails
  }
};

export {
  generateResponse,
  generateResponseStream,
  generateAgentResponseStream,
  generateVector,
  generateChatTitle,
};
