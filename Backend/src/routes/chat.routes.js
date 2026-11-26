import express from "express";
import { authUser } from "../middlewares/auth.middleware.js"
import { createChat, deleteChat, getChats, getMessages, renameChat } from "../controllers/chat.controller.js";

const router = express.Router();

/* POST /api/chat/ */
router.post('/', authUser, createChat)


/* GET /api/chat/ */
router.get('/', authUser, getChats)


/* GET /api/chat/messages/:id */
router.get('/messages/:id', authUser, getMessages)


/* PATCH /api/chat/:id */
// [STUDY NOTE]: Auth-gated rename route — runs `authUser` to attach `req.user` before `renameChat` verifies ownership.
router.patch('/:id', authUser, renameChat);


/* delete chat */
router.delete('/:id', authUser, deleteChat);


export default router;