const feedList = document.getElementById("feed-list");
const feedMessage = document.getElementById("feed-message");
const form = document.getElementById("create-post-form");
const contentInput = document.getElementById("post-content");
const imageInput = document.getElementById("post-image");
const composeMessage = document.getElementById("compose-message");
const charCount = document.getElementById("char-count");

contentInput.addEventListener("input", () => {
  charCount.textContent = String(contentInput.value.length);
});

function renderPost(post) {
  const author = post.author || {};
  const name = escapeHtml(author.displayName || author.username || "Unknown");
  const handle = escapeHtml(author.username || "unknown");
  const avatarLetter = escapeHtml((author.username || "?")[0].toUpperCase());
  const avatar = author.avatarUrl
    ? `<img class="avatar" src="${escapeHtml(author.avatarUrl)}" alt="${handle}">`
    : `<div class="avatar">${avatarLetter}</div>`;
  const imageBlock = post.image
    ? `<img class="post-image" src="${escapeHtml(post.image)}" alt="Post image" loading="lazy">`
    : "";
  const likeLabel = post.likedByMe ? "Unlike" : "Like";
  const ownerActions = post.isOwner
    ? `<button class="small danger" data-action="delete" data-id="${post._id}">Delete</button>`
    : "";

  return `
    <article class="post-card" id="post-${post._id}">
      <div class="post-header">
        ${avatar}
        <div>
          <a class="post-author" href="/profile/${handle}">${name}</a>
          <div class="post-handle">@${handle}</div>
        </div>
        <span class="post-time">${timeAgo(post.createdAt)}</span>
      </div>
      ${post.content ? `<div class="post-content">${escapeHtml(post.content)}</div>` : ""}
      ${imageBlock}
      <div class="post-actions">
        <span class="meta"><span id="like-count-${post._id}">${post.likeCount || 0}</span> likes · ${post.commentCount || 0} comments</span>
        <button class="small secondary" data-action="like" data-id="${post._id}">${likeLabel}</button>
        <a class="small" href="/post/${post._id}"><button class="small secondary" type="button">Comment</button></a>
        ${ownerActions}
      </div>
    </article>
  `;
}

async function loadFeed() {
  feedMessage.textContent = "";
  feedList.innerHTML = '<p class="muted">Loading...</p>';
  try {
    const posts = await api("/posts/feed");
    if (!posts.length) {
      feedList.innerHTML = '<p class="empty">Your feed is empty. Follow people on <a href="/explore">Explore</a> or post something!</p>';
      return;
    }
    feedList.innerHTML = posts.map(renderPost).join("");
  } catch (err) {
    feedMessage.textContent = err.message;
    feedList.innerHTML = "";
  }
}

feedList.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const id = btn.dataset.id;
  const action = btn.dataset.action;

  if (action === "like") {
    const liking = btn.textContent === "Like";
    btn.disabled = true;
    try {
      const data = liking ? await api(`/posts/${id}/likes`, { method: "POST" }) : await api(`/posts/${id}/likes`, { method: "DELETE" });
      btn.textContent = data.liked ? "Unlike" : "Like";
      const countEl = document.getElementById(`like-count-${id}`);
      if (countEl) countEl.textContent = String(data.likeCount ?? 0);
    } catch (err) {
      feedMessage.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  }

  if (action === "delete") {
    if (!confirm("Delete this post?")) return;
    btn.disabled = true;
    try {
      await api(`/posts/${id}`, { method: "DELETE" });
      const card = document.getElementById(`post-${id}`);
      if (card) card.remove();
    } catch (err) {
      feedMessage.textContent = err.message;
      btn.disabled = false;
    }
  }
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  composeMessage.textContent = "";
  const content = contentInput.value.trim();
  const image = imageInput.value.trim();
  if (!content && !image) {
    composeMessage.textContent = "Write something or add an image URL.";
    return;
  }
  try {
    await api("/posts", {
      method: "POST",
      body: JSON.stringify({ content, image }),
    });
    contentInput.value = "";
    imageInput.value = "";
    charCount.textContent = "0";
    composeMessage.textContent = "Posted!";
    composeMessage.classList.add("success");
    await loadFeed();
    setTimeout(() => {
      composeMessage.textContent = "";
      composeMessage.classList.remove("success");
    }, 1500);
  } catch (err) {
    composeMessage.classList.remove("success");
    composeMessage.textContent = err.message;
  }
});

loadFeed();
