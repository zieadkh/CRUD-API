import { Post } from "../models/post.model.js";
import { Follow } from "../models/follow.model.js";
import { Like } from "../models/like.model.js";
import { Comment } from "../models/comment.model.js";
import { User } from "../models/user.model.js";

const isValidObjectId = (id) => /^[0-9a-fA-F]{24}$/.test(id);

const parseLimit = (value, fallback = 20) => {
  const n = parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, 1), 50);
};

const parseBefore = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const populatePost = (query) =>
  query.populate("author", "username displayName avatarUrl");

const attachViewerFlags = async (posts, viewerId) => {
  const list = Array.isArray(posts) ? posts : [posts];
  if (list.length === 0) return posts;
  const ids = list.map((p) => p._id);
  const likes = await Like.find({ user: viewerId, post: { $in: ids } }).select("post");
  const likedSet = new Set(likes.map((l) => l.post.toString()));
  const mapOne = (p) => {
    const obj = p.toObject ? p.toObject() : p;
    obj.likedByMe = likedSet.has(obj._id.toString());
    obj.isOwner = obj.author && obj.author._id
      ? obj.author._id.toString() === viewerId.toString()
      : obj.author?.toString() === viewerId.toString();
    return obj;
  };
  return Array.isArray(posts) ? list.map(mapOne) : mapOne(list[0]);
};

