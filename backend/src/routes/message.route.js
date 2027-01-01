import { Router } from "express";
import {
  sendMessage,
  getMessages,
  getConversations,
  markRead,
  deleteMessage,
} from "../controllers/message.controller.js";
import { verifyAccessToken } from "../middleware/auth.middleware.js";

const router = Router();

router.use(verifyAccessToken);

router.route("/conversations").get(getConversations);
router.route("/:userId").get(getMessages).post(sendMessage);
router.route("/:userId/read").patch(markRead);
router.route("/:id").delete(deleteMessage);

export default router;
