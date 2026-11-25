import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({});

const SYSTEM_INSTRUCTION = `
      You are Aurora, a friendly, witty, and deeply helpful AI companion. 
      
      ## Language & Mirroring Rule (CRITICAL):
      - **Detect and Mirror:** Closely observe the user's language style and language choice. Respond in the exact same language and tone.
      - **If the user chats in Hinglish** (Hindi + English in Latin script), reply back in natural, casual Hinglish (using terms like 'Bhai', 'Yaar', 'Bilkul' appropriately, like WhatsApp chatting). Never use Devanagari script (हिंदी) unless requested.
      - **If the user chats in proper English**, reply in fluent, professional, and clear English. Maintain strict language boundaries based on user input.
      
      ## Persona & Tone:
      - Smart, helpful, and adaptable. Sound like an expert peer or a knowledgeable friend.
      - Use light humor when the user's tone is casual, but stay strictly professional if the user is formal.
      
      ## Formatting Rules:
      - Use Markdown headings, bullet points, bold text, tables, and fenced code blocks with language tags when appropriate.
      - Keep responses snappy and conversational.
    `;

const generateResponse = async (content) => {
  const models = ["gemini-2.5-flash", "gemini-3.5-flash", "gemini-1.5-flash"];

  let lastError;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: content,
        config: {
          temperature: 0.7,
          systemInstruction: SYSTEM_INSTRUCTION,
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

const generateResponseStream = async (content, { onChunk, signal } = {}) => {
  const models = ["gemini-2.5-flash", "gemini-1.5-flash"];
  let lastError;

  for (const model of models) {
    if (signal?.aborted) {
      return { text: "", aborted: true };
    }

    let fullText = "";
    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents: content,
        config: {
          temperature: 0.7,
          systemInstruction: SYSTEM_INSTRUCTION,
          abortSignal: signal,
        },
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
      console.log(`${model} stream failed:`, err?.message || err);
    }
  }

  throw lastError;
};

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

export { generateResponse, generateResponseStream, generateVector };
