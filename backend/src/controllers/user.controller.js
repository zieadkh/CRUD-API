import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import { Follow } from "../models/follow.model.js";
import { Post } from "../models/post.model.js";

const generateAccessToken = (user) =>
  jwt.sign(
    { id: user._id, email: user.email, username: user.username },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m" }
  );

const generateRefreshToken = (user) =>
  jwt.sign({ id: user._id }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  });

const toPublicUser = (user) => ({
  id: user._id,
  username: user.username,
  displayName: user.displayName || user.username,
  bio: user.bio || "",
  avatarUrl: user.avatarUrl || "",
  followersCount: user.followersCount || 0,
  followingCount: user.followingCount || 0,
});

const registerUser = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ message: "All fields are required!" });
    }
    const normalizedEmail = email.toLowerCase();
    const normalizedUsername = username.toLowerCase().trim();
    const existing = await User.findOne({
      $or: [{ email: normalizedEmail }, { username: normalizedUsername }],
    });
    if (existing) {
      return res.status(400).json({ message: "User already exists!" });
    }

    const user = await User.create({
      username: normalizedUsername,
      email: normalizedEmail,
      password,
      displayName: username.trim(),
    });

    res.status(201).json({
      message: "User registered",
      user: toPublicUser(user),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ message: "User already exists!" });
    }
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: "email and password are required" });
    }
    const user = await User.findOne({
      email: email.toLowerCase(),
    });

    if (!user) return res.status(400).json({ message: "User not found" });

    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(400).json({ message: "invalid credentials" });

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    res.status(200).json({
      message: "User loggedin",
      user: toPublicUser(user),
      accessToken,
      refreshToken,
    });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const logoutuser = async (req, res) => {
  try {
    // Stateless JWT logout: nothing is stored server-side, so the client
    // just discards both tokens. Sending a refresh token here is optional.
    res.status(200).json({ message: "Logout successful" });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const refreshAccessToken = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ message: "refreshToken is required" });
    }
    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch {
      return res.status(401).json({ message: "Invalid or expired refresh token" });
    }
    const user = await User.findById(payload.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    res.status(200).json({
      accessToken: generateAccessToken(user),
      refreshToken: generateRefreshToken(user),
    });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const getMe = async (req, res) => {
  res.status(200).json(toPublicUser(req.user));
};

const updateMe = async (req, res) => {
  try {
    const { displayName, bio, avatarUrl } = req.body;
    const updates = {};
    if (displayName !== undefined) updates.displayName = String(displayName).trim();
    if (bio !== undefined) updates.bio = String(bio).trim();
    if (avatarUrl !== undefined) updates.avatarUrl = String(avatarUrl).trim();

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No updatable fields provided" });
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    }).select("-password");
    res.status(200).json({ message: "Profile updated", user: toPublicUser(user) });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getProfile = async (req, res) => {
  try {
    const username = req.params.username.toLowerCase();
    const user = await User.findOne({ username }).select("-password");
    if (!user) return res.status(404).json({ message: "User not found" });

    const isFollowing = await Follow.exists({
      follower: req.user._id,
      following: user._id,
    });

    res.status(200).json({
      ...toPublicUser(user),
      isFollowing: Boolean(isFollowing),
      isSelf: user._id.toString() === req.user._id.toString(),
    });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getUserPosts = async (req, res) => {
  try {
    const username = req.params.username.toLowerCase();
    const user = await User.findOne({ username }).select("_id");
    if (!user) return res.status(404).json({ message: "User not found" });

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const query = { author: user._id };
    if (req.query.before) {
      const before = new Date(req.query.before);
      if (!Number.isNaN(before.getTime())) query.createdAt = { $lt: before };
    }

    const posts = await Post.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate("author", "username displayName avatarUrl");
    res.status(200).json(posts);
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const followUser = async (req, res) => {
  try {
    const username = req.params.username.toLowerCase();
    const target = await User.findOne({ username }).select("_id username");
    if (!target) return res.status(404).json({ message: "User not found" });
    if (target._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: "You cannot follow yourself" });
    }

    const result = await Follow.updateOne(
      { follower: req.user._id, following: target._id },
      { $setOnInsert: { follower: req.user._id, following: target._id } },
      { upsert: true }
    );

    if (result.upsertedCount === 1) {
      await Promise.all([
        User.updateOne({ _id: req.user._id }, { $inc: { followingCount: 1 } }),
        User.updateOne({ _id: target._id }, { $inc: { followersCount: 1 } }),
      ]);
    }

    res.status(200).json({ message: "Following user", following: true });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(200).json({ message: "Following user", following: true });
    }
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const unfollowUser = async (req, res) => {
  try {
    const username = req.params.username.toLowerCase();
    const target = await User.findOne({ username }).select("_id username");
    if (!target) return res.status(404).json({ message: "User not found" });

    const result = await Follow.deleteOne({ follower: req.user._id, following: target._id });
    if (result.deletedCount === 1) {
      await Promise.all([
        User.updateOne({ _id: req.user._id, followingCount: { $gt: 0 } }, { $inc: { followingCount: -1 } }),
        User.updateOne({ _id: target._id, followersCount: { $gt: 0 } }, { $inc: { followersCount: -1 } }),
      ]);
      // Guard against negative counts if data was inconsistent
      await Promise.all([
        User.updateOne({ _id: req.user._id, followingCount: { $lt: 0 } }, { $set: { followingCount: 0 } }),
        User.updateOne({ _id: target._id, followersCount: { $lt: 0 } }, { $set: { followersCount: 0 } }),
      ]);
    }

    res.status(200).json({ message: "Unfollowed user", following: false });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getFollowers = async (req, res) => {
  try {
    const username = req.params.username.toLowerCase();
    const user = await User.findOne({ username }).select("_id");
    if (!user) return res.status(404).json({ message: "User not found" });

    const follows = await Follow.find({ following: user._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("follower", "username displayName avatarUrl bio");
    res.status(200).json(follows.map((f) => f.follower).filter(Boolean));
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getFollowing = async (req, res) => {
  try {
    const username = req.params.username.toLowerCase();
    const user = await User.findOne({ username }).select("_id");
    if (!user) return res.status(404).json({ message: "User not found" });

    const follows = await Follow.find({ follower: user._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate("following", "username displayName avatarUrl bio");
    res.status(200).json(follows.map((f) => f.following).filter(Boolean));
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

export {
  registerUser,
  loginUser,
  logoutuser,
  refreshAccessToken,
  getMe,
  updateMe,
  getProfile,
  getUserPosts,
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
};

