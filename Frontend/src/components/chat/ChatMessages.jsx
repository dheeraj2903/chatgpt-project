import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Volume2, Square } from "lucide-react";
import MarkdownRenderer from "./MarkdownRenderer";
import "./ChatMessages.css";

const stripMarkdownForTTS = (text) => {
  if (!text) return "";
  return text
    // Remove fenced code blocks (keep inner text or omit code syntax)
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/^```[^\n]*\n?/, "").replace(/```$/, "")
    )
    // Remove inline code backticks
    .replace(/`([^`]+)`/g, "$1")
    // Convert markdown images ![alt](url) -> alt
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    // Convert markdown links [text](url) -> text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    // Remove headings (#, ##, ###, etc.)
    .replace(/^#{1,6}\s+/gm, "")
    // Remove blockquotes (>)
    .replace(/^>\s?/gm, "")
    // Remove horizontal rules
    .replace(/^([-*_]){3,}\s*$/gm, "")
    // Remove unordered list bullets (-, *, +) and ordered list numbers (1.)
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    // Remove bold/italic/strikethrough markers (*, _, ~)
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    // Remove table pipes and separator lines
    .replace(/\|/g, " ")
    // Remove emojis and pictographs
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    // Collapse extra whitespace/newlines
    .replace(/\s+/g, " ")
    .trim();
};

const ChatMessages = ({ messages, isSending, isLoadingMessages }) => {
  const bottomRef = useRef(null);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [speakingIndex, setSpeakingIndex] = useState(null);
  const utteranceRef = useRef(null);

  const isStreaming = messages.some((m) => m.isStreaming);
  const lastContent = messages[messages.length - 1]?.content || "";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: isStreaming ? "auto" : "smooth" });
  }, [messages.length, lastContent, isSending, isLoadingMessages, isStreaming]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleToggleSpeak = (index, rawContent) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;

    // If this message is currently speaking, stop immediately and do NOT restart
    if (speakingIndex === index) {
      window.speechSynthesis.cancel();
      utteranceRef.current = null;
      setSpeakingIndex(null);
      return;
    }

    // Cancel any other active utterance before starting the new one
    window.speechSynthesis.cancel();
    utteranceRef.current = null;

    const cleanText = stripMarkdownForTTS(rawContent);
    if (!cleanText) {
      setSpeakingIndex(null);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utteranceRef.current = utterance;
    setSpeakingIndex(index);

    utterance.onend = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
        setSpeakingIndex(null);
      }
    };

    utterance.onerror = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
        setSpeakingIndex(null);
      }
    };

    window.speechSynthesis.speak(utterance);
  };

  if (isLoadingMessages) {
    return (
      <div className="messages messages-skeleton" aria-busy="true" aria-label="Loading messages">
        <div className="msg msg-user">
          <div className="skeleton-bubble skeleton-shimmer skeleton-user" />
        </div>
        <div className="msg msg-ai">
          <div className="skeleton-bubble skeleton-shimmer skeleton-ai-lg" />
        </div>
        <div className="msg msg-user">
          <div className="skeleton-bubble skeleton-shimmer skeleton-user-sm" />
        </div>
        <div className="msg msg-ai">
          <div className="skeleton-bubble skeleton-shimmer skeleton-ai-md" />
        </div>
      </div>
    );
  }

  return (
    <div className="messages" aria-live="polite">
      {messages.map((m, index) => {
        const isSpeaking = speakingIndex === index;
        return (
          <div key={m.id || index} className={`msg msg-${m.type}`}>
            <div className="msg-role" aria-hidden="true">
              {m.type === "user" ? "You" : "Aurora"}
            </div>

            <div className={`msg-bubble ${m.isStreaming ? "streaming" : ""}`}>
              {m.type === "ai" ? (
                <MarkdownRenderer content={m.content} />
              ) : (
                m.content
              )}
              {m.isStreaming && <span className="stream-cursor" aria-hidden="true" />}
            </div>

            {!m.isStreaming && (
              <div
                className={`msg-actions ${isSpeaking ? "always-visible" : ""}`}
                role="group"
                aria-label="Message actions"
              >
                <button
                  type="button"
                  aria-label="Copy message"
                  title="Copy"
                  onClick={() => {
                    navigator.clipboard.writeText(m.content);
                    setCopiedIndex(index);
                    setTimeout(() => {
                      setCopiedIndex(null);
                    }, 1500);
                  }}
                >
                  {copiedIndex === index ? <Check size={14} /> : <Copy size={14} />}
                </button>

                {m.type === "ai" && (
                  <button
                    type="button"
                    className={isSpeaking ? "speaking-active" : ""}
                    aria-label={isSpeaking ? "Stop reading aloud" : "Read aloud"}
                    title={isSpeaking ? "Stop speaking" : "Read aloud"}
                    onClick={() => handleToggleSpeak(index, m.content)}
                  >
                    {isSpeaking ? (
                      <Square size={12} fill="currentColor" />
                    ) : (
                      <Volume2 size={14} />
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Sleek minimal borderless Thinking indicator */}
      {isSending && !isStreaming && (
        <div className="msg msg-ai pending" aria-label="Aurora is thinking">
          <div className="thinking-inline">
            <span className="thinking-mark" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3L4 20H8.2L9.9 16H14.1L15.8 20H20L12 3ZM10.9 13.2L12 10.2L13.1 13.2H10.9Z"
                  fill="currentColor"
                />
              </svg>
            </span>
            <span className="thinking-shimmer-text">Thinking...</span>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
};

export default ChatMessages;
