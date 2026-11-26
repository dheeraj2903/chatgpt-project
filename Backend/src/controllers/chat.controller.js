import chatModel from "../models/chat.model.js";
import messageModel from '../models/message.model.js'

const createChat = async (req, res) => {
  const { title } = req.body;

  const user = req.user;

  const chat = await chatModel.create({
    user: user._id,
    title,
  });

  res.status(201).json({
    message: "Chat created successfully",
    chat: {
      _id: chat._id,
      title: chat.title,
      lastActivity: chat.lastActivity,
      user: chat.user
    },
  });
};

const getChats = async (req, res) => {
  const user = req.user;

  const chats = await chatModel.find({ user: user._id});

  res.status(200).json({
    message: "Chats retrieved successfully",
    chats: chats.map(chat => ({
      _id: chat._id,
      title: chat.title,
      lastActivity: chat.lastActivity,
      user: chat.user
    }))
  })
}

// [STUDY NOTE]: Chat ownership IDOR verification — scopes the chat lookup to both `chatId` and `req.user._id`
// before fetching messages, preventing Insecure Direct Object Reference (IDOR) access to other users' chats.
const getMessages = async (req, res) => {
    const chatId = req.params.id;
    const chat = await chatModel.findOne({ _id: chatId, user: req.user._id });

    if (!chat) {
      return res.status(404).json({ message: "Chat not found" });
    }

    const messages = await messageModel.find({ chat: chatId }).sort({ createdAt: 1 });

    res.status(200).json({
      message: 'Messages retrieved successfully',
      messages: messages
    });
}

// [STUDY NOTE]: Atomic chat rename with IDOR check — `findOneAndUpdate` filters by `{ _id: chatId, user: userId }`
// so only the authenticated owner can rename a chat via `PATCH /api/chat/:id`.
const renameChat = async (req, res) => {
  const chatId = req.params.id;
  const userId = req.user._id;
  const title = req.body?.title?.trim();

  if (!title) {
    return res.status(400).json({ message: "Title is required" });
  }

  const chat = await chatModel.findOneAndUpdate(
    { _id: chatId, user: userId },
    { title },
    { new: true }
  );

  if (!chat) {
    return res.status(404).json({ message: "Chat not found" });
  }

  res.status(200).json({
    message: "Chat renamed successfully",
    chat: {
      _id: chat._id,
      title: chat.title,
      lastActivity: chat.lastActivity,
      user: chat.user
    }
  });
};

const deleteChat = async (req, res) => {

  const chatId = req.params.id;
  const userId = req.user._id;

  const chat = await chatModel.findOneAndDelete({
    _id: chatId,
    user: userId
  });

  if(!chat) {
    return res.status(404).json({ message: "Chat not found" })
  }

  await messageModel.deleteMany({ chat: chatId})

  res.status(200).json({
    message: "Chat deleted successfully"
  })
}
 
export { createChat, getChats, getMessages, renameChat, deleteChat }