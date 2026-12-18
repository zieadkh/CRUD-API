const postId = window.POST_ID;
const postContainer = document.getElementById("post-container");
const postMessage = document.getElementById("post-message");
const commentsList = document.getElementById("comments-list");
const commentForm = document.getElementById("comment-form");
const commentContent = document.getElementById("comment-content");
const commentMessage = document.getElementById("comment-message");

let post = null;

function renderPost(p) {
  const author = p.author || {};
  const name = escapeHtml(author.displayName || author.username || "Unknown");
  const handle = escapeHtml(author.username || "unknown");
  const avatarLetter = escapeHtml((author.username || "?")[0].toUpperCase());
  const avatar = author.avatarUrl
    ? `<img class="avatar" src="${escapeHtml(author.avatarUrl)}" alt="${handle}">`
    : `<div class="avatar">${avatarLetter}</div>`;
  const imageBlock = p.image
    ? `<img class="post-image" src="${escapeHtml(p.image)}" alt="Post image" loading="lazy">`
    : "";
  const likeLabel = p.likedByMe ? "Unlike" : "Like";
  const ownerActions = p.isOwner
    ? `<button class="small danger" id="delete-post-btn">Delete post</button>`
    : "";

  postContainer.innerHTML = `
    <article class="post-card">
      <div class="post-header">
        ${avatar}
        <div>
          <a class="post-author" href="/profile/${handle}">${name}</a>
          <div class="post-handle">@${handle}</div>
        </div>
        <span class="post-time">${timeAgo(p.createdAt)}</span>
      </div>
      ${p.content ? `<div class="post-content">${escapeHtml(p.content)}</div>` : ""}
      ${imageBlock}
      <div class="post-actions">
        <span class="meta"><span id="like-count">${p.likeCount || 0}</span> likes · <span id="comment-count">${p.commentCount || 0}</span> comments</span>
        <button class="small secondary" id="like-btn">${likeLabel}</button>
        ${ownerActions}
      </div>
    </article>
  `;

  document.getElementById("like-btn").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const liking = btn.textContent === "Like";
      const data = liking ? await api(`/posts/${postId}/likes`, { method: "POST" }) : await api(`/posts/${postId}/likes`, { method: "DELETE" });
      btn.textContent = data.liked ? "Unlike" : "Like";
      document.getElementById("like-count").textContent = String(data.likeCount ?? 0);
      post.likedByMe = data.liked;
      post.likeCount = data.likeCount;
    } catch (err) {
      postMessage.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  const deleteBtn = document.getElementById("delete-post-btn");
  if (deleteBtn) {
    deleteBtn.addEventListener("click", async () => {
      if (!confirm("Delete this post?")) return;
      deleteBtn.disabled = true;
      try {
        await api(`/posts/${postId}`, { method: "DELETE" });
        window.location.href = "/feed";
      } catch (err) {
        postMessage.textContent = err.message;
        deleteBtn.disabled = false;
      }
    });
  }
}

function renderComment(comment) {
  const author = comment.author || {};
  const name = escapeHtml(author.displayName || author.username || "Unknown");
  const handle = escapeHtml(author.username || "unknown");
  const ownerAction = comment.isOwner
    ? `<div class="comment-actions"><button class="small danger" data-action="delete-comment" data-id="${comment._id}">Delete</button></div>`
    : "";
  return `
    <div class="comment" id="comment-${comment._id}">
      <div class="comment-header">
        <a class="comment-author" href="/profile/${handle}">${name}</a>
        <span class="muted">@${handle}</span>
        <span class="comment-time">${timeAgo(comment.createdAt)}</span>
      </div>
      <div class="comment-content">${escapeHtml(comment.content)}</div>
      ${ownerAction}
    </div>
  `;
}

async function loadPost() {
  postMessage.textContent = "";
  postContainer.innerHTML = '<p class="muted">Loading...</p>';
  try {
    post = await api(`/posts/${postId}`);
    renderPost(post);
  } catch (err) {
    postMessage.textContent = err.message;
    postContainer.innerHTML = "";
  }
}

async function loadComments() {
  commentsList.innerHTML = '<p class="muted">Loading comments...</p>';
  try {
    const comments = await api(`/posts/${postId}/comments`);
    if (!comments.length) {
      commentsList.innerHTML = '<p class="empty">No comments yet.</p>';
      return;
    }
    commentsList.innerHTML = comments.map(renderComment).join("");
  } catch (err) {
    commentsList.innerHTML = `<p class="error">${escapeHtml(err.message)}</p>`;
  }
}

commentForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  commentMessage.textContent = "";
  const content = commentContent.value.trim();
  if (!content) {
    commentMessage.textContent = "Write a comment first.";
    return;
  }
  try {
    await api(`/posts/${postId}/comments`, {
      method: "POST",
      body: JSON.stringify({ content }),
    });
    commentContent.value = "";
    await loadComments();
    const countEl = document.getElementById("comment-count");
    if (countEl) countEl.textContent = String((parseInt(countEl.textContent, 10) || 0) + 1);
  } catch (err) {
    commentMessage.textContent = err.message;
  }
});

commentsList.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action='delete-comment']");
  if (!btn) return;
  if (!confirm("Delete this comment?")) return;
  btn.disabled = true;
  try {
    await api(`/posts/${postId}/comments/${btn.dataset.id}`, { method: "DELETE" });
    const el = document.getElementById(`comment-${btn.dataset.id}`);
    if (el) el.remove();
    const countEl = document.getElementById("comment-count");
    if (countEl) countEl.textContent = String(Math.max(0, (parseInt(countEl.textContent, 10) || 1) - 1));
    if (!commentsList.querySelector(".comment")) commentsList.innerHTML = '<p class="empty">No comments yet.</p>';
  } catch (err) {
    commentMessage.textContent = err.message;
    btn.disabled = false;
  }
});

loadPost();
loadComments();
