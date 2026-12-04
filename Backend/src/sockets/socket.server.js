import { Server } from "socket.io";
import * as cookie from "cookie";
import jwt from "jsonwebtoken";
import userModel from "../models/user.model.js";
import registerChatHandlers from "./chat.handler.js";

const initSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 10 * 1024 * 1024, // 10 MB limit taaki 5 MB tak ke PDF/image base64 payloads drop na hon
    cors: {
      origin: [
        "http://localhost:5173",
        "https://chatgpt-project-duvl.onrender.com",
      ],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: true,
    },
  });

  // WebSocket handshake pe bhi wahi HttpOnly JWT cookie verify kar rahe hain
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
    // User ke naam ka room join kar rahe hain taaki title updates sabhi open tabs tak pahunchein
    socket.join(socket.user._id.toString());
    registerChatHandlers(socket, io);
  });
};

export default initSocketServer;
