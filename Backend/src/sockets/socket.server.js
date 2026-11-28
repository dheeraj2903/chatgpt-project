import { Server } from "socket.io";
import { socketAuthMiddleware } from "./socket.auth.js";
import { registerChatHandlers } from "./chat.handler.js";

/**
 * Initializes the Socket.IO server, attaches JWT authentication middleware,
 * and registers per-connection chat and disconnect handlers.
 */
const initSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 10 * 1024 * 1024, // 10 MB so PDF/image base64 attachments up to 5 MB are not dropped
    cors: {
      origin: [
        "http://localhost:5173",
        "https://chatgpt-project-duvl.onrender.com",
      ],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: true,
    },
  });

  io.use(socketAuthMiddleware);

  io.on("connection", (socket) => {
    console.log("Connected:", socket.id, socket.user.email);

    registerChatHandlers(io, socket);

    socket.on("disconnect", (reason) => {
      console.log("Disconnected:", socket.id, reason);
    });
  });
};

export default initSocketServer;
