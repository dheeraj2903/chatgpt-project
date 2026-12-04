import noteModel from "../models/note.model.js";

// User-scoped notes aur image generation ke tool schemas
const functionDeclarations = [
  {
    name: "save_note",
    description:
      "Save a personal note or reminder for the logged-in user in MongoDB.",
    parameters: {
      type: "object",
      properties: {
        content: {
          type: "string",
          description: "The note or reminder text to save.",
        },
      },
      required: ["content"],
    },
  },
  {
    name: "get_notes",
    description:
      "Fetch the logged-in user's saved notes and reminders from MongoDB.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "generate_image",
    description:
      "Generate an image from a descriptive text prompt and return its URL so it can be embedded in Markdown as ![Generated Image](imageUrl).",
    parameters: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "Detailed visual prompt describing the image to generate.",
        },
      },
      required: ["prompt"],
    },
  },
];

// Groq / OpenRouter ke liye OpenAI-compatible tool format
const openAITools = functionDeclarations.map((fn) => ({
  type: "function",
  function: {
    name: fn.name,
    description: fn.description,
    parameters: fn.parameters,
  },
}));

// Generated PNG ko ImageKit pe upload kar rahe hain taaki chat history me URL hamesha valid rahe
const uploadToImageKit = async (buffer, fileName) => {
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!privateKey) {
    return null;
  }

  const formData = new FormData();
  formData.append("file", new Blob([buffer], { type: "image/png" }), fileName);
  formData.append("fileName", fileName);
  formData.append("folder", "/aurora-generated");

  const authHeader = `Basic ${Buffer.from(`${privateKey}:`).toString("base64")}`;
  const response = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
    method: "POST",
    headers: {
      Authorization: authHeader,
    },
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(`ImageKit upload failed (${response.status}): ${errorText}`);
  }

  const data = await response.json();
  return data?.url || null;
};

// Cloudflare Flux-1-Schnell se image generate karke ImageKit pe host kar rahe hain (fail hone par inline base64 fallback)
const generateImageWithCloudflare = async (prompt) => {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    return {
      error:
        "Image generation is not configured (missing Cloudflare credentials).",
    };
  }

  try {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      return {
        error: `Cloudflare AI error (${response.status}): ${errText || "Request failed"}`,
      };
    }

    const contentType = response.headers.get("content-type") || "";
    let imageBuffer;

    if (contentType.startsWith("image/")) {
      const arrayBuffer = await response.arrayBuffer();
      imageBuffer = Buffer.from(arrayBuffer);
    } else {
      const json = await response.json();
      const base64Image = json?.result?.image;
      if (!base64Image) {
        return {
          error: "Cloudflare AI response did not contain a base64 image.",
        };
      }
      const cleanBase64 = base64Image.replace(/^data:image\/\w+;base64,/, "");
      imageBuffer = Buffer.from(cleanBase64, "base64");
    }

    let uploadedUrl = null;
    try {
      uploadedUrl = await uploadToImageKit(
        imageBuffer,
        `aurora-${Date.now()}.png`
      );
    } catch (uploadError) {
      console.warn(
        "ImageKit upload failed, falling back to inline base64 PNG:",
        uploadError?.message || uploadError
      );
    }

    const imageUrl =
      uploadedUrl || `data:image/png;base64,${imageBuffer.toString("base64")}`;
    return { imageUrl };
  } catch (error) {
    console.error("Cloudflare image generation failed:", error?.message || error);
    return {
      error: error?.message || "Image generation failed.",
    };
  }
};

const getToolStatusLabel = (toolName) => {
  switch (toolName) {
    case "save_note":
      return "Saving note...";
    case "get_notes":
      return "Fetching notes...";
    case "generate_image":
      return "Generating image...";
    default:
      return "Running tool...";
  }
};

// Tool calls dispatch karta hai; notes wale tools ke liye logged-in userId zaroori hai
const executeAgentTool = async (name, args = {}, { userId } = {}) => {
  switch (name) {
    case "save_note": {
      if (!userId) {
        return { error: "Please log in to save or view personal notes." };
      }
      const content = String(args?.content || "").trim();
      if (!content) {
        return { error: "Note content cannot be empty." };
      }
      const note = await noteModel.create({ userId, content });
      return {
        success: true,
        note: {
          id: note._id.toString(),
          content: note.content,
          createdAt: note.createdAt,
        },
      };
    }

    case "get_notes": {
      if (!userId) {
        return { error: "Please log in to save or view personal notes." };
      }
      const notes = await noteModel
        .find({ userId })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
      return {
        notes: notes.map((n) => ({
          id: n._id.toString(),
          content: n.content,
          createdAt: n.createdAt,
        })),
      };
    }

    case "generate_image": {
      const prompt = String(args?.prompt || "").trim();
      if (!prompt) {
        return { error: "Image prompt cannot be empty." };
      }
      const result = await generateImageWithCloudflare(prompt);
      if (result?.error || !result?.imageUrl) {
        return { error: result?.error || "Failed to generate image." };
      }
      const { imageUrl } = result;
      return {
        imageUrl,
        markdown: `![Generated Image](${imageUrl})`,
        instruction:
          "Embed this exact Markdown image syntax directly in your reply without turning it into a plain link.",
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
};

export {
  functionDeclarations,
  openAITools,
  executeAgentTool,
  getToolStatusLabel,
};
