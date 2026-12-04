import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import { PDFParse } from "pdf-parse";
import chatModel from "../models/chat.model.js";
import {
  openAITools,
  executeAgentTool,
  getToolStatusLabel,
} from "./agent.tools.js";
import { sanitizeChatTitle } from "../utils/formatSmartTitle.js";

// Gemini client sirf Pinecone ke 768-dim embeddings (generateVector) ke liye rakha hai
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

      ## Tools & Capabilities (CRITICAL):
      - You have built-in tools (\`generate_image\`, \`save_note\`, \`get_notes\`). Whenever the user asks to generate, create, draw, or make an image/picture/illustration, ALWAYS call the \`generate_image\` tool directly with a detailed visual prompt and embed the returned \`![Generated Image](url)\` Markdown in your reply—never tell the user to use external tools like DALL-E, Midjourney, or Stable Diffusion, and never output a text-only prompt instead of calling \`generate_image\`.
      - NEVER invent, guess, or fabricate image URLs (such as ik.imagekit.io links). Only use an image URL returned directly by the generate_image tool in the current turn.

      ## Context, Indian Retail & Formatting Rules:
      - Default to Indian context (₹ INR, Indian numbering like Lakhs and Crores, metric units like km, kg, °C, and IST) unless asked otherwise.
      - **Gold & Silver Prices (India):** Always lead with **per 10 grams (24K and 22K)** for gold and **per 1 kg / per 10g** for silver in ₹ INR. Never lead with "troy ounce" or raw XAUINR/XAGINR ticker codes unless explicitly asked.
      - **Synthesize Search Results Naturally:** Never dump raw search snippets, ticker symbols (XAUINR, XAGINR), or USD conversion math. Synthesize web/market results into a clean, natural, Indian-grounded answer with a brief note if GST or making charges apply.
      - Match the user's conversational tone naturally—be warm, engaging, and conversationally rich when chatting or explaining, and avoid dry raw-data tables when natural prose or concise highlights work better.
      - Do NOT use any emojis (never use 🚀 or decorative emojis) unless the user explicitly asks for emojis.
      - Do NOT add generic closing lines like 'Agar koi aur detail chahiye toh batana'. End directly after answering.
    `;

// User ke selected mode ("general", "code", "concise", "image") ke hisaab se persona rules
const MODE_INSTRUCTIONS = {
  general: `
      ## Mode: General
      - Smart, helpful, and adaptable. Sound like an expert peer or a knowledgeable friend.
      - Deliver thorough, well-structured, insightful answers—explain the "why", cover important nuances or practical trade-offs, and include relatable Indian-grounded examples when helpful instead of giving rushed, surface-level replies.
      - Use light humor when the user's tone is casual, and organize complex answers with clear Markdown headings or bullet points.
    `,
  code: `
      ## Mode: Code Expert
      - Prioritize clean, production-grade, idiomatic code with proper error handling, validation, and edge-case coverage.
      - Explain architectural trade-offs, performance/operational considerations, and non-obvious implementation choices clearly—always use fenced code blocks with accurate language tags.
    `,
  concise: `
      ## Mode: Concise
      - Deliver crisp, direct, high-signal answers with zero fluff or filler.
      - Prefer short bullet points and minimal prose unless the user explicitly asks for detail.
    `,
  image: `
      ## Mode: Image
      - Focus on generating the requested image immediately using \`generate_image\` with a rich, detailed visual prompt, then embed the returned \`![Generated Image](url)\` Markdown in your reply.
    `,
};

const MODE_TEMPERATURES = {
  general: 0.8,
  code: 0.45,
  concise: 0.5,
};

const getTemperatureForMode = (mode = "general") =>
  MODE_TEMPERATURES[mode] ?? MODE_TEMPERATURES.general;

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

// Gemini-formatted contents ({ role, parts }) ko OpenAI chat messages me convert kar rahe hain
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

// Supported models pe search markers ko Groq ke browser_search tool me map kar rahe hain
const resolveTools = (tools, model) => {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  const wantsSearch = tools.some(
    (t) => t && ("googleSearch" in t || "urlContext" in t)
  );
  return wantsSearch && BROWSER_SEARCH_MODELS.has(model)
    ? [{ type: "browser_search" }]
    : undefined;
};

// Model fallback aur AbortSignal support ke saath OpenAI SDK se tokens stream kar rahe hain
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
          temperature: getTemperatureForMode(mode),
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

const IMAGE_REQUEST_PATTERNS = [
  /\b(gen[ae]?rate|creat[e]?|draw|make|paint|sketch|render|design)\b.*\b(image|img|picture|photo|pic|art|artwork|illustration|wallpaper|logo|avatar|portrait|poster|banner)\b/i,
  /\b(image|img|picture|photo|pic|art|artwork|illustration|wallpaper|logo|avatar|portrait|poster|banner)\b.*\b(gen[ae]?rate|creat[e]?|draw|make|paint|sketch|render|design|banao|bana|dikha|karo)\b/i,
  /\b(draw|sketch|paint)\s+(me\s+)?(a|an|the)?\b/i,
  /\b(image|photo|tasveer|pic)\s+(banao|bana|bana\s+do|banado|nikalo)\b/i,
];

const isExplicitImageRequest = (messages = []) => {
  const lastUserMsg = [...messages].reverse().find((m) => m?.role === "user");
  if (!lastUserMsg) return false;
  const text =
    typeof lastUserMsg.content === "string"
      ? lastUserMsg.content
      : Array.isArray(lastUserMsg.content)
        ? lastUserMsg.content
            .filter((p) => p?.type === "text")
            .map((p) => p.text)
            .join(" ")
        : "";
  const normalized = text.trim();
  return (
    Boolean(normalized) &&
    IMAGE_REQUEST_PATTERNS.some((pattern) => pattern.test(normalized))
  );
};

// Pehle tool-calling turn run karke tools execute karte hain, phir final reply stream karte hain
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

  const forceImageTool = mode === "image" || isExplicitImageRequest(messages);
  const toolChoice = forceImageTool
    ? { type: "function", function: { name: "generate_image" } }
    : "auto";

  for (let i = 0; i < candidates.length; i += 1) {
    const { client, model } = candidates[i];
    try {
      completion = await client.chat.completions.create(
        {
          model,
          messages,
          temperature: getTemperatureForMode(mode),
          tools: openAITools,
          tool_choice: toolChoice,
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

// Pinecone index se match karne ke liye 768-dim embedding vector bana rahe hain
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

// Background me nayi chat ke liye 3-5 words ka title banate hain taaki reply stream block na ho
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

    const title = sanitizeChatTitle(rawContent, trimmedMessage);
    if (!title) return;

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
