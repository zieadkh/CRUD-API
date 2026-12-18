(function () {
  const token = localStorage.getItem("accessToken");
  if (!token) {
    window.location.href = "/";
    return;
  }

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem("currentUser") || "null");
    } catch {
      return null;
    }
  })();

  const userEl = document.getElementById("nav-user");
  if (userEl && user) userEl.textContent = `@${user.username}`;

  const profileLink = document.getElementById("nav-profile-link");
  if (profileLink) {
    profileLink.addEventListener("click", (e) => {
      e.preventDefault();
      const u = (() => {
        try {
          return JSON.parse(localStorage.getItem("currentUser") || "null");
        } catch {
          return null;
        }
      })();
      if (u && u.username) window.location.href = `/profile/${encodeURIComponent(u.username)}`;
      else window.location.href = "/feed";
    });
  }

  const logoutLink = document.getElementById("logout-link");
  if (logoutLink) {
    logoutLink.addEventListener("click", async (e) => {
      e.preventDefault();
      const refreshToken = localStorage.getItem("refreshToken");
      try {
        await fetch("http://localhost:4000/api/v1/users/logout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
      } catch {
        // ignore network errors on logout
      }
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
      localStorage.removeItem("currentUser");
      window.location.href = "/";
    });
  }
})();
