import express from "express";
import { authUser } from "../middlewares/auth.middleware.js"
import { createChat, deleteChat, getChats, getMessages, renameChat } from "../controllers/chat.controller.js";

const router = express.Router();

// Sabhi chat endpoints authUser middleware se protected hain
router.post('/', authUser, createChat)
router.get('/', authUser, getChats)
router.get('/messages/:id', authUser, getMessages)
router.patch('/:id', authUser, renameChat);
router.delete('/:id', authUser, deleteChat);


export default router;