import { useEffect, useRef, useState } from "react";
import { Code2, FileText, Lightbulb, Sparkles } from "lucide-react";
import ChatMobileBar from "../components/chat/ChatMobileBar.jsx";
import ChatSidebar from "../components/chat/ChatSidebar.jsx";
import ChatMessages from "../components/chat/ChatMessages.jsx";
import ChatComposer from "../components/chat/ChatComposer.jsx";
import LoginRequiredModal from "../components/chat/LoginRequiredModal.jsx";
import ConfirmDeleteModal from "../components/chat/ConfirmDeleteModal.jsx";
import "./Home.scss";

import api from "../utils/api.js";
import { io } from "socket.io-client";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useDispatch, useSelector } from "react-redux";
import {
  startNewChat,
  selectChat,
  setInput,
  sendingStarted,
  sendingFinished,
  setChats,
} from "../store/chatSlice.js";

const STARTER_PROMPTS = [
  {
    icon: Code2,
    title: "Debug or Refactor Code",
    description: "Review a function, spot bugs, and suggest cleaner patterns.",
    prompt: "Help me refactor a JavaScript async function for better error handling and readability.",
  },
  {
    icon: Sparkles,
    title: "Brainstorm Product Ideas",
    description: "Generate creative concepts, names, and feature roadmaps.",
    prompt: "Brainstorm 5 unique SaaS micro-product ideas for developers in 2026.",
  },
  {
    icon: Lightbulb,
    title: "Explain a Complex Topic",
    description: "Break down technical concepts with clear analogies.",
    prompt: "Explain how vector databases and RAG memory work in simple terms with a real-world analogy.",
  },
  {
    icon: FileText,
    title: "Draft & Polish Writing",
    description: "Write crisp emails, docs, or summaries in seconds.",
    prompt: "Draft a concise, high-impact launch announcement for a new AI workspace app.",
  },
];

const buildChatTitle = (text) => {
  const words = text.trim().split(/\s+/).slice(0, 6);
  return words.join(" ") || "New Chat";
};

