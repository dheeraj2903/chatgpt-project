const FILLER_PREFIX_REGEX =
  /^(?:can you|could you|would you|will you|please|explain me about|explain to me|explain|tell me about|tell me|what is|what are|how do i|how to|help me with|give me|write an|write a)\s+/i;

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

  if (!cleaned) return "New Chat";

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
