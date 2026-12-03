# Admin API — Request Flow Chart

Source of truth: `backend/src/routes/admin.route.js`,
`backend/src/middleware/auth.middleware.js`,
`backend/src/controllers/admin.controller.js`.

> Companion files: [Admin API docs](./admin.md) ·
> [Sequence diagrams](./admin-sequence-diagram.md)

---

## How to read this chart

- Every request to `/api/v1/admin/*` passes **both** guards, because the chain is
  registered with `router.use(...)` on the router itself — a new route added to
  `admin.route.js` is protected automatically.
- `verifyAccessToken` has three distinct `401` exits: missing header, bad token,
  deleted user.
- `requireAdmin` is the only `403` exit.
- The `400` branches live **inside** the controllers, after the guards.
- Any throw (bad `ObjectId`, schema `ValidationError`, Mongo failure) lands in the
  handler's `catch` and returns `500`.

---

## Chart

```mermaid
flowchart TD
    A([Client sends request to /api/v1/admin/*]) --> B{Authorization header<br/>starts with 'Bearer '?}
    B -- No --> E401[401 Authorization Bearer token required]
    B -- Yes --> C[Extract token after 'Bearer ']

    C --> D{jwt.verify token with<br/>JWT_ACCESS_SECRET ok?}
    D -- No --> E401b[401 Invalid or expired access token]
    D -- Yes --> F[payload = decoded JWT]

    F --> G[(MongoDB:<br/>User.findById payload.id<br/>.select '-password')]
    G --> H{User found?}
    H -- No --> E401c[401 User not found]
    H -- Yes --> I[req.user = user document]

    I --> J{req.user.role === 'admin'?}
    J -- No --> E403[403 Admin access required]
    J -- Yes --> K[Controller handler runs]

    K --> L{Route + method}
    L -- "GET /users" --> U1[User.find select -password]
    L -- "GET /users/:id" --> U2[User.findById select -password]
    L -- "PATCH /users/:id" --> U3[Strip role + password]
    L -- "DELETE /users/:id" --> U4[User.findByIdAndDelete]
    L -- "GET /posts" --> P1[Post.find]
    L -- "GET /posts/:id" --> P2[Post.findById]
    L -- "PATCH /posts/:id" --> P3[Post.findByIdAndUpdate]
    L -- "DELETE /posts/:id" --> P4[Post.findByIdAndDelete]

    U3 --> U3a{Any updatable field left?}
    U3a -- No --> E400a[400 No updatable fields provided]
    U3a -- Yes --> U3b[User.findByIdAndUpdate<br/>new + runValidators]
    P3 --> P3a{req.body empty?}
    P3a -- Yes --> E400b[400 No data provided for update]
    P3a -- No --> P3b[Post.findByIdAndUpdate<br/>new + runValidators]

    U2 --> N{Document found?}
    U3b --> N
    U4 --> N2{Document found?}
    P2 --> N3{Document found?}
    P3b --> N3
    P4 --> N4{Document found?}

    N -- No --> E404[404 User not found]
    N -- Yes --> OK200
    N2 -- No --> E404w[404 User not found]
    N3 -- No --> E404p[404 Post not found]
    N4 -- No --> E404pw[404 Post not found]

    U1 --> OK200
    P1 --> OK200
    N2 -- Yes --> OK200
    N3 -- Yes --> OK200
    N4 -- Yes --> OK200

    OK200[200 JSON response] --> Z([Response sent])

    K -. any throw .-> E500[500 Internal Server Error]
    G -. Mongo error .-> E500
```

---

## Exit summary

| Exit | Condition | Produced in |
|---|---|---|
| `401` | No `Authorization` header, or it does not start with `"Bearer "` | `verifyAccessToken` |
| `401` | `jwt.verify` fails (bad signature / expired) | `verifyAccessToken` |
| `401` | Token valid but the user was deleted | `verifyAccessToken` |
| `403` | Authenticated, but `req.user.role !== "admin"` | `requireAdmin` |
| `400` | `PATCH /users/:id` with no field left after stripping `role`/`password` | `updateUser` |
| `400` | `PATCH /posts/:id` with an empty `req.body` | `updatePostById` |
| `404` | Target document does not exist | the six read/update/delete handlers |
| `500` | Any thrown error, including `CastError` on a malformed `:id` | every handler's `catch` |
| `200` | Happy path, all eight endpoints | every handler |
