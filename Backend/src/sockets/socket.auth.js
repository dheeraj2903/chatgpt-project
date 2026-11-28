import * as cookie from "cookie";
import jwt from "jsonwebtoken";
import userModel from "../models/user.model.js";

/**
 * Socket.IO authentication middleware.
 * Extracts the JWT from the handshake cookie (or `auth.token`), verifies it,
 * loads the user from MongoDB, and attaches `socket.user`.
 */
export const socketAuthMiddleware = async (socket, next) => {
  const cookies = cookie.parse(socket.handshake.headers?.cookie || "");
  const token = cookies.token || socket.handshake.auth?.token;

  if (!token) {
    return next(new Error("Authentication error: No token provided"));
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await userModel.findById(decoded.id || decoded._id);

    if (!user) {
      return next(new Error("Authentication error: User not found"));
    }

    socket.user = user;
    next();
  } catch (err) {
    next(new Error("Authentication error: Token Invalid"));
  }
};
