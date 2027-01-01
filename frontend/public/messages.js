(function () {
  const POLL_INTERVAL_MS = 4000;
  const PAGE_SIZE = 20;

  const conversationsEl = document.getElementById("conversations");
  const threadEl = document.getElementById("thread");
  const threadHeaderEl = document.getElementById("thread-header");
  const statusEl = document.getElementById("messages-status");
  const formEl = document.getElementById("message-form");
  const inputEl = document.getElementById("message-input");
  const loadOlderRowEl = document.getElementById("load-older-row");
  const loadOlderBtn = document.getElementById("load-older");
  const refreshBtn = document.getElementById("refresh-conversations");

  const currentUser = getCurrentUser();
  const currentUserId = currentUser && currentUser.id ? String(currentUser.id) : "";
  const requestedUsername = (document.body.dataset.peerUsername || "").trim().toLowerCase();

  let conversations = [];
  let activePeer = null;
  let threadMessages = [];
  let loadedOlder = false;
  let polling = false;

  function showStatus(text, isSuccess) {
    statusEl.textContent = text || "";
    statusEl.className = isSuccess ? "message success" : "message";
  }

  function isOwnMessage(message) {
    const sender = message && message.sender;
    const senderId = sender && sender._id ? sender._id : sender;
    return Boolean(currentUserId && senderId && String(senderId) === currentUserId);
  }

  function peerName(peer) {
    return (peer && (peer.displayName || peer.username)) || "Unknown";
  }

  function renderConversations() {
    if (!conversations.length) {
      conversationsEl.innerHTML = '<p class="empty">No conversations yet.</p>';
      return;
    }

    conversationsEl.innerHTML = conversations
      .map((c) => {
        const peer = c.peer || {};
        const username = peer.username || "";
        const last = c.lastMessage || {};
        const prefix = last.sender && String(last.sender) === currentUserId ? "You: " : "";
        const activeClass = activePeer && activePeer._id === String(peer._id) ? " active" : "";
        const badge = c.unreadCount > 0
          ? `<span class="unread-badge">${escapeHtml(c.unreadCount)}</span>`
          : "";
        const preview = last.content
          ? `${prefix}${escapeHtml(last.content)}`
          : '<span class="muted">No messages</span>';

        return `
          <a class="conversation-row${activeClass}" href="/messages/${encodeURIComponent(username)}"
             data-peer-id="${escapeHtml(peer._id)}">
            <div class="space-between">
              <strong>${escapeHtml(peerName(peer))}</strong>
              ${badge}
            </div>
            <div class="conversation-preview">${preview}</div>
            <div class="muted">@${escapeHtml(username)}${last.createdAt ? " · " + escapeHtml(timeAgo(last.createdAt)) : ""}</div>
          </a>
        `;
      })
      .join("");
  }

  function renderBubble(message) {
    const own = isOwnMessage(message);
    const deleteBtn = own
      ? `<button type="button" class="small danger message-delete" data-id="${escapeHtml(message._id)}">Delete</button>`
      : "";
    return `
      <div class="bubble${own ? " own" : ""}">
        <div class="bubble-content">${escapeHtml(message.content)}</div>
        <div class="bubble-meta">
          <span>${escapeHtml(timeAgo(message.createdAt))}${message.readAt && own ? " · Read" : ""}</span>
          ${deleteBtn}
        </div>
      </div>
    `;
  }

  function renderThread() {
    if (!activePeer) {
      threadEl.innerHTML = '<p class="empty">Choose a conversation to start messaging.</p>';
      threadHeaderEl.innerHTML = "<strong>Select a conversation</strong>";
      formEl.hidden = true;
      loadOlderRowEl.hidden = true;
      return;
    }

    threadHeaderEl.innerHTML = `
      <div>
        <strong>${escapeHtml(peerName(activePeer))}</strong>
        <div class="muted">@${escapeHtml(activePeer.username || "")}</div>
      </div>
      <a class="small" href="/profile/${encodeURIComponent(activePeer.username || "")}">Profile</a>
    `;
    formEl.hidden = false;
    loadOlderRowEl.hidden = threadMessages.length < PAGE_SIZE;

    const html = threadMessages.length
      ? threadMessages.map(renderBubble).join("")
      : '<p class="empty">No messages yet. Say hello!</p>';
    if (threadEl.innerHTML !== html) {
      threadEl.innerHTML = html;
    }
  }

  async function loadConversations() {
    const list = await api("/messages/conversations");
    conversations = Array.isArray(list) ? list : [];
    renderConversations();
    return conversations;
  }

  async function loadThread(older, scroll, merge) {
    if (!activePeer) return;
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (older && threadMessages.length) {
      params.set("before", threadMessages[0].createdAt);
    }
    const messages = await api(`/messages/${encodeURIComponent(activePeer._id)}?${params}`);
    if (older) {
      const seen = new Set(threadMessages.map((m) => m._id));
      const prepend = messages.filter((m) => !seen.has(m._id));
      threadMessages = prepend.concat(threadMessages);
    } else if (merge) {
      const byId = new Map(threadMessages.map((m) => [m._id, m]));
      for (const m of messages) byId.set(m._id, m);
      threadMessages = Array.from(byId.values()).sort(
        (a, b) => new Date(a.createdAt) - new Date(b.createdAt) || String(a._id).localeCompare(String(b._id))
      );
    } else {
      threadMessages = Array.isArray(messages) ? messages : [];
    }
    renderThread();
    if (scroll) scrollToBottom();
  }

  function scrollToBottom() {
    threadEl.scrollTop = threadEl.scrollHeight;
  }

  async function markRead() {
    if (!activePeer) return;
    await api(`/messages/${encodeURIComponent(activePeer._id)}/read`, { method: "PATCH" });
    const conv = conversations.find((c) => c.peer && String(c.peer._id) === String(activePeer._id));
    if (conv) {
      conv.unreadCount = 0;
      renderConversations();
    }
  }

  async function selectPeer(peer) {
    if (!peer || !peer._id) return;
    activePeer = peer;
    threadMessages = [];
    loadedOlder = false;
    renderConversations();
    renderThread();
    showStatus("");
    try {
      await Promise.all([loadThread(false, true), markRead()]);
    } catch (error) {
      showStatus(error.message);
    }
  }

  async function init() {
    try {
      const list = await loadConversations();

      if (requestedUsername) {
        const profile = await api(`/users/${encodeURIComponent(requestedUsername)}`);
        await selectPeer(profile);
      } else if (list.length) {
        const peer = list[0].peer;
        await selectPeer(peer);
      } else {
        renderThread();
      }
    } catch (error) {
      showStatus(error.message);
    }
  }

  conversationsEl.addEventListener("click", (e) => {
    const row = e.target.closest(".conversation-row");
    if (!row) return;
    e.preventDefault();
    const peerId = row.dataset.peerId;
    const conv = conversations.find((c) => c.peer && String(c.peer._id) === peerId);
    if (conv) selectPeer(conv.peer);
  });

  threadEl.addEventListener("click", async (e) => {
    const btn = e.target.closest(".message-delete");
    if (!btn) return;
    try {
      await api(`/messages/${encodeURIComponent(btn.dataset.id)}`, { method: "DELETE" });
      threadMessages = threadMessages.filter((m) => m._id !== btn.dataset.id);
      renderThread();
      await loadConversations();
      showStatus("Message deleted", true);
    } catch (error) {
      showStatus(error.message);
    }
  });

  formEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activePeer) return;
    const content = inputEl.value.trim();
    if (!content) return;
    if (content.length > 1000) {
      showStatus("Message must be 1000 characters or fewer");
      return;
    }

    try {
      const data = await api(`/messages/${encodeURIComponent(activePeer._id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      inputEl.value = "";
      threadMessages.push(data.message);
      renderThread();
      scrollToBottom();
      await loadConversations();
      showStatus("");
    } catch (error) {
      showStatus(error.message);
    }
  });

  loadOlderBtn.addEventListener("click", async () => {
    try {
      const countBefore = threadMessages.length;
      await loadThread(true);
      if (threadMessages.length > countBefore) loadedOlder = true;
      else loadOlderRowEl.hidden = true;
      showStatus("");
    } catch (error) {
      showStatus(error.message);
    }
  });

  refreshBtn.addEventListener("click", async () => {
    try {
      await refresh();
      showStatus("");
    } catch (error) {
      showStatus(error.message);
    }
  });

  async function refresh() {
    await Promise.all([
      loadConversations(),
      activePeer ? loadThread(false, false, loadedOlder) : Promise.resolve(),
    ]);
    if (activePeer && document.visibilityState === "visible") {
      await markRead();
    }
  }

  setInterval(async () => {
    if (polling || document.visibilityState !== "visible") return;
    polling = true;
    try {
      await refresh();
    } catch (error) {
      showStatus(error.message);
    } finally {
      polling = false;
    }
  }, POLL_INTERVAL_MS);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !polling) {
      polling = true;
      refresh()
        .catch((error) => showStatus(error.message))
        .finally(() => { polling = false; });
    }
  });

  init();
})();
