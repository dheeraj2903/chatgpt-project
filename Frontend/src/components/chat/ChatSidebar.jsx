import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./ChatSidebar.scss";
import ProfileMenu from "./ProfileMenu";
import ThemeToggle from "../common/ThemeToggle.jsx";
import AuroraLogo from "../common/AuroraLogo.jsx";
import { MoreHorizontal, Pencil, Search, SquarePen, Trash2, X } from "lucide-react";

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
  const [openMenu, setOpenMenu] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!openMenu) return;

    const handleMouseDown = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
      }
    };

    const handleClose = () => setOpenMenu(null);

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleClose);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleClose);
    };
  }, [openMenu]);

  const filteredChats = chats.filter((c) =>
    (c.title || "New Chat").toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const toggleMenu = (e, chatId) => {
    e.stopPropagation();
    if (openMenu?.chatId === chatId) {
      setOpenMenu(null);
      return;
    }
    // Menu ko fixed viewport coords pe khol rahe hain taaki .chat-list overflow se clip na ho
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 86;
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - menuHeight - 12));
    const left = rect.right + 8;
    setOpenMenu({ chatId, top, left });
  };

  const startEditing = (e, chat) => {
    e.stopPropagation();
    setOpenMenu(null);
    setEditingChatId(chat._id);
    setEditTitle(chat.title || "");
  };

  const handleDeleteClick = (e, chatId) => {
    e.stopPropagation();
    setOpenMenu(null);
    onDeleteChat(chatId);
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
          <button
            type="button"
            className="sidebar-header-icon-btn"
            onClick={onNewChat}
            aria-label="New chat"
            title="New chat"
          >
            <SquarePen size={17} aria-hidden="true" />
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

      <nav className="chat-list" onScroll={() => openMenu && setOpenMenu(null)}>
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
              const isMenuOpen = openMenu?.chatId === c._id;
              return (
                <div
                  key={c._id}
                  className={
                    "chat-list-item-row " +
                    (c._id === activeChatId ? "active " : "") +
                    (isMenuOpen ? "menu-open" : "")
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
                        onBlur={() => cancelEditing()}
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

                      <div
                        className="chat-row-actions"
                        ref={isMenuOpen ? menuRef : null}
                      >
                        <button
                          type="button"
                          className={
                            "chat-menu-trigger " + (isMenuOpen ? "open" : "")
                          }
                          onClick={(e) => toggleMenu(e, c._id)}
                          aria-label="Chat options"
                          aria-expanded={isMenuOpen}
                          aria-haspopup="menu"
                        >
                          <MoreHorizontal size={15} />
                        </button>

                        {isMenuOpen && (
                          <div
                            className="chat-row-popover"
                            role="menu"
                            style={{
                              position: "fixed",
                              top: `${openMenu.top}px`,
                              left: `${openMenu.left}px`,
                              zIndex: 9999,
                            }}
                          >
                            <button
                              type="button"
                              className="chat-popover-item"
                              role="menuitem"
                              onClick={(e) => startEditing(e, c)}
                            >
                              <Pencil size={14} aria-hidden="true" />
                              <span>Rename</span>
                            </button>
                            <button
                              type="button"
                              className="chat-popover-item danger"
                              role="menuitem"
                              onClick={(e) => handleDeleteClick(e, c._id)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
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
