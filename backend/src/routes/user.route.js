import { Router } from "express";
import {
  loginUser,
  logoutuser,
  registerUser,
  refreshAccessToken,
  getMe,
  updateMe,
  getProfile,
  getUserPosts,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
} from "../controllers/user.controller.js";
import { verifyAccessToken } from "../middleware/auth.middleware.js";

const router = Router();

router.route("/register").post(registerUser);
router.route("/login").post(loginUser);
router.route("/logout").post(logoutuser);
router.route("/refresh").post(refreshAccessToken);

router.route("/me").get(verifyAccessToken, getMe).patch(verifyAccessToken, updateMe);

router.route("/:username/follow").post(verifyAccessToken, followUser).delete(verifyAccessToken, unfollowUser);
router.route("/:username/followers").get(verifyAccessToken, getFollowers);
router.route("/:username/following").get(verifyAccessToken, getFollowing);
router.route("/:username/posts").get(verifyAccessToken, getUserPosts);
router.route("/:username").get(verifyAccessToken, getProfile);

export default router;
