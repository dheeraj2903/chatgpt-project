import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./ChatSidebar.scss";
import ProfileMenu from "./ProfileMenu";
import ThemeToggle from "../common/ThemeToggle.jsx";
import AuroraLogo from "../common/AuroraLogo.jsx";
import { Check, Pencil, Search, Trash2, X } from "lucide-react";

const ChatSidebar = ({
  chats,
  activeChatId,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onRenameChat,
  isLoadingChats,
  open,
  handleLogout,
  user,
  onLogoClick,
}) => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [editingChatId, setEditingChatId] = useState(null);
  const [editTitle, setEditTitle] = useState("");

  const filteredChats = chats.filter((c) =>
    (c.title || "New Chat").toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const startEditing = (e, chat) => {
    e.stopPropagation();
    setEditingChatId(chat._id);
    setEditTitle(chat.title || "");
  };

  const cancelEditing = (e) => {
    if (e) e.stopPropagation();
    setEditingChatId(null);
    setEditTitle("");
  };

  const submitRename = async (e, chatId) => {
    if (e) e.stopPropagation();
    const trimmed = editTitle.trim();
    if (!trimmed) {
      cancelEditing();
      return;
    }
    if (onRenameChat) {
      await onRenameChat(chatId, trimmed);
    }
    setEditingChatId(null);
    setEditTitle("");
  };

  return (
    <aside
      className={"chat-sidebar " + (open ? "open" : "")}
      aria-label="Previous chats"
    >
      <div className="sidebar-header">
        <button
          type="button"
          className="sidebar-brand"
          onClick={onLogoClick}
          aria-label="Aurora AI Home"
        >
          <AuroraLogo size={20} className="sidebar-brand-logo" />
          <span>Aurora AI</span>
        </button>
        <div className="sidebar-header-actions">
          <ThemeToggle />
          <button type="button" className="small-btn" onClick={onNewChat}>
            New
          </button>
        </div>
      </div>

      <div className="sidebar-search-wrap">
        <Search size={14} className="sidebar-search-icon" aria-hidden="true" />
        <input
          type="text"
          className="sidebar-search-input"
          placeholder="Search chats..."
          aria-label="Search chats"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            className="sidebar-search-clear"
            onClick={() => setSearchQuery("")}
            aria-label="Clear search"
          >
            <X size={13} />
          </button>
        )}
      </div>

      <nav className="chat-list">
        {isLoadingChats ? (
          <div className="sidebar-skeletons" aria-busy="true" aria-label="Loading chats">
            <div className="sidebar-skeleton-item skeleton-shimmer" />
            <div className="sidebar-skeleton-item skeleton-shimmer" />
            <div className="sidebar-skeleton-item skeleton-shimmer" />
            <div className="sidebar-skeleton-item skeleton-shimmer" />
            <div className="sidebar-skeleton-item skeleton-shimmer" />
          </div>
        ) : (
          <>
            {filteredChats.map((c) => {
              const isEditing = editingChatId === c._id;
              return (
                <div
                  key={c._id}
                  className={
                    "chat-list-item-row " + (c._id === activeChatId ? "active" : "")
                  }
                >
                  {isEditing ? (
                    <div className="chat-rename-row">
                      <input
                        type="text"
                        className="chat-rename-input"
                        value={editTitle}
                        autoFocus
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            submitRename(e, c._id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEditing(e);
                          }
                        }}
                        aria-label="Rename chat title"
                      />
                      <button
                        type="button"
                        className="chat-action-btn confirm"
                        onClick={(e) => submitRename(e, c._id)}
                        aria-label="Save title"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        className="chat-action-btn"
                        onClick={cancelEditing}
                        aria-label="Cancel rename"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="chat-select-btn"
                        onClick={() => onSelectChat(c._id)}
                      >
                        <span className="title-line">{c.title}</span>
                      </button>

                      <div className="chat-row-actions">
                        <button
                          type="button"
                          className="chat-action-btn"
                          onClick={(e) => startEditing(e, c)}
                          aria-label="Rename chat"
                          title="Rename"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="delete-chat-btn"
                          onClick={() => onDeleteChat(c._id)}
                          aria-label="Delete chat"
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            {!isLoadingChats && filteredChats.length === 0 && (
              <p className="empty-hint">
                {searchQuery ? "No matching chats." : "No chats yet."}
              </p>
            )}
          </>
        )}
      </nav>

      {user ? (
        <ProfileMenu user={user} onLogout={handleLogout} />
      ) : (
        <div className="sidebar-auth-footer">
          <button
            type="button"
            className="sidebar-auth-btn sidebar-auth-login"
            onClick={() => navigate("/login")}
          >
            Log in
          </button>
          <button
            type="button"
            className="sidebar-auth-btn sidebar-auth-signup"
            onClick={() => navigate("/register")}
          >
            Sign up
          </button>
        </div>
      )}
    </aside>
  );
};

export default ChatSidebar;
