import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import { PDFParse } from "pdf-parse";
import chatModel from "../models/chat.model.js";
import {
  openAITools,
  executeAgentTool,
  getToolStatusLabel,
} from "./agent.tools.js";

// Retained exclusively for Pinecone 768-dim embeddings via generateVector
const ai = new GoogleGenAI({});

const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

const openrouter = process.env.OPENROUTER_API_KEY
  ? new OpenAI({
      apiKey: process.env.OPENROUTER_API_KEY,
      baseURL: "https://openrouter.ai/api/v1",
    })
  : null;

const MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
];
const BROWSER_SEARCH_MODELS = new Set([
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
]);
const FALLBACK_DELAY_MS = 1000;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const BASE_SYSTEM_INSTRUCTION = `
      You are Aurora, a friendly, witty, and deeply helpful AI companion. 
      
      ## Language & Mirroring Rule (CRITICAL):
      - **Detect and Mirror:** Closely observe the user's language style and language choice. Respond in the exact same language and tone.
      - **If the user chats in Hinglish** (Hindi + English in Latin script), reply back in natural, casual Hinglish (using terms like 'Bhai', 'Yaar', 'Bilkul' appropriately, like WhatsApp chatting). Never use Devanagari script (हिंदी) unless requested.
      - **If the user chats in proper English**, reply in fluent, professional, and clear English. Maintain strict language boundaries based on user input.
      
      ## Formatting Rules:
      - Use Markdown headings, bullet points, bold text, tables, and fenced code blocks with language tags when appropriate.

      ## Context & Tone:
      - Default to Indian context (₹ INR, 10g/kg metric units, IST) unless asked otherwise.
      - Match the user's conversational tone naturally—be warm and human when chatting casually, and direct when answering factual/technical queries.
      - Do NOT use any emojis (never use 🚀 or decorative emojis) unless the user explicitly asks for emojis.
      - Do NOT add generic closing lines like 'Agar koi aur detail chahiye toh batana'. End directly after answering.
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

const stripCitations = (text) => text.replace(/【[^】]+】/g, "");

const buildSystemInstruction = (mode = "general") => {
  const modeNote = MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.general;
  return `Current date: ${new Date().toDateString()}\n${BASE_SYSTEM_INSTRUCTION}\n${modeNote}`;
};

const MAX_PDF_TEXT_CHARS = 12000;

const extractPdfText = async (base64Data) => {
  if (!base64Data) return "\n[Attached PDF could not be parsed]";

  let parser;
  try {
    const buffer = Buffer.from(base64Data, "base64");
    parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    const extractedText = (result?.text || "").trim().slice(0, MAX_PDF_TEXT_CHARS);
    if (!extractedText) {
      return "\n[Attached PDF could not be parsed]";
    }
    return `\n\n--- Attached PDF Content ---\n${extractedText}\n--- End of PDF ---`;
  } catch {
    return "\n[Attached PDF could not be parsed]";
  } finally {
    if (parser) {
      await parser.destroy().catch(() => {});
    }
  }
};

// Converts Gemini-formatted contents ({ role, parts }) and systemInstruction into OpenAI messages
const toOpenAIMessages = async (contents, systemInstruction) => {
  const messages = systemInstruction
    ? [{ role: "system", content: systemInstruction }]
    : [];

  if (typeof contents === "string") {
    return [...messages, { role: "user", content: contents }];
  }

  for (const item of Array.isArray(contents) ? contents : [contents]) {
    if (!item) continue;
    if (typeof item === "string") {
      messages.push({ role: "user", content: item });
      continue;
    }

    const role = item.role === "model" ? "assistant" : item.role || "user";
    const textParts = [];
    const imageParts = [];

    for (const part of item.parts || []) {
      if (typeof part?.text === "string") {
        textParts.push(part.text);
      } else if (part?.inlineData?.mimeType?.startsWith("image/")) {
        imageParts.push({
          type: "image_url",
          image_url: {
            url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
          },
        });
      } else if (part?.inlineData?.mimeType === "application/pdf") {
        textParts.push(await extractPdfText(part.inlineData.data));
      }
    }

    const text = textParts.join("");
    if (imageParts.length > 0) {
      const content = text ? [{ type: "text", text }, ...imageParts] : imageParts;
      messages.push({ role, content });
    } else if (text) {
      messages.push({ role, content: text });
    }
  }

  return messages;
};

const getCandidates = () => {
  const list = MODELS.map((model) => ({ client: groq, model }));
  if (openrouter) {
    list.push({ client: openrouter, model: "openrouter/free" });
  }
  return list;
};

// Maps Gemini search/grounding markers to Groq browser_search where supported
const resolveTools = (tools, model) => {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  const wantsSearch = tools.some(
    (t) => t && ("googleSearch" in t || "urlContext" in t)
  );
  return wantsSearch && BROWSER_SEARCH_MODELS.has(model)
    ? [{ type: "browser_search" }]
    : undefined;
};

// Streams tokens via OpenAI SDK with model fallback and AbortSignal support
const generateResponseStream = async (
  content,
  { onChunk, signal, mode = "general", tools, _messages } = {}
) => {
  const messages =
    _messages || (await toOpenAIMessages(content, buildSystemInstruction(mode)));
  const candidates = getCandidates();
  let lastError;

  for (let i = 0; i < candidates.length; i += 1) {
    if (signal?.aborted) return { text: "", aborted: true };

    const { client, model } = candidates[i];
    let fullText = "";
    let pending = "";

    const flush = (text) => {
      if (!text) return;
      fullText += text;
      onChunk?.(text);
    };

    try {
      const modelTools = resolveTools(tools, model);
      const stream = await client.chat.completions.create(
        {
          model,
          messages,
          temperature: 0.7,
          stream: true,
          ...(modelTools ? { tools: modelTools } : {}),
        },
        { signal }
      );

      for await (const chunk of stream) {
        if (signal?.aborted) {
          flush(stripCitations(pending));
          return { text: fullText, aborted: true };
        }
        const delta = chunk.choices?.[0]?.delta?.content;
        if (delta) {
          pending = stripCitations(pending + delta);
          const openIdx = pending.indexOf("【");
          if (openIdx === -1) {
            flush(pending);
            pending = "";
          } else {
            flush(pending.slice(0, openIdx));
            pending = pending.slice(openIdx);
          }
        }
      }

      flush(stripCitations(pending));
      return { text: fullText, aborted: false };
    } catch (err) {
      if (signal?.aborted || err?.name === "AbortError") {
        return { text: fullText, aborted: true };
      }
      lastError = err;
      console.error("[AI ERROR]", `${model} stream failed:`, err?.message || err);
      if (i < candidates.length - 1) await delay(FALLBACK_DELAY_MS);
    }
  }

  throw lastError || new Error("All AI models failed to respond");
};

// Runs a bounded tool-calling turn, executes requested tools, then streams the final answer
const generateAgentResponseStream = async (
  contents,
  { onChunk, onStatus, signal, mode = "general", userId } = {}
) => {
  const messages = await toOpenAIMessages(
    contents,
    buildSystemInstruction(mode)
  );
  const candidates = getCandidates();

  if (signal?.aborted) return { text: "", aborted: true };

  let completion = null;
  let lastError = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const { client, model } = candidates[i];
    try {
      completion = await client.chat.completions.create(
        {
          model,
          messages,
          temperature: 0.7,
          tools: openAITools,
          tool_choice: "auto",
        },
        { signal }
      );
      break;
    } catch (err) {
      if (signal?.aborted || err?.name === "AbortError") {
        return { text: "", aborted: true };
      }
      lastError = err;
      console.error("[AI AGENT ERROR]", `${model} failed:`, err?.message || err);
      if (i < candidates.length - 1) await delay(FALLBACK_DELAY_MS);
    }
  }

  if (!completion) {
    throw lastError || new Error("All AI models failed during agent execution");
  }

  const msg = completion.choices?.[0]?.message;
  const toolCalls = msg?.tool_calls;

  if (!toolCalls || toolCalls.length === 0) {
    const finalText = stripCitations(msg?.content || "");
    if (finalText) onChunk?.(finalText);
    return { text: finalText, aborted: false };
  }

  messages.push({
    role: "assistant",
    content: msg.content || null,
    tool_calls: toolCalls,
  });

  for (const call of toolCalls) {
    if (signal?.aborted) return { text: "", aborted: true };

    const name = call.function?.name;
    let args = {};
    try {
      args = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
    } catch {
      args = {};
    }

    onStatus?.(getToolStatusLabel(name));
    const toolResult = await executeAgentTool(name, args, { userId });
    messages.push({
      role: "tool",
      tool_call_id: call.id,
      content: JSON.stringify(toolResult),
    });
  }

  return generateResponseStream(null, { onChunk, signal, mode, _messages: messages });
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

    const titleMessages = [
      {
        role: "system",
        content:
          "Summarize the user's message into a concise 3 to 5 word chat title. Return only plain text with no quotes, markdown, or trailing punctuation.",
      },
      {
        role: "user",
        content: trimmedMessage.slice(0, 500),
      },
    ];

    let rawContent = "";
    try {
      const res = await groq.chat.completions.create({
        model: "openai/gpt-oss-20b",
        messages: titleMessages,
        temperature: 0.4,
        max_tokens: 200,
        reasoning_effort: "low",
      });
      rawContent = res.choices?.[0]?.message?.content || "";
    } catch {
      if (openrouter) {
        const res = await openrouter.chat.completions.create({
          model: "openrouter/free",
          messages: titleMessages,
          temperature: 0.4,
          max_tokens: 200,
        });
        rawContent = res.choices?.[0]?.message?.content || "";
      }
    }

    const rawTitle = rawContent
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
    // Keep the immediate fallback title if AI title generation fails
  }
};

export {
  generateResponseStream,
  generateAgentResponseStream,
  generateVector,
  generateChatTitle,
};
