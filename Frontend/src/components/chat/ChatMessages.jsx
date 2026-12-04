import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, FileText, Pencil, RotateCcw, Square, Volume2, X } from "lucide-react";
import MarkdownRenderer from "./MarkdownRenderer";
import "./ChatMessages.scss";

// Web Speech TTS natural padh sake isliye markdown aur emojis hata rahe hain
const stripMarkdownForTTS = (text) => {
  if (!text) return "";
  return text
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/^```[^\n]*\n?/, "").replace(/```$/, "")
    )
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^([-*_]){3,}\s*$/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~)/g, "")
    .replace(/\|/g, " ")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
};

const ChatMessages = ({
  messages,
  isSending,
  isLoadingMessages,
  agentStatus,
  onRegenerate,
  onEditMessage,
}) => {
  const bottomRef = useRef(null);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [speakingIndex, setSpeakingIndex] = useState(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [editText, setEditText] = useState("");
  const utteranceRef = useRef(null);

  const isStreaming = messages.some((m) => m.isStreaming);
  const lastContent = messages[messages.length - 1]?.content || "";

  // Token streaming ke time instant scroll rakhte hain taaki smooth-scroll lag na kare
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

    if (speakingIndex === index) {
      window.speechSynthesis.cancel();
      utteranceRef.current = null;
      setSpeakingIndex(null);
      return;
    }

    window.speechSynthesis.cancel();
    utteranceRef.current = null;

    const cleanText = stripMarkdownForTTS(rawContent);
    if (!cleanText) {
      setSpeakingIndex(null);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    // Devanagari text ho toh Hindi voice, warna Indian English voice select kar rahe hain
    const hasDevanagari = /[\u0900-\u097F]/.test(cleanText);
    const targetLang = hasDevanagari ? "hi-IN" : "en-IN";
    utterance.lang = targetLang;

    const voices = window.speechSynthesis.getVoices?.() || [];
    const matchingVoice =
      voices.find((v) => v.lang?.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) =>
        v.lang?.toLowerCase().startsWith(targetLang.split("-")[0].toLowerCase())
      );
    if (matchingVoice) {
      utterance.voice = matchingVoice;
    }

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

  const startEditing = (index, content) => {
    setEditingIndex(index);
    setEditText(content);
  };

  const cancelEditing = () => {
    setEditingIndex(null);
    setEditText("");
  };

  const submitEdit = (index) => {
    const trimmed = editText.trim();
    if (!trimmed) return;
    setEditingIndex(null);
    setEditText("");
    onEditMessage?.(index, trimmed);
  };

  if (isLoadingMessages) {
    return (
      <div className="messages messages-skeleton" aria-busy="true" aria-label="Loading messages">
        <div className="msg msg-user">
          <div className="skeleton-bubble skeleton-shimmer skeleton-user" />
        </div>
        <div className="msg msg-ai">
          <div className="skeleton-ai-group">
            <div className="skeleton-line skeleton-shimmer skeleton-line-1" />
            <div className="skeleton-line skeleton-shimmer skeleton-line-2" />
            <div className="skeleton-line skeleton-shimmer skeleton-line-3" />
          </div>
        </div>
        <div className="msg msg-user">
          <div className="skeleton-bubble skeleton-shimmer skeleton-user-sm" />
        </div>
        <div className="msg msg-ai">
          <div className="skeleton-ai-group skeleton-ai-group-sm">
            <div className="skeleton-line skeleton-shimmer skeleton-line-1" />
            <div className="skeleton-line skeleton-shimmer skeleton-line-2" />
            <div className="skeleton-line skeleton-shimmer skeleton-line-3" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="messages" aria-live="polite">
      {messages.map((m, index) => {
        const isSpeaking = speakingIndex === index;
        const isEditing = editingIndex === index;
        const isLatestAi = m.type === "ai" && index === messages.length - 1;

        return (
          <div key={m.id || index} className={`msg msg-${m.type}`}>
            <div className="msg-role" aria-hidden="true">
              {m.type === "user" ? "You" : "Aurora"}
            </div>

            <div className={`msg-bubble ${m.isStreaming ? "streaming" : ""}`}>
              {m.type === "user" && (m.attachmentPreview || m.attachmentName) && (
                <div className="msg-attachment">
                  {m.attachmentPreview ? (
                    <img
                      src={m.attachmentPreview}
                      alt={m.attachmentName || "Attachment"}
                      className="msg-attachment-img"
                    />
                  ) : (
                    <div className="msg-attachment-badge">
                      <FileText size={13} />
                      <span>{m.attachmentName}</span>
                    </div>
                  )}
                </div>
              )}

              {isEditing ? (
                <div className="msg-edit-box">
                  <textarea
                    className="msg-edit-textarea"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitEdit(index);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        cancelEditing();
                      }
                    }}
                    rows={2}
                    autoFocus
                  />
                  <div className="msg-edit-actions">
                    <button
                      type="button"
                      className="msg-edit-cancel"
                      onClick={cancelEditing}
                    >
                      <X size={13} />
                      <span>Cancel</span>
                    </button>
                    <button
                      type="button"
                      className="msg-edit-save"
                      onClick={() => submitEdit(index)}
                      disabled={!editText.trim()}
                    >
                      <Check size={13} />
                      <span>Save &amp; Send</span>
                    </button>
                  </div>
                </div>
              ) : m.type === "ai" ? (
                m.isStreaming && !m.content ? (
                  <div className="thinking-inline" aria-label="Aurora is thinking">
                    <span className="thinking-dots" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </span>
                    <span className="thinking-shimmer-text">Aurora is thinking...</span>
                  </div>
                ) : (
                  <MarkdownRenderer content={m.content} />
                )
              ) : (
                m.content
              )}

              {m.isStreaming && m.content && <span className="stream-cursor" aria-hidden="true" />}
            </div>

            {!m.isStreaming && !isEditing && (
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

                {m.type === "user" && !isSending && (
                  <button
                    type="button"
                    aria-label="Edit prompt"
                    title="Edit prompt"
                    onClick={() => startEditing(index, m.content)}
                  >
                    <Pencil size={13} />
                  </button>
                )}

                {m.type === "ai" && (
                  <>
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

                    {isLatestAi && !isSending && (
                      <button
                        type="button"
                        aria-label="Regenerate response"
                        title="Regenerate"
                        onClick={onRegenerate}
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Subtle agent tool-status pill above streaming/pending response */}
      {agentStatus && isSending && !isStreaming && (
        <div className="msg msg-ai pending" aria-live="polite">
          <div className="agent-status-pill">
            <span className="agent-status-dot" aria-hidden="true" />
            <span>{agentStatus}</span>
          </div>
        </div>
      )}

      {/* Sleek minimal borderless Thinking indicator */}
      {isSending && !isStreaming && !agentStatus && (
        <div className="msg msg-ai pending" aria-label="Aurora is thinking">
          <div className="thinking-inline">
            <span className="thinking-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className="thinking-shimmer-text">Aurora is thinking...</span>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
};

export default ChatMessages;
