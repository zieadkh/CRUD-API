# User API — Sequence Diagrams

Source of truth: `backend/src/routes/user.route.js`,
`backend/src/controllers/user.controller.js`,
`backend/src/models/user.model.js`.

> Companion files: [User API docs](./user.md) ·
> [Request flow chart](./user-flowchart.md)

---

## Diagram 1 — `POST /api/v1/users/register`

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant R as user.route.js
    participant Ctrl as registerUser
    participant DB as MongoDB (Mongoose)
    participant Hook as User pre-save hook

    Client->>R: POST /api/v1/users/register<br/>body { username, email, password }
    Note over R: public route — no auth middleware
    R->>Ctrl: registerUser(req, res)
    Ctrl->>Ctrl: destructure username, email, password

    alt any field missing or falsy
        Ctrl-->>Client: 400 { message: "All fiels are important!" }
    else all three present
        Ctrl->>DB: User.findOne({ email: email.toLowerCase() })
        DB-->>Ctrl: existing | null

        alt email already registered
            Ctrl-->>Client: 400 { message: "user already exist!" }
        else email free
            Ctrl->>DB: User.create({ username, email, password, loggedIn: false })
            Note over Ctrl,DB: loggedIn is not in the schema — Mongoose drops it silently
            DB->>Hook: pre("save") only when password is modified
            Hook-->>DB: bcrypt.hash(password, 10)
            DB-->>Ctrl: saved user document
            Ctrl-->>Client: 201 { message: "User registered", user { id, email, username } }
        end
    end

    Note over Ctrl,Client: a duplicate username is caught by the unique index,<br/>not by this code — it surfaces as 500
```

---

## Diagram 2 — `POST /api/v1/users/login`

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant R as user.route.js
    participant Ctrl as loginUser
    participant User as User document
    participant DB as MongoDB (Mongoose)
    participant JWT as jsonwebtoken

    Client->>R: POST /api/v1/users/login<br/>body { email, password }
    R->>Ctrl: loginUser(req, res)

    alt email or password missing
        Ctrl-->>Client: 400 { message: "email and password are required" }
    else both present
        Ctrl->>DB: User.findOne({ email: email.toLowerCase() })
        DB-->>Ctrl: user | null

        alt user not found
            Ctrl-->>Client: 400 { message: "User not found" }
        else user exists
            Ctrl->>User: user.comparePassword(password)
            User->>User: bcrypt.compare(password, user.password)
            User-->>Ctrl: true | false

            alt password does not match
                Ctrl-->>Client: 400 { message: "invalid credentials" }
            else password matches
                Ctrl->>JWT: jwt.sign payload id, email, username
                JWT-->>Ctrl: accessToken — JWT_ACCESS_SECRET, 15m
                Ctrl->>JWT: jwt.sign payload id
                JWT-->>Ctrl: refreshToken — JWT_REFRESH_SECRET, 7d
                Ctrl-->>Client: 200 { message, user, accessToken, refreshToken }
            end
        end
    end
```

---

## Diagram 3 — `POST /api/v1/users/refresh` and `POST /api/v1/users/logout`

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant R as user.route.js
    participant Refresh as refreshAccessToken
    participant Logout as logoutuser
    participant DB as MongoDB (Mongoose)
    participant JWT as jsonwebtoken

    Client->>R: POST /api/v1/users/refresh<br/>body { refreshToken }
    R->>Refresh: refreshAccessToken(req, res)

    alt refreshToken missing from body
        Refresh-->>Client: 400 { message: "refreshToken is required" }
    else token supplied
        Refresh->>JWT: jwt.verify(token, JWT_REFRESH_SECRET)

        alt invalid or expired
            Refresh-->>Client: 401 { message: "Invalid or expired refresh token" }
        else valid
            Refresh->>DB: User.findById(payload.id)
            DB-->>Refresh: user | null

            alt user deleted since the token was issued
                Refresh-->>Client: 404 { message: "User not found" }
            else user exists
                Refresh->>JWT: sign new accessToken and refreshToken
                Refresh-->>Client: 200 { accessToken, refreshToken }
            end
        end
    end

    Client->>R: POST /api/v1/users/logout
    R->>Logout: logoutuser(req, res)
    Note over Logout: stateless — no session, no blacklist, nothing cleared
    Logout-->>Client: 200 { message: "Logout successful" }
```

---

## Notes shared by all three diagrams

- **No middleware runs** on `/api/v1/users`. There is no `verifyAccessToken`/`requireAdmin`
  equivalent, so the controllers are the only place a request can be rejected.
- **Login returns `400`, not `401`**, for both an unknown account and a wrong password —
  and the messages differ, which allows email enumeration.
- **Refresh rotates without tracking.** Old refresh tokens are never invalidated, so a
  leaked one stays usable until its own `exp` date (default 7 days).
- **Logout is cosmetic.** Because tokens are stateless JWTs, the only way a logout takes
  effect on the server is by waiting out the access token's 15-minute lifetime, or by
  deleting the user (which the admin/dashboard reads would then reject).
- The bcrypt hook fires on `User.create` / `save` only — a `findByIdAndUpdate` would write
  a plaintext password, which is why the admin controller strips `password` entirely.
