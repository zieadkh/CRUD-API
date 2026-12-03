# User API — Request Flow Chart

Source of truth: `backend/src/routes/user.route.js`,
`backend/src/controllers/user.controller.js`,
`backend/src/models/user.model.js`.

> Companion files: [User API docs](./user.md) ·
> [Sequence diagrams](./user-sequence-diagram.md)

---

## How to read this chart

- The user router has **no middleware**. `router.route('/x').post(handler)` goes straight
  to the controller, so there is no 401/403 exit at the routing layer.
- Every `4xx` in this chart is produced **inside** a controller.
- `registerUser` writes through `User.create`, which triggers the model's bcrypt
  `pre("save")` hook.
- Any throw is caught by the handler and returned as `500`.

---

## Chart

```mermaid
flowchart TD
    A([Client calls /api/v1/users/*]) --> B{Route + method}
    B -- "POST /register" --> R1[Read username, email, password]
    B -- "POST /login" --> L1[Read email, password]
    B -- "POST /logout" --> O1[Return 200 Logout successful]
    B -- "POST /refresh" --> T1[Read refreshToken from body]

    R1 --> R2{All three fields present?}
    R2 -- No --> E400a[400 All fiels are important!]
    R2 -- Yes --> R3[(User.findOne by lowercased email)]
    R3 --> R4{Email already registered?}
    R4 -- Yes --> E400b[400 user already exist!]
    R4 -- No --> R5[User.create username, email, password]
    R5 --> R6[bcrypt pre-save hook hashes password]
    R6 --> R7[201 message + id, email, username]

    L1 --> L2{email and password present?}
    L2 -- No --> E400c[400 email and password are required]
    L2 -- Yes --> L3[(User.findOne by lowercased email)]
    L3 --> L4{User found?}
    L4 -- No --> E400d[400 User not found]
    L4 -- Yes --> L5[user.comparePassword via bcrypt]
    L5 --> L6{Hash matches?}
    L6 -- No --> E400e[400 invalid credentials]
    L6 -- Yes --> L7[Sign accessToken 15m]
    L7 --> L8[Sign refreshToken 7d]
    L8 --> L9[200 user + both tokens]

    T1 --> T2{refreshToken supplied?}
    T2 -- No --> E400f[400 refreshToken is required]
    T2 -- Yes --> T3[jwt.verify with JWT_REFRESH_SECRET]
    T3 --> T4{Token valid?}
    T4 -- No --> E401a[401 Invalid or expired refresh token]
    T4 -- Yes --> T5[(User.findById payload.id)]
    T5 --> T6{User found?}
    T6 -- No --> E404a[404 User not found]
    T6 -- Yes --> T7[Sign new accessToken and refreshToken]
    T7 --> T8[200 accessToken + refreshToken]

    R7 --> Z([Response sent])
    L9 --> Z
    O1 --> Z
    T8 --> Z

    R5 -. duplicate username hits unique index .-> E500[500 internal server Error]
    L5 -. bcrypt throws .-> E500
    T3 -. unexpected error .-> E500
```

---

## Exit summary

| Exit | Condition | Produced in |
|---|---|---|
| `201` | `username`, `email` and `password` all supplied and email is free | `registerUser` |
| `400` | Any of the three register fields is missing/falsy | `registerUser` |
| `400` | Email already registered | `registerUser` |
| `400` | `email` or `password` missing at login | `loginUser` |
| `400` | No account with that email | `loginUser` |
| `400` | bcrypt comparison failed | `loginUser` |
| `400` | No `refreshToken` in the body | `refreshAccessToken` |
| `401` | Refresh token invalid or expired | `refreshAccessToken` |
| `404` | User in the refresh token no longer exists | `refreshAccessToken` |
| `200` | Login, logout and refresh happy paths | `loginUser`, `logoutuser`, `refreshAccessToken` |
| `500` | Any thrown error, including a duplicate `username` unique-index violation | all four handlers |

> Note there is **no 401 for bad credentials** — login answers `400`. The only `401` in
> the whole user module comes from an invalid refresh token.
