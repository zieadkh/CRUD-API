import { Message } from "../models/message.model.js";
import { User } from "../models/user.model.js";
import { isValidObjectId, parseLimit, parseBefore } from "../utils/query.js";

const POPULATE_FIELDS = "username displayName avatarUrl";

const sendMessage = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ message: "Invalid user id" });
    }
    if (userId === req.user._id.toString()) {
      return res.status(400).json({ message: "You cannot message yourself" });
    }

    const content = typeof req.body.content === "string" ? req.body.content.trim() : "";
    if (!content) {
      return res.status(400).json({ message: "Message content is required" });
    }
    if (content.length > 1000) {
      return res.status(400).json({ message: "Message must be 1000 characters or fewer" });
    }

    const recipient = await User.findById(userId).select("_id");
    if (!recipient) {
      return res.status(404).json({ message: "Recipient not found" });
    }

    const created = await Message.create({
      sender: req.user._id,
      recipient: recipient._id,
      content,
    });
    const populated = await Message.findById(created._id)
      .populate("sender", POPULATE_FIELDS)
      .populate("recipient", POPULATE_FIELDS);

    res.status(201).json({ message: "Message sent", message: populated });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getMessages = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ message: "Invalid user id" });
    }

    const limit = parseLimit(req.query.limit);
    const before = parseBefore(req.query.before);
    const me = req.user._id;

    const query = {
      $or: [
        { sender: me, recipient: userId },
        { sender: userId, recipient: me },
      ],
    };
    if (before) query.createdAt = { $lt: before };

    // Fetch newest-first for cursor pagination, then return chronological order.
    const messages = await Message.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .populate("sender", POPULATE_FIELDS)
      .populate("recipient", POPULATE_FIELDS);

    res.status(200).json(messages.reverse());
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const getConversations = async (req, res) => {
  try {
    const me = req.user._id;
    const conversations = await Message.aggregate([
      { $match: { $or: [{ sender: me }, { recipient: me }] } },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $group: {
          _id: { $cond: [{ $eq: ["$sender", me] }, "$recipient", "$sender"] },
          lastMessage: {
            $first: {
              content: "$content",
              createdAt: "$createdAt",
              sender: "$sender",
              readAt: "$readAt",
            },
          },
          unreadCount: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ["$recipient", me] }, { $eq: ["$readAt", null] }] },
                1,
                0,
              ],
            },
          },
        },
      },
      { $sort: { "lastMessage.createdAt": -1 } },
      {
        $lookup: {
          from: "users",
          localField: "_id",
          foreignField: "_id",
          as: "peer",
        },
      },
      { $unwind: { path: "$peer", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          peer: {
            _id: "$peer._id",
            username: "$peer.username",
            displayName: "$peer.displayName",
            avatarUrl: "$peer.avatarUrl",
          },
          lastMessage: 1,
          unreadCount: 1,
        },
      },
    ]);

    res.status(200).json(conversations.filter((c) => c.peer && c.peer._id));
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const markRead = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ message: "Invalid user id" });
    }

    const result = await Message.updateMany(
      { sender: userId, recipient: req.user._id, readAt: null },
      { $set: { readAt: new Date() } }
    );

    res.status(200).json({
      message: "Messages marked as read",
      updatedCount: result.modifiedCount,
    });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

const deleteMessage = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid message id" });
    }

    const message = await Message.findById(id);
    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    const isSender = message.sender.toString() === req.user._id.toString();
    const isAdmin = req.user.role === "admin";
    if (!isSender && !isAdmin) {
      return res.status(403).json({ message: "You can only delete your own messages" });
    }

    await Message.deleteOne({ _id: message._id });
    res.status(200).json({ message: "Message deleted" });
  } catch (error) {
    res.status(500).json({ message: "Internal Server Error", error: error.message });
  }
};

export {
  sendMessage,
  getMessages,
  getConversations,
  markRead,
  deleteMessage,
};
