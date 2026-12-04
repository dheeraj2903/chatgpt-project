const FILLER_PREFIX_REGEX =
  /^(?:can you|could you|would you|will you|please|explain me about|explain to me|explain|tell me about|tell me|what is|what are|how do i|how to|help me with|give me|write an|write a)\s+/i;

const REFUSAL_TITLE_REGEX =
  /^(?:i['’]?m\s+sorry|i\s+cannot|i\s+can['’]?t|sorry|apologies|as\s+an\s+ai|i\s+am\s+unable|unable\s+to)\b/i;

export const isRefusalTitle = (title) =>
  REFUSAL_TITLE_REGEX.test(String(title || "").trim());

const toTitleCase = (str) =>
  str
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const trimAtWordBoundary = (str, maxLen = 36) => {
  if (str.length <= maxLen) return str;
  const sliced = str.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace >= 16) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced.trim();
};

/**
 * Formats a raw user message into a clean, concise chat title with zero AI calls.
 */
export const formatSmartTitle = (rawMessage) => {
  const cleaned = String(rawMessage || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[?!.]+$/g, "")
    .trim();

  if (!cleaned || isRefusalTitle(cleaned)) return "New Chat";

  let stripped = cleaned;
  let prev;
  do {
    prev = stripped;
    stripped = stripped.replace(FILLER_PREFIX_REGEX, "").trim();
  } while (stripped !== prev);

  stripped = stripped.replace(/[?!.]+$/g, "").trim();

  const base = stripped.length >= 3 ? stripped : cleaned;
  const titled = toTitleCase(base);

  return trimAtWordBoundary(titled, 36) || "New Chat";
};

/**
 * Rejects empty, truncated, or refusal LLM titles and falls back to a clean title from the user's message.
 */
export const sanitizeChatTitle = (rawTitle, fallbackMessage) => {
  const cleaned = String(rawTitle || "")
    .replace(/["'`*_#]/g, "")
    .replace(/[.!?:;,\n\r]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);

  if (!cleaned || cleaned.length < 4 || isRefusalTitle(cleaned)) {
    return formatSmartTitle(fallbackMessage);
  }

  return cleaned;
};
