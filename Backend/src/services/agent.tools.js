import { Type } from "@google/genai";
import noteModel from "../models/note.model.js";

const functionDeclarations = [
  {
    name: "save_note",
    description:
      "Save a personal note or reminder for the logged-in user in MongoDB.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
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
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "generate_image",
    description:
      "Generate an image from a descriptive text prompt and return its URL so it can be embedded in Markdown as ![Generated Image](imageUrl).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description: "Detailed visual prompt describing the image to generate.",
        },
      },
      required: ["prompt"],
    },
  },
];

const getPollinationsFallbackUrl = (prompt) =>
  `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?nologo=true`;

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

const generateImageWithCloudflare = async (prompt) => {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !apiToken) {
    return getPollinationsFallbackUrl(prompt);
  }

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
    throw new Error(`Cloudflare AI error (${response.status}): ${errText}`);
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
      throw new Error("Cloudflare AI response did not contain a base64 image");
    }
    const cleanBase64 = base64Image.replace(/^data:image\/\w+;base64,/, "");
    imageBuffer = Buffer.from(cleanBase64, "base64");
  }

  const uploadedUrl = await uploadToImageKit(
    imageBuffer,
    `aurora-${Date.now()}.png`
  );

  return uploadedUrl || getPollinationsFallbackUrl(prompt);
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
      const imageUrl = await generateImageWithCloudflare(prompt);
      return { imageUrl };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
};

export { functionDeclarations, executeAgentTool, getToolStatusLabel };
