const username = window.PROFILE_USERNAME;
const profileCard = document.getElementById("profile-card");
const profileMessage = document.getElementById("profile-message");
const postsContainer = document.getElementById("profile-posts");
const editSection = document.getElementById("edit-section");
const editForm = document.getElementById("edit-profile-form");
const editMessage = document.getElementById("edit-message");

let profile = null;

function renderProfile(p) {
  const name = escapeHtml(p.displayName || p.username);
  const handle = escapeHtml(p.username);
  const bio = p.bio ? `<p class="profile-bio">${escapeHtml(p.bio)}</p>` : `<p class="profile-bio muted">No bio yet.</p>`;
  const avatar = p.avatarUrl
    ? `<img class="avatar" src="${escapeHtml(p.avatarUrl)}" alt="${handle}">`
    : `<div class="avatar">${escapeHtml((p.username || "?")[0].toUpperCase())}</div>`;

  let actions = "";
  if (p.isSelf) {
    actions = `<div class="profile-actions"><button id="edit-btn" class="secondary small">Edit profile</button></div>`;
  } else {
    const label = p.isFollowing ? "Unfollow" : "Follow";
    const cls = p.isFollowing ? "secondary small" : "small";
    actions = `<div class="profile-actions"><button id="follow-btn" class="${cls}">${label}</button></div>`;
  }

  profileCard.innerHTML = `
    <div class="profile-header">
      ${avatar}
      <div class="profile-info">
        <div class="profile-name">${name}</div>
        <div class="profile-handle">@${handle}</div>
        ${bio}
        <div class="profile-stats">
          <div><span id="followers-count">${p.followersCount || 0}</span> followers</div>
          <div><span>${p.followingCount || 0}</span> following</div>
        </div>
        ${actions}
      </div>
    </div>
  `;

  const editBtn = document.getElementById("edit-btn");
  if (editBtn) {
    editBtn.addEventListener("click", () => {
      editSection.style.display = "block";
      document.getElementById("edit-displayName").value = p.displayName || "";
      document.getElementById("edit-bio").value = p.bio || "";
      document.getElementById("edit-avatarUrl").value = p.avatarUrl || "";
    });
  }

  const followBtn = document.getElementById("follow-btn");
  if (followBtn) {
    followBtn.addEventListener("click", async () => {
      followBtn.disabled = true;
      try {
        if (profile.isFollowing) {
          await api(`/users/${encodeURIComponent(p.username)}/follow`, { method: "DELETE" });
          profile.isFollowing = false;
          profile.followersCount = Math.max(0, (profile.followersCount || 0) - 1);
        } else {
          await api(`/users/${encodeURIComponent(p.username)}/follow`, { method: "POST" });
          profile.isFollowing = true;
          profile.followersCount = (profile.followersCount || 0) + 1;
        }
        renderProfile(profile);
      } catch (err) {
        profileMessage.textContent = err.message;
        followBtn.disabled = false;
      }
    });
  }
}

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
  const current = getCurrentUser();
  const isOwner = current && author._id && String(author._id) === String(current.id);
  const ownerActions = isOwner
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
        <span class="meta">${post.likeCount || 0} likes · ${post.commentCount || 0} comments</span>
        <a href="/post/${post._id}"><button class="small secondary" type="button">Open</button></a>
        ${ownerActions}
      </div>
    </article>
  `;
}

async function loadProfile() {
  profileMessage.textContent = "";
  profileCard.innerHTML = '<p class="muted">Loading profile...</p>';
  postsContainer.innerHTML = "";
  try {
    profile = await api(`/users/${encodeURIComponent(username)}`);
    renderProfile(profile);

    const posts = await api(`/users/${encodeURIComponent(username)}/posts`);
    if (!posts.length) {
      postsContainer.innerHTML = '<p class="empty">No posts yet.</p>';
    } else {
      postsContainer.innerHTML = posts.map(renderPost).join("");
    }
  } catch (err) {
    profileMessage.textContent = err.message;
    profileCard.innerHTML = "";
  }
}

postsContainer.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action='delete']");
  if (!btn) return;
  if (!confirm("Delete this post?")) return;
  btn.disabled = true;
  try {
    await api(`/posts/${btn.dataset.id}`, { method: "DELETE" });
    const card = document.getElementById(`post-${btn.dataset.id}`);
    if (card) card.remove();
  } catch (err) {
    profileMessage.textContent = err.message;
    btn.disabled = false;
  }
});

document.getElementById("cancel-edit").addEventListener("click", () => {
  editSection.style.display = "none";
  editMessage.textContent = "";
});

editForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  editMessage.textContent = "";
  try {
    const payload = {
      displayName: document.getElementById("edit-displayName").value,
      bio: document.getElementById("edit-bio").value,
      avatarUrl: document.getElementById("edit-avatarUrl").value,
    };
    const data = await api("/users/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    const me = data.user;
    const current = getCurrentUser() || {};
    localStorage.setItem("currentUser", JSON.stringify({ ...current, ...me }));
    editMessage.textContent = "Saved.";
    editMessage.classList.add("success");
    editSection.style.display = "none";
    await loadProfile();
  } catch (err) {
    editMessage.classList.remove("success");
    editMessage.textContent = err.message;
  }
});

loadProfile();
