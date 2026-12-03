# Admin API — Documentation

Everything below is derived directly from the current source:

| File | Role |
|---|---|
| `backend/src/routes/admin.route.js` | Mounts `/api/v1/admin`, applies the auth chain |
| `backend/src/middleware/auth.middleware.js` | `verifyAccessToken`, `requireAdmin` |
| `backend/src/controllers/admin.controller.js` | 8 handlers (users + posts) |
| `backend/src/models/user.model.js` | `User` schema (`role: "user" \| "admin"`) |
| `backend/src/models/post.model.js` | `Post` schema |

Mounted in `backend/src/app.js` as:

```js
app.use("/api/v1/admin", adminRouter);
```

## Diagrams

The visuals live in their own files:

| File | Contains |
|---|---|
| [admin-flowchart.md](./admin-flowchart.md) | Request flow chart — guards, route dispatch, every `4xx` branch |
| [admin-sequence-diagram.md](./admin-sequence-diagram.md) | Sequence diagrams — `PATCH /users/:id` in full, plus the read/delete paths |

---

## 1. Authentication & authorization

The admin router is protected **as a whole** — there is no per-route guard:

```js
// backend/src/routes/admin.route.js
router.use(verifyAccessToken, requireAdmin);
```

### `verifyAccessToken`

1. Reads `req.headers.authorization`; must exist and start with `"Bearer "`, else **401** `Authorization Bearer token required`.
2. Verifies the JWT with `process.env.JWT_ACCESS_SECRET`; invalid/expired → **401** `Invalid or expired access token`.
3. Reloads the user with `User.findById(payload.id).select("-password")`; missing user → **401** `User not found`.
4. Stores the document on `req.user` and calls `next()`.
5. Any unexpected throw → **500** `Internal Server Error`.

### `requireAdmin`

Rejects with **403** `Admin access required` unless `req.user.role === "admin"`.

### Getting an admin token

There is **no admin login endpoint**. An admin authenticates through the normal
`POST /api/v1/users/login` and then the `role` in MongoDB must be `"admin"`:

```js
// one-time, in mongosh / Compass — no public promote endpoint exists
db.users.updateOne({ email: "boss@example.com" }, { $set: { role: "admin" } })
```

```bash
# 1. log in (works for user and admin alike)
curl -X POST http://localhost:4000/api/v1/users/login \
  -H "Content-Type: application/json" \
  -d '{"email":"boss@example.com","password":"secret123"}'

# 2. call an admin route with the returned accessToken (15m lifetime)
curl http://localhost:4000/api/v1/admin/users \
  -H "Authorization: Bearer <accessToken>"
```

Access tokens live 15 minutes (`JWT_ACCESS_EXPIRES_IN`). When one expires, rotate it
with `POST /api/v1/users/refresh` (body: `{ "refreshToken": "..." }`, 7d lifetime) —
no admin involvement is needed.

---

## 2. Endpoints

All paths below are relative to `/api/v1/admin`. Every endpoint requires
`Authorization: Bearer <accessToken>` **and** `role === "admin"`.

### Users

| Method | Path | Handler | Success | Notes |
|---|---|---|---|---|
| `GET` | `/users` | `getUsers` | `200` array of users | `User.find().select("-password")` |
| `GET` | `/users/:id` | `getUserById` | `200` user | `404 User not found` when missing |
| `PATCH` | `/users/:id` | `updateUser` | `200 { message, user }` | Strips `role` and `password` from the body |
| `DELETE` | `/users/:id` | `deleteUser` | `200 { message }` | Hard delete, no cascade |

### Posts

| Method | Path | Handler | Success | Notes |
|---|---|---|---|---|
| `GET` | `/posts` | `getAllPosts` | `200` array of posts | `Post.find()`, no pagination |
| `GET` | `/posts/:id` | `getPostById` | `200` post | `404 Post not found` when missing |
| `PATCH` | `/posts/:id` | `updatePostById` | `200 { message, post }` | `runValidators: true`, empty body → `400` |
| `DELETE` | `/posts/:id` | `deletePostById` | `200 { message }` | Hard delete |

### `PATCH /users/:id` — why role and password are stripped

```js
const { role, password, ...updates } = req.body;
if (Object.keys(updates).length === 0) {
  return res.status(400).json({ message: "No updatable fields provided" });
}
const user = await User.findByIdAndUpdate(req.params.id, updates, {
  new: true,
  runValidators: true,
}).select("-password");
```

Only the remaining fields (`username`, `email`) can be changed. This blocks an admin
from promoting another account to `admin` or overwriting a password hash through this
endpoint — password changes must go through `User.create`/`save`, which triggers the
bcrypt `pre("save")` hook.

### Status codes actually returned

| Code | Produced by |
|---|---|
| `200` | Every successful handler |
| `400` | `updateUser` (no updatable fields), `updatePostById` (empty body) |
| `401` | `verifyAccessToken` (no header / bad token / deleted user) |
| `403` | `requireAdmin` (authenticated but not an admin) |
| `404` | `getUserById`, `updateUser`, `deleteUser`, `getPostById`, `updatePostById`, `deletePostById` |
| `500` | Catch-all `try/catch` in every handler |

> **Known behaviour:** every handler's `catch` returns `500 Internal Server Error`.
> That includes Mongoose `CastError` (a malformed `:id` such as `/users/abc` returns
> `500`, not `400`) and `ValidationError` from `runValidators`. There is no global
> error handler in `app.js`.

---

## 3. Security notes

| Property | Current behaviour |
|---|---|
| Guard scope | Router-level `router.use(...)` — cannot be bypassed by a new route in `admin.route.js` |
| Token type | Access token only (`JWT_ACCESS_SECRET`); refresh tokens are **not** accepted here |
| User re-check | Every request reloads the user, so deleting a user revokes admin access immediately |
| Role source | `user.role` from MongoDB, never from the JWT payload |
| Password exposure | All user reads use `.select("-password")` |
| Escalation | `PATCH /users/:id` drops `role`, so admin status cannot be granted over HTTP |
| Password reset | Not supported by any admin endpoint |
| Rate limiting | None |
| Audit logging | None — no record of which admin changed or deleted what |
| Pagination | None — `find()` returns entire collections |

These last three are the gaps to close before this admin surface is production-ready.
