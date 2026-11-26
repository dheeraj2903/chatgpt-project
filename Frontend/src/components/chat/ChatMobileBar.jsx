import React from "react";
import ThemeToggle from "../common/ThemeToggle.jsx";
import "./ChatMobileBar.scss";

const ChatMobileBar = ({ onToggleSidebar, onNewChat }) => (
  <header className="chat-mobile-bar">
    <button
      type="button"
      className="chat-icon-btn"
      onClick={onToggleSidebar}
      aria-label="Toggle chat history"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="4" x2="20" y1="12" y2="12" />
        <line x1="4" x2="20" y1="6" y2="6" />
        <line x1="4" x2="20" y1="18" y2="18" />
      </svg>
    </button>
    <h1 className="chat-app-title">Aurora AI</h1>
    <div className="chat-mobile-actions">
      <ThemeToggle />
      <button
        type="button"
        className="chat-icon-btn"
        onClick={onNewChat}
        aria-label="New chat"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" x2="19" y1="12" y2="12" />
        </svg>
      </button>
    </div>
  </header>
);

export default ChatMobileBar;
