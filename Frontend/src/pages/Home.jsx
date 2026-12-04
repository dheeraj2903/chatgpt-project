import { useEffect, useRef, useState } from "react";
import { FileText, Globe, Image, StickyNote } from "lucide-react";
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
  updateChatTitle,
} from "../store/chatSlice.js";

const getFirstName = (user) => {
  if (!user) return "";
  let raw = "";
  if (typeof user?.fullName?.firstName === "string" && user.fullName.firstName.trim()) {
    raw = user.fullName.firstName.trim();
  } else if (typeof user?.name === "string" && user.name.trim()) {
    raw = user.name.trim().split(/\s+/)[0];
  } else if (typeof user?.fullName === "string" && user.fullName.trim()) {
    raw = user.fullName.trim().split(/\s+/)[0];
  }
  if (!raw) return "";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

const buildChatTitle = (text) => {
  const words = text.trim().split(/\s+/).slice(0, 6);
  return words.join(" ") || "New Chat";
};

const Home = ({ onUserChange }) => {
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
  const composerFileInputRef = useRef(null);
  // Mirror activeChatId in a ref so Socket.IO callbacks always see the latest selected chat
  const activeChatIdRef = useRef(activeChatId);
  const navigate = useNavigate();

  const prefillPrompt = (text) => {
    dispatch(setInput(text));
    requestAnimationFrame(() => {
      const el = composerInputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  };

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  // Logout ya session expire hone pe purane messages aur chat selection clear kar rahe hain
  useEffect(() => {
    if (!user) {
      dispatch(selectChat(null));
      activeChatIdRef.current = null;
      setMessages([]);
      setAgentStatus("");
    }
  }, [user, dispatch]);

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
      onUserChange?.(null);
      setShowModal(false);
      setDeleteChatId(null);
      setSidebarOpen(false);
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
      // Short delay taaki fast response pe loading skeleton flicker na kare
      const minDelay = new Promise((resolve) => setTimeout(resolve, 500));
      Promise.all([
        api
          .get("/api/auth/me")
          .then((res) => {
            setUser(res.data.user);
            onUserChange?.(res.data.user);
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
          activeChatIdRef.current = null;
          setMessages([]);
          localStorage.removeItem("wasLoggedIn");
        })
        .finally(() => {
          setIsLoadingChats(false);
        });
    }

    const tempSocket = io(import.meta.env.VITE_API_URL || "/", {
      withCredentials: true,
    });

    // Optimistic user message save hote hi backend se aaya MongoDB ID attach kar rahe hain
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

    tempSocket.on("chat_title_updated", ({ chatId, title }) => {
      if (chatId && title) {
        dispatch(updateChatTitle({ chatId, title }));
      }
    });

    let streamQueue = "";
    let streamChatId = null;
    let rafId = null;
    let pendingDone = null;

    const stopStreamLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const appendChunkToMessages = (text) => {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.type === "ai" && last.isStreaming) {
          return [
            ...prev.slice(0, -1),
            { ...last, content: last.content + text },
          ];
        }
        return [
          ...prev,
          {
            type: "ai",
            content: text,
            isStreaming: true,
          },
        ];
      });
    };

    const finalizeStreamingMessage = (messageId) => {
      setAgentStatus("");
      setMessages((prev) =>
        prev.map((m) =>
          m.isStreaming ? { ...m, isStreaming: false, id: messageId || m.id } : m
        )
      );
      dispatch(sendingFinished());
    };

    const stepStream = () => {
      rafId = null;
      if (streamChatId && activeChatIdRef.current && streamChatId !== activeChatIdRef.current) {
        streamQueue = "";
        pendingDone = null;
        streamChatId = null;
        return;
      }

      if (!streamQueue) {
        if (pendingDone) {
          const { messageId } = pendingDone;
          pendingDone = null;
          streamChatId = null;
          finalizeStreamingMessage(messageId);
        }
        return;
      }

      // Groq chunks ko smooth typing speed me render karne ke liye (buffer bada ho toh speed badha dete hain)
      const charsPerTick =
        streamQueue.length > 240
          ? Math.min(28, Math.ceil(streamQueue.length / 12))
          : streamQueue.length > 80
            ? 8
            : 4;
      const slice = streamQueue.slice(0, charsPerTick);
      streamQueue = streamQueue.slice(charsPerTick);
      appendChunkToMessages(slice);

      if (streamQueue || pendingDone) {
        rafId = requestAnimationFrame(stepStream);
      }
    };

    tempSocket.on("ai-chunk", ({ chat, chunk }) => {
      // User ne beech me chat switch kar li ho toh purane stream ke chunks ignore kar rahe hain
      if (chat && activeChatIdRef.current && chat !== activeChatIdRef.current) {
        return;
      }
      if (!chunk) return;
      if (chat && streamChatId !== chat) {
        streamQueue = "";
        pendingDone = null;
        streamChatId = chat;
      }
      setAgentStatus("");
      streamQueue += chunk;
      if (rafId === null) {
        rafId = requestAnimationFrame(stepStream);
      }
    });

    tempSocket.on("ai-done", ({ chat, messageId }) => {
      if (chat && activeChatIdRef.current && chat !== activeChatIdRef.current) {
        return;
      }
      if (streamQueue.length > 0) {
        pendingDone = { messageId };
        if (rafId === null) {
          rafId = requestAnimationFrame(stepStream);
        }
        return;
      }
      streamChatId = null;
      finalizeStreamingMessage(messageId);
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
      stopStreamLoop();
      streamQueue = "";
      pendingDone = null;
      streamChatId = null;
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
      stopStreamLoop();
      streamQueue = "";
      pendingDone = null;
      streamChatId = null;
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

    // Lazily create the chat thread on the first message when starting from the welcome screen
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

    // Truncate local thread at the edited message; backend deletes subsequent turns too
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

            <p className="welcome-greeting">
              {getFirstName(user)
                ? `What can I help with, ${getFirstName(user)}?`
                : "What can I help with today?"}
            </p>

            <div className="starter-chips" role="group" aria-label="Quick starter prompts">
              <button
                type="button"
                className="starter-chip"
                onClick={() => prefillPrompt("Generate an image of ")}
              >
                <Image size={14} aria-hidden="true" />
                <span>Generate image</span>
              </button>
              <button
                type="button"
                className="starter-chip"
                onClick={() => prefillPrompt("Save a note: ")}
              >
                <StickyNote size={14} aria-hidden="true" />
                <span>Save a note</span>
              </button>
              <button
                type="button"
                className="starter-chip"
                onClick={() => prefillPrompt("Search the web for ")}
              >
                <Globe size={14} aria-hidden="true" />
                <span>Live web search</span>
              </button>
              <button
                type="button"
                className="starter-chip"
                onClick={() => composerFileInputRef.current?.click()}
              >
                <FileText size={14} aria-hidden="true" />
                <span>Analyze PDF</span>
              </button>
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
          fileInputRef={composerFileInputRef}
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
