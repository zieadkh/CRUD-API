# Admin API — Sequence Diagrams

Source of truth: `backend/src/routes/admin.route.js`,
`backend/src/middleware/auth.middleware.js`,
`backend/src/controllers/admin.controller.js`.

> Companion files: [Admin API docs](./admin.md) ·
> [Request flow chart](./admin-flowchart.md)

---

## Diagram 1 — `PATCH /api/v1/admin/users/:id`

The most involved admin route: it passes both guards, then re-shapes the body before
touching MongoDB. Happy path plus every rejection branch.

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    participant App as Express app<br/>(app.js)
    participant Auth as verifyAccessToken<br/>(auth.middleware.js)
    participant DB as MongoDB<br/>(via Mongoose)
    participant Guard as requireAdmin<br/>(auth.middleware.js)
    participant Ctrl as updateUser<br/>(admin.controller.js)

    Admin->>App: PATCH /api/v1/admin/users/:id<br/>Authorization: Bearer accessToken<br/>body: { username?, email?, role?, password? }
    App->>Auth: router.use(...) — every /admin request

    Auth->>Auth: header = req.headers.authorization
    alt no header or not starting with "Bearer "
        Auth-->>Admin: 401 { message: "Authorization Bearer token required" }
    else header present
        Auth->>Auth: jwt.verify(token, JWT_ACCESS_SECRET)
        alt invalid or expired
            Auth-->>Admin: 401 { message: "Invalid or expired access token" }
        else valid — payload = { id, email, username }
            Auth->>DB: User.findById(payload.id).select("-password")
            DB-->>Auth: user | null
            alt user deleted since token was issued
                Auth-->>Admin: 401 { message: "User not found" }
            else user exists
                Auth->>Auth: req.user = user
                Auth->>Guard: next()
            end
        end
    end

    Guard->>Guard: req.user.role === "admin"?
    alt role is not "admin"
        Guard-->>Admin: 403 { message: "Admin access required" }
    else admin confirmed
        Guard->>Ctrl: next()

        Ctrl->>Ctrl: const { role, password, ...updates } = req.body
        Note over Ctrl: role and password are discarded —<br/>no privilege escalation, no hash overwrite
        alt updates is empty
            Ctrl-->>Admin: 400 { message: "No updatable fields provided" }
        else
            Ctrl->>DB: User.findByIdAndUpdate(id, updates,<br/>{ new: true, runValidators: true })<br/>.select("-password")
            DB-->>Ctrl: user | null
            alt id not found
                Ctrl-->>Admin: 404 { message: "User not found" }
            else updated
                Ctrl-->>Admin: 200 { message: "User updated successfully", user }
            end
        end
    end

    Note over Ctrl,Admin: Any thrown error (bad ObjectId, schema<br/>ValidationError, Mongo failure) falls into the<br/>handler's catch → 500 { message: "Internal Server Error", error }
```

---

## Diagram 2 — read and delete paths

`GET` and `DELETE` skip the body handling entirely.

```mermaid
sequenceDiagram
    autonumber
    actor Admin
    participant Auth as verifyAccessToken
    participant Guard as requireAdmin
    participant Ctrl as admin.controller
    participant DB as MongoDB

    Admin->>Auth: GET /api/v1/admin/posts<br/>Authorization: Bearer accessToken
    Auth->>DB: User.findById(payload.id).select("-password")
    DB-->>Auth: user
    alt user missing
        Auth-->>Admin: 401 User not found
    else authenticated
        Auth->>Guard: next()
        alt role !== "admin"
            Guard-->>Admin: 403 Admin access required
        else admin
            Guard->>Ctrl: getAllPosts()
            Ctrl->>DB: Post.find()
            DB-->>Ctrl: posts[]
            Ctrl-->>Admin: 200 posts[]
        end
    end

    Admin->>Auth: DELETE /api/v1/admin/users/:id
    Auth->>DB: User.findById(payload.id).select("-password")
    DB-->>Auth: user
    Auth->>Guard: next()
    Guard->>Ctrl: deleteUser()
    Ctrl->>DB: User.findByIdAndDelete(req.params.id)
    DB-->>Ctrl: deletedUser | null
    alt not found
        Ctrl-->>Admin: 404 { message: "User not found" }
    else deleted
        Ctrl-->>Admin: 200 { message: "User deleted successfully" }
    end
```

---

## Notes shared by both diagrams

- `verifyAccessToken` runs a **database read on every request** (`User.findById`), so
  deleting a user revokes admin access immediately, before the access token expires.
- The role is always read from the database document, never from the JWT payload.
- Each controller wraps its own `try/catch`; there is no global error handler in
  `app.js`, which is why a malformed `:id` surfaces as `500` rather than `400`.
