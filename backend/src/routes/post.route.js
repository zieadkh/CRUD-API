import { Router } from "express";
import {
  createPost,
  deletePost,
  getPosts,
  getFeed,
  getPostById,
  updatePost,
  likePost,
  unlikePost,
  getComments,
  addComment,
  deleteComment,
} from "../controllers/post.controller.js";
import { verifyAccessToken } from "../middleware/auth.middleware.js";

const router = Router();

router.use(verifyAccessToken);

router.route("/").post(createPost).get(getPosts);
router.route("/feed").get(getFeed);

router.route("/:id/likes").post(likePost).delete(unlikePost);
router.route("/:id/comments").get(getComments).post(addComment);
router.route("/:id/comments/:commentId").delete(deleteComment);

router.route("/:id").get(getPostById).patch(updatePost).delete(deletePost);

export default router;