const Home = () => {
  const dispatch = useDispatch();

  const chats = useSelector((state) => state.chat.chats);
  const activeChatId = useSelector((state) => state.chat.activeChatId);
  const input = useSelector((state) => state.chat.input);
  const isSending = useSelector((state) => state.chat.isSending);

  const [user, setUser] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [socket, setSocket] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [deleteChatId, setDeleteChatId] = useState(null);
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [mode, setMode] = useState("general");
  const [attachment, setAttachment] = useState(null);
  const [agentStatus, setAgentStatus] = useState("");

  const composerInputRef = useRef(null);
  const activeChatIdRef = useRef(activeChatId);
  const navigate = useNavigate();

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setSidebarOpen(false);
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handleResetHome = () => {
    dispatch(selectChat(null));
    activeChatIdRef.current = null;
    setMessages([]);
    setAgentStatus("");
    setSidebarOpen(false);
  };

  const handleNewChat = () => {
    dispatch(selectChat(null));
    activeChatIdRef.current = null;
    setMessages([]);
    setAttachment(null);
    setAgentStatus("");
    setSidebarOpen(false);
    setTimeout(() => {
      composerInputRef.current?.focus();
    }, 0);
  };

  const handleDeleteChat = (chatId) => {
    setDeleteChatId(chatId);
  };

  const confirmDeleteChat = async () => {
    try {
      await api.delete(`/api/chat/${deleteChatId}`);
      dispatch(setChats(chats.filter((c) => c._id !== deleteChatId)));

      if (deleteChatId === activeChatId) {
        dispatch(selectChat(null));
        activeChatIdRef.current = null;
        setMessages([]);
      }

      toast.success("Chat deleted");
    } catch {
      toast.error("Delete failed");
    } finally {
      setDeleteChatId(null);
    }
  };

  const handleRenameChat = async (chatId, newTitle) => {
    try {
      const res = await api.patch(`/api/chat/${chatId}`, { title: newTitle });
      const updatedTitle = res.data.chat?.title || newTitle;
      dispatch(
        setChats(
          chats.map((c) => (c._id === chatId ? { ...c, title: updatedTitle } : c))
        )
      );
      toast.success("Chat renamed");
    } catch {
      toast.error("Failed to rename chat");
    }
  };

  const handleLogout = async () => {
    try {
      await api.post("/api/auth/logout");
      localStorage.removeItem("wasLoggedIn");

      setUser(null);
      dispatch(setChats([]));
      dispatch(selectChat(null));
      activeChatIdRef.current = null;
      setMessages([]);

      toast.success("Signed out");
      navigate("/");
    } catch {
      toast.error("Sign out failed");
    }
  };

  useEffect(() => {
    const wasLoggedIn = localStorage.getItem("wasLoggedIn");

    if (wasLoggedIn) {
      setIsLoadingChats(true);
      const minDelay = new Promise((resolve) => setTimeout(resolve, 500));
      Promise.all([
        api
          .get("/api/auth/me")
          .then((res) => {
            setUser(res.data.user);
            localStorage.setItem("wasLoggedIn", "true");
            return api.get("/api/chat");
          })
          .then((chatRes) => {
            dispatch(setChats(chatRes.data.chats.reverse()));
          }),
        minDelay,
      ])
        .catch(() => {
          setUser(null);
          dispatch(setChats([]));
          dispatch(selectChat(null));
          localStorage.removeItem("wasLoggedIn");
        })
        .finally(() => {
          setIsLoadingChats(false);
        });
    }

    const tempSocket = io(import.meta.env.VITE_API_URL || "/", {
      withCredentials: true,
    });

    tempSocket.on("ai-user-saved", ({ chat, messageId }) => {
      if (chat && activeChatIdRef.current && chat !== activeChatIdRef.current) {
        return;
      }
      setMessages((prev) => {
        const next = [...prev];
        for (let i = next.length - 1; i >= 0; i -= 1) {
          if (next[i].type === "user" && !next[i].id) {
            next[i] = { ...next[i], id: messageId };
            break;
          }
        }
        return next;
      });
    });

    tempSocket.on("agent-status", (payload) => {
      const statusText =
        typeof payload === "string" ? payload : payload?.status || "";
      setAgentStatus(statusText);
    });

    tempSocket.on("ai-chunk", ({ chat, chunk }) => {
      if (chat && activeChatIdRef.current && chat !== activeChatIdRef.current) {
        return;
      }
      setAgentStatus("");
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.type === "ai" && last.isStreaming) {
          return [
            ...prev.slice(0, -1),
            { ...last, content: last.content + chunk },
          ];
        }
        return [
          ...prev,
          {
            type: "ai",
            content: chunk,
            isStreaming: true,
          },
        ];
      });
    });

    tempSocket.on("ai-done", ({ chat, messageId }) => {
      if (chat && activeChatIdRef.current && chat !== activeChatIdRef.current) {
        return;
      }
      setAgentStatus("");
      setMessages((prev) =>
        prev.map((m) =>
          m.isStreaming ? { ...m, isStreaming: false, id: messageId || m.id } : m
        )
      );
      dispatch(sendingFinished());
    });

    tempSocket.on("ai-response", (messagePayload) => {
      setAgentStatus("");
      setMessages((prev) => [
        ...prev,
        {
          type: "ai",
          content: messagePayload.content,
        },
      ]);
      dispatch(sendingFinished());
    });

    tempSocket.on("ai-error", (errPayload) => {
      setAgentStatus("");
      toast.error(errPayload?.message || "Something went wrong");
      setMessages((prev) =>
        prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
      );
      dispatch(sendingFinished());
    });

    tempSocket.on("connect_error", () => {
      if (localStorage.getItem("wasLoggedIn")) {
        toast.error("Connection error. Reconnecting...");
      }
      dispatch(sendingFinished());
    });

    setSocket(tempSocket);

    return () => {
      if (tempSocket) tempSocket.disconnect();
    };
  }, [dispatch]);

  const sendMessage = async (overrideText) => {
    const rawText = typeof overrideText === "string" ? overrideText : input;
    const trimmed = rawText.trim();
    const currentAttachment = typeof overrideText === "string" ? null : attachment;

    if ((!trimmed && !currentAttachment) || isSending) return;

    if (!user) {
      setShowModal(true);
      return;
    }

    if (!socket || !socket.connected) {
      toast.error("Not connected to server. Please try again.");
      return;
    }

    dispatch(sendingStarted());

    let targetChatId = activeChatIdRef.current;

    if (!targetChatId) {
      try {
        const title = buildChatTitle(trimmed || currentAttachment?.name || "New Chat");
        const response = await api.post("/api/chat", { title });
        const createdChat = response.data.chat;
        targetChatId = createdChat._id;
        activeChatIdRef.current = targetChatId;

        dispatch(
          startNewChat({
            _id: createdChat._id,
            title: createdChat.title,
          })
        );
      } catch {
        toast.error("Failed to create chat");
        dispatch(sendingFinished());
        return;
      }
    }

    const displayContent =
      trimmed || (currentAttachment ? `Attached: ${currentAttachment.name}` : "");

    setMessages((prev) => [
      ...prev,
      {
        type: "user",
        content: displayContent,
        attachmentName: currentAttachment?.name || null,
        attachmentPreview: currentAttachment?.previewUrl || null,
      },
    ]);

    if (typeof overrideText !== "string") {
      dispatch(setInput(""));
      setAttachment(null);
    }

    socket.emit("ai-message", {
      chat: targetChatId,
      content: displayContent,
      mode,
      attachment: currentAttachment
        ? {
            name: currentAttachment.name,
            mimeType: currentAttachment.mimeType,
            data: currentAttachment.data,
          }
        : null,
    });
  };

  const handleRegenerate = () => {
    if (isSending || !socket || !socket.connected || !activeChatIdRef.current) return;

    const lastUserMessage = [...messages].reverse().find((m) => m.type === "user");
    if (!lastUserMessage) return;

    dispatch(sendingStarted());
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      return last && last.type === "ai" ? prev.slice(0, -1) : prev;
    });

    socket.emit("ai-message", {
      chat: activeChatIdRef.current,
      content: lastUserMessage.content,
      mode,
      regenerate: true,
    });
  };

  const handleEditMessage = (index, newText) => {
    if (isSending || !socket || !socket.connected || !activeChatIdRef.current) return;

    const targetMessage = messages[index];
    if (!targetMessage) return;

    dispatch(sendingStarted());
    setMessages((prev) => [
      ...prev.slice(0, index),
      {
        type: "user",
        content: newText,
      },
    ]);

    socket.emit("ai-message", {
      chat: activeChatIdRef.current,
      content: newText,
      mode,
      editMessageId: targetMessage.id || null,
    });
  };

  const handleStopGeneration = () => {
    if (socket && activeChatIdRef.current) {
      socket.emit("stop-generation", { chat: activeChatIdRef.current });
    }
    setAgentStatus("");
    setMessages((prev) =>
      prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
    );
    dispatch(sendingFinished());
  };

  const getMessages = async (chatId) => {
    if (!chatId) return;
    setIsLoadingMessages(true);
    try {
      const [response] = await Promise.all([
        api.get(`/api/chat/messages/${chatId}`, {
          withCredentials: true,
        }),
        new Promise((resolve) => setTimeout(resolve, 500)),
      ]);

      setMessages(
        response.data.messages.map((m) => ({
          id: m._id,
          type: m.role === "user" ? "user" : "ai",
          content: m.content,
          attachmentName: m.attachmentName || null,
        }))
      );
    } catch {
      toast.error("Failed to load messages");
      setMessages([]);
    } finally {
      setIsLoadingMessages(false);
    }
  };

  return (
    <div className="chat-layout minimal">
      <ChatMobileBar
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onNewChat={handleNewChat}
      />

      <ChatSidebar
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={(id) => {
          dispatch(selectChat(id));
          activeChatIdRef.current = id;
          getMessages(id);
          setSidebarOpen(false);
        }}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onRenameChat={handleRenameChat}
        isLoadingChats={isLoadingChats}
        open={sidebarOpen}
        user={user}
        handleLogout={handleLogout}
        onLogoClick={handleResetHome}
      />

      <ConfirmDeleteModal
        isOpen={!!deleteChatId}
        onClose={() => setDeleteChatId(null)}
        onConfirm={confirmDeleteChat}
      />

      <main className="chat-main" role="main">
        {!activeChatId && !isLoadingMessages && messages.length === 0 ? (
          <div className="chat-welcome">
            <div className="aurora-orb-wrap" aria-hidden="true">
              <div className="aurora-orb-glow" />
              <div className="aurora-orb" />
            </div>

            <h1
              onClick={handleResetHome}
              className="welcome-title"
              style={{ cursor: "pointer" }}
            >
              Aurora AI
            </h1>

            <div className="subtitle-pill">Intelligent Workspace • Memory Enabled</div>

            <p>
              Brainstorm ideas, analyze code or files, and explore answers in real time.
            </p>

            <div className="starter-grid">
              {STARTER_PROMPTS.map((item) => {
                const IconComponent = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    className="starter-card"
                    onClick={() => sendMessage(item.prompt)}
                  >
                    <span className="starter-icon" aria-hidden="true">
                      <IconComponent size={16} />
                    </span>
                    <span className="starter-text">
                      <span className="starter-title">{item.title}</span>
                      <span className="starter-desc">{item.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <ChatMessages
            messages={messages}
            isSending={isSending}
            isLoadingMessages={isLoadingMessages}
            agentStatus={agentStatus}
            onRegenerate={handleRegenerate}
            onEditMessage={handleEditMessage}
          />
        )}

        <LoginRequiredModal
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          onLogin={() => navigate("/login")}
        />

        <ChatComposer
          input={input}
          setInput={(v) => dispatch(setInput(v))}
          onSend={() => sendMessage()}
          onStop={handleStopGeneration}
          isSending={isSending}
          inputRef={composerInputRef}
          mode={mode}
          setMode={setMode}
          attachment={attachment}
          setAttachment={setAttachment}
        />
      </main>

      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
};

export default Home;
