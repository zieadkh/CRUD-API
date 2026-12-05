import mongoose, { Schema } from "mongoose";

const postSchema = new Schema(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    content: {
      type: String,
      trim: true,
      maxLength: 500,
      default: "",
    },
    image: {
      type: String,
      trim: true,
      default: "",
    },
    likeCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    commentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

postSchema.index({ author: 1, createdAt: -1 });

postSchema.pre("validate", function (next) {
  if (!this.content && !this.image) {
    this.invalidate("content", "Post must have content or an image URL");
  }
  next();
});

export const Post = mongoose.model("Post", postSchema);
