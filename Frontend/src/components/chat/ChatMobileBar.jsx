// ChatMobileBar.jsx
import React from 'react';
import './ChatMobileBar.scss';
import '../../pages/Home.scss';
import ThemeToggle from '../common/ThemeToggle.jsx';
import AuroraLogo from '../common/AuroraLogo.jsx';

const ChatMobileBar = ({ onToggleSidebar }) => (
  <header className="chat-mobile-bar">
    <button className="chat-icon-btn" onClick={onToggleSidebar} aria-label="Toggle chat history">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="4" x2="20" y1="12" y2="12" />
        <line x1="4" x2="20" y1="6" y2="6" />
        <line x1="4" x2="20" y1="18" y2="18" />
      </svg>
    </button>
    <div className="chat-app-title">
      <AuroraLogo size={18} className="chat-mobile-logo" />
      <span>Aurora AI</span>
    </div>
    <div className="chat-mobile-actions">
      <ThemeToggle />
    </div>
  </header>
);

export default ChatMobileBar;
