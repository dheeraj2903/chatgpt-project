import React, { useCallback, useRef, useLayoutEffect } from "react";
import { ArrowUp, FileText, Paperclip, Square, X } from "lucide-react";
import { toast } from "react-toastify";
import "./ChatComposer.scss";

const AI_MODES = [
  { id: "general", label: "General" },
  { id: "code", label: "Code Expert" },
  { id: "concise", label: "Concise" },
];

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const ChatComposer = ({
  input,
  setInput,
  onSend,
  onStop,
  isSending,
  inputRef,
  mode,
  setMode,
  attachment,
  setAttachment,
}) => {
  const internalRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = inputRef || internalRef;

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [input, textareaRef]);

  const canSend = Boolean(input.trim() || attachment);

  const handleKeyDown = useCallback(
    (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (!isSending && canSend) {
          onSend();
        }
      }
    },
    [onSend, isSending, canSend]
  );

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      toast.error("File size must be under 5 MB");
      return;
    }

    const isPdf = file.type === "application/pdf" || file.name?.toLowerCase().endsWith(".pdf");
    const mimeType = isPdf ? "application/pdf" : file.type || "text/plain";
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const cleanBase64 = result.replace(/^data:[^;]+;base64,/, "").trim();
      setAttachment({
        name: file.name,
        mimeType,
        data: cleanBase64,
        previewUrl: mimeType.startsWith("image/") ? result : null,
      });
    };
    reader.onerror = () => {
      toast.error("Failed to read file");
    };
    reader.readAsDataURL(file);
  };

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!isSending && canSend) onSend();
      }}
    >
      <div className="composer-surface" data-state={isSending ? "sending" : undefined}>
        {attachment && (
          <div className="composer-attachments">
            <div className="attachment-chip">
              {attachment.previewUrl ? (
                <img
                  src={attachment.previewUrl}
                  alt={attachment.name}
                  className="attachment-thumb"
                />
              ) : (
                <FileText size={14} className="attachment-file-icon" />
              )}
              <span className="attachment-name">{attachment.name}</span>
              <button
                type="button"
                className="attachment-remove"
                onClick={() => setAttachment(null)}
                aria-label="Remove attachment"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        <textarea
          ref={textareaRef}
          className="composer-input"
          placeholder="Ask Aurora anything..."
          aria-label="Message"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          spellCheck
          autoComplete="off"
        />

        <div className="composer-toolbar">
          <div className="composer-tools-left">
            <input
              ref={fileInputRef}
              type="file"
              className="composer-file-input"
              accept="image/png,image/jpeg,image/webp,application/pdf,.txt,.md,.js,.jsx,.ts,.tsx,.py,.json,.csv,.html,.css"
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="attach-btn"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach image or file"
              title="Attach image or file"
            >
              <Paperclip size={15} />
            </button>

            <div className="mode-pills" role="group" aria-label="AI Mode">
              {AI_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`mode-pill ${mode === m.id ? "active" : ""}`}
                  onClick={() => setMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="composer-tools-right">
            {isSending ? (
              <button
                type="button"
                className="send-btn icon-btn stop-btn"
                onClick={onStop}
                aria-label="Stop generating"
                title="Stop generating"
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                className="send-btn icon-btn"
                disabled={!canSend}
                aria-label="Send message"
                title="Send message"
              >
                <span className="send-icon" aria-hidden="true">
                  <ArrowUp size={17} strokeWidth={2.25} />
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
};

export default ChatComposer;
