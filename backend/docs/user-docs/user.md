# User API — Documentation

Derived directly from the current source:

| File | Role |
|---|---|
| `backend/src/routes/user.route.js` | Mounts `/api/v1/users` |
| `backend/src/controllers/user.controller.js` | 4 handlers (register, login, logout, refresh) |
| `backend/src/models/user.model.js` | `User` schema + bcrypt `pre("save")` hook |

Mounted in `backend/src/app.js` as:

```js
app.use("/api/v1/users", userRouter);
```

> **No auth middleware on this router.** Every user endpoint is public — there is no
> `verifyAccessToken` here, unlike `/api/v1/admin`.

## Diagrams

| File | Contains |
|---|---|
| [user-flowchart.md](./user-flowchart.md) | Request flow chart — all four routes and their `4xx` branches |
| [user-sequence-diagram.md](./user-sequence-diagram.md) | Sequence diagrams — register, login, refresh and logout |

---

## 1. Endpoints

Paths are relative to `/api/v1/users`.

| Method | Path | Handler | Success | Notes |
|---|---|---|---|---|
| `POST` | `/register` | `registerUser` | `201 { message, user }` | Rejects duplicate email |
| `POST` | `/login` | `loginUser` | `200 { message, user, accessToken, refreshToken }` | Issues both tokens |
| `POST` | `/logout` | `logoutuser` | `200 { message }` | Stateless, clears nothing |
| `POST` | `/refresh` | `refreshAccessToken` | `200 { accessToken, refreshToken }` | Rotates both tokens |

## 2. Registration

```js
const { username, email, password } = req.body;
if (!username || !email || !password) {
  return res.status(400).json({ message: "All fiels are important!" });
}
const existing = await User.findOne({ email: email.toLowerCase() });
if (existing) {
  return res.status(400).json({ message: "user already exist!" });
}
const user = await User.create({ username, email, password, loggedIn: false });
```

Behaviour worth knowing:

- The duplicate check is on **email only**. A duplicate `username` is still caught, but
  by MongoDB's unique index inside `User.create`, which surfaces as **500** — not 400.
- `loggedIn: false` is **not in the schema**, so Mongoose silently drops it. No user
  document ever has that field.
- The password is hashed by the model's `pre("save")` hook at bcrypt cost 10.
- `maxLenght` is misspelled in the schema (twice), so those validators do nothing — only
  `minLength` constraints are real.
- The response returns `id`, `email` and `username` only. The hash is never echoed back.

## 3. Login

```js
const user = await User.findOne({ email: email.toLowerCase() });
if (!user) return res.status(400).json({ message: "User not found" });
const isMatch = await user.comparePassword(password);
if (!isMatch) return res.status(400).json({ message: "invalid credentials" });
```

> **Status-code quirk:** bad credentials return **400**, not 401. A missing account and a
> wrong password also return **different** messages (`User not found` vs
> `invalid credentials`), which lets a caller enumerate registered emails.

Tokens issued on success:

| Token | Secret | Payload | Lifetime |
|---|---|---|---|
| `accessToken` | `JWT_ACCESS_SECRET` | `{ id, email, username }` | `JWT_ACCESS_EXPIRES_IN` or `15m` |
| `refreshToken` | `JWT_REFRESH_SECRET` | `{ id }` | `JWT_REFRESH_EXPIRES_IN` or `7d` |

## 4. Refresh

```js
const { refreshToken } = req.body;
if (!refreshToken) return res.status(400).json({ message: "refreshToken is required" });
```

- Verified with `JWT_REFRESH_SECRET`; bad or expired → **401**.
- The user is reloaded with `User.findById(payload.id)`; missing user → **404**.
- Both tokens are re-issued. There is **no reuse detection** and no stored token state, so
  an old refresh token keeps working until it expires on its own.
- The rotation is not transactional — a client that loses the response keeps only a token
  that will still work for up to 7 days.

## 5. Logout

```js
const logoutuser = async (req, res) => {
  res.status(200).json({ message: "Logout successful" });
};
```

Nothing is invalidated. No token is blacklisted, no session is stored, no cookie is
cleared. The endpoint exists so clients have a place to discard their tokens — if a
client keeps the `accessToken`, it stays valid until it expires (≤ 15 minutes), and the
`refreshToken` stays valid for its full lifetime.

## 6. Status codes actually returned

| Code | Produced by |
|---|---|
| `200` | `loginUser`, `logoutuser`, `refreshAccessToken` |
| `201` | `registerUser` |
| `400` | `registerUser` (missing field / duplicate email), `loginUser` (missing field / no user / wrong password), `refreshAccessToken` (no token) |
| `401` | `refreshAccessToken` (invalid or expired refresh token) |
| `404` | `refreshAccessToken` (user deleted since the token was issued) |
| `500` | Catch-all `try/catch` in all four handlers |

## 7. Security notes

| Property | Current behaviour |
|---|---|
| Authentication | None on this router — register/login/refresh/logout are all public |
| Authorization | Not applicable; no ownership or role check anywhere |
| Password storage | bcrypt cost 10 via `pre("save")`; re-hashing only when `password` is modified |
| Password exposure | Never returned; the schema field has no `select: false`, so a plain `User.find()` **would** include the hash — admin routes guard against this with `.select("-password")` |
| Credential errors | 400 with distinguishable messages (account enumeration) |
| Refresh rotation | Issues new tokens, no reuse detection, no revocation list |
| Rate limiting | None — login and register can be brute-forced freely |
| Token storage | Client-side only (the EJS frontend keeps the access token in `localStorage`) |
