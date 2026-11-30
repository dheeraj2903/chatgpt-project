import { Server } from "socket.io";
import * as cookie from "cookie";
import jwt from "jsonwebtoken";
import userModel from "../models/user.model.js";
import registerChatHandlers from "./chat.handler.js";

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

  // Authenticate WebSocket handshake using the same HttpOnly JWT cookie as REST routes
  io.use(async (socket, next) => {
    const cookies = cookie.parse(socket.handshake.headers?.cookie || "");

    if (!cookies.token) {
      return next(new Error("Authentication error: No token provided"));
    }

    try {
      const decoded = jwt.verify(cookies.token, process.env.JWT_SECRET);
      const user = await userModel.findById(decoded.id || decoded._id);

      if (!user) return next(new Error("Authentication error: User not found"));

      socket.user = user;
      next();
    } catch (err) {
      next(new Error("Authentication error: Token Invalid"));
    }
  });

  io.on("connection", (socket) => {
    console.log("Connected:", socket.id, socket.user.email);
    // Join user-scoped room so background updates (e.g. AI chat titles) reach the user's tabs
    socket.join(socket.user._id.toString());
    registerChatHandlers(socket, io);
  });
};

export default initSocketServer;
