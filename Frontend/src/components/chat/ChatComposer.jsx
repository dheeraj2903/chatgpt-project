import React, { useCallback, useRef, useLayoutEffect } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import './ChatComposer.css';

const ChatComposer = ({ input, setInput, onSend, onStop, isSending, inputRef }) => {
  const internalRef = useRef(null);
  const textareaRef = inputRef || internalRef;

  // Auto-grow textarea height up to max-height
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 260) + 'px';
  }, [input, textareaRef]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isSending && input.trim()) {
        onSend();
      }
    }
  }, [onSend, input, isSending]);

  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!isSending && input.trim()) onSend();
      }}
    >
      <div className="composer-surface" data-state={isSending ? 'sending' : undefined}>
        <div className="composer-field">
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
          <div className="composer-hint" aria-hidden="true">
            Enter ↵ to send • Shift+Enter = newline
          </div>
        </div>

        {isSending ? (
          <button
            type="button"
            className="send-btn icon-btn stop-btn"
            onClick={onStop}
            aria-label="Stop generating"
            title="Stop generating"
          >
            <Square size={15} fill="currentColor" />
          </button>
        ) : (
          <button
            type="submit"
            className="send-btn icon-btn"
            disabled={!input.trim()}
            aria-label="Send message"
            title="Send message"
          >
            <span className="send-icon" aria-hidden="true">
              <ArrowUp size={18} strokeWidth={2.25} />
            </span>
          </button>
        )}
      </div>
    </form>
  );
};

export default ChatComposer;