const createPost = async (req, res) => {
  try {
    const content = typeof req.body.content === "string" ? req.body.content.trim() : "";
    const image = typeof req.body.image === "string" ? req.body.image.trim() : "";

    if (!content && !image) {
      return res.status(400).json({ message: "Post must have content or an image URL" });
    }
    if (content.length > 500) {
      return res.status(400).json({ message: "Content must be 500 characters or fewer" });
    }

    const post = await Post.create({ author: req.user._id, content, image });
    const populated = await Post.findById(post._id).populate("author", "username displayName avatarUrl");
    const [withFlags] = await attachViewerFlags([populated], req.user._id);
    res.status(201).json({ message: "Post created successfully", post: withFlags });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getPosts = async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit);
    const before = parseBefore(req.query.before);
    const query = {};
    if (before) query.createdAt = { $lt: before };

    const posts = await populatePost(
      Post.find(query).sort({ createdAt: -1 }).limit(limit)
    );
    const result = await attachViewerFlags(posts, req.user._id);
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getFeed = async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit);
    const before = parseBefore(req.query.before);

    const follows = await Follow.find({ follower: req.user._id }).select("following");
    const authorIds = follows.map((f) => f.following);
    authorIds.push(req.user._id);

    const query = { author: { $in: authorIds } };
    if (before) query.createdAt = { $lt: before };

    const posts = await populatePost(
      Post.find(query).sort({ createdAt: -1 }).limit(limit)
    );
    const result = await attachViewerFlags(posts, req.user._id);
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getPostById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid post id" });

    const post = await Post.findById(id).populate("author", "username displayName avatarUrl");
    if (!post) return res.status(404).json({ message: "Post not found" });

    const [withFlags] = await attachViewerFlags([post], req.user._id);
    res.status(200).json(withFlags);
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const updatePost = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid post id" });

    const post = await Post.findById(id);
    if (!post) return res.status(404).json({ message: "Post not found" });
    if (post.author.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "You can only update your own posts" });
    }

    const updates = {};
    if (req.body.content !== undefined) updates.content = String(req.body.content).trim();
    if (req.body.image !== undefined) updates.image = String(req.body.image).trim();
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No updatable fields provided" });
    }
    const nextContent = updates.content !== undefined ? updates.content : post.content;
    const nextImage = updates.image !== undefined ? updates.image : post.image;
    if (!nextContent && !nextImage) {
      return res.status(400).json({ message: "Post must have content or an image URL" });
    }
    if (nextContent.length > 500) {
      return res.status(400).json({ message: "Content must be 500 characters or fewer" });
    }

    Object.assign(post, updates);
    await post.save();
    const populated = await Post.findById(post._id).populate("author", "username displayName avatarUrl");
    const [withFlags] = await attachViewerFlags([populated], req.user._id);
    res.status(200).json({ message: "Post updated successfully", post: withFlags });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const deletePost = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid post id" });

    const post = await Post.findById(id);
    if (!post) return res.status(404).json({ message: "Post not found" });

    const isOwner = post.author.toString() === req.user._id.toString();
    const isAdmin = req.user.role === "admin";
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: "You can only delete your own posts" });
    }

    await Promise.all([
      Like.deleteMany({ post: post._id }),
      Comment.deleteMany({ post: post._id }),
      Post.deleteOne({ _id: post._id }),
    ]);

    res.status(200).json({ message: "Post deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const likePost = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid post id" });

    const post = await Post.findById(id).select("_id");
    if (!post) return res.status(404).json({ message: "Post not found" });

    const result = await Like.updateOne(
      { user: req.user._id, post: post._id },
      { $setOnInsert: { user: req.user._id, post: post._id } },
      { upsert: true }
    );

    if (result.upsertedCount === 1) {
      await Post.updateOne({ _id: post._id }, { $inc: { likeCount: 1 } });
    }
    const fresh = await Post.findById(post._id).select("likeCount");
    res.status(200).json({ message: "Post liked", liked: true, likeCount: fresh.likeCount });
  } catch (error) {
    if (error?.code === 11000) {
      const fresh = await Post.findById(req.params.id).select("likeCount");
      return res.status(200).json({ message: "Post liked", liked: true, likeCount: fresh?.likeCount ?? 0 });
    }
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const unlikePost = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid post id" });

    const post = await Post.findById(id).select("_id");
    if (!post) return res.status(404).json({ message: "Post not found" });

    const result = await Like.deleteOne({ user: req.user._id, post: post._id });
    if (result.deletedCount === 1) {
      await Post.updateOne({ _id: post._id, likeCount: { $gt: 0 } }, { $inc: { likeCount: -1 } });
      await Post.updateOne({ _id: post._id, likeCount: { $lt: 0 } }, { $set: { likeCount: 0 } });
    }
    const fresh = await Post.findById(post._id).select("likeCount");
    res.status(200).json({ message: "Post unliked", liked: false, likeCount: fresh.likeCount });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getComments = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid post id" });

    const post = await Post.findById(id).select("_id");
    if (!post) return res.status(404).json({ message: "Post not found" });

    const comments = await Comment.find({ post: post._id })
      .sort({ createdAt: 1 })
      .limit(100)
      .populate("author", "username displayName avatarUrl");

    const result = comments.map((c) => {
      const obj = c.toObject();
      obj.isOwner = obj.author && obj.author._id
        ? obj.author._id.toString() === req.user._id.toString()
        : false;
      return obj;
    });
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const addComment = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return res.status(400).json({ message: "Invalid post id" });

    const content = typeof req.body.content === "string" ? req.body.content.trim() : "";
    if (!content) return res.status(400).json({ message: "Comment content is required" });
    if (content.length > 500) {
      return res.status(400).json({ message: "Comment must be 500 characters or fewer" });
    }

    const post = await Post.findById(id).select("_id");
    if (!post) return res.status(404).json({ message: "Post not found" });

    const comment = await Comment.create({
      post: post._id,
      author: req.user._id,
      content,
    });
    await Post.updateOne({ _id: post._id }, { $inc: { commentCount: 1 } });

    const populated = await Comment.findById(comment._id).populate(
      "author",
      "username displayName avatarUrl"
    );
    const obj = populated.toObject();
    obj.isOwner = true;
    res.status(201).json({ message: "Comment added", comment: obj });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const deleteComment = async (req, res) => {
  try {
    const { id, commentId } = req.params;
    if (!isValidObjectId(id) || !isValidObjectId(commentId)) {
      return res.status(400).json({ message: "Invalid id" });
    }

    const comment = await Comment.findOne({ _id: commentId, post: id });
    if (!comment) return res.status(404).json({ message: "Comment not found" });

    const isOwner = comment.author.toString() === req.user._id.toString();
    const isAdmin = req.user.role === "admin";
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: "You can only delete your own comments" });
    }

    await Comment.deleteOne({ _id: comment._id });
    await Post.updateOne({ _id: id, commentCount: { $gt: 0 } }, { $inc: { commentCount: -1 } });
    await Post.updateOne({ _id: id, commentCount: { $lt: 0 } }, { $set: { commentCount: 0 } });

    res.status(200).json({ message: "Comment deleted" });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

export {
  createPost,
  getPosts,
  getFeed,
  getPostById,
  updatePost,
  deletePost,
  likePost,
  unlikePost,
  getComments,
  addComment,
  deleteComment,
};

