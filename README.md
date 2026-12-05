# Fullstack Project

This is a Node.js application with an Express + MongoDB REST API backend and a simple EJS-based frontend (no frameworks). The backend provides a small social-media API (profiles, follows, feed, posts, likes, comments), JWT-based authentication, and an admin panel for managing users and posts. The frontend lets users register/log in, post, follow people, and interact with a feed.

## Project Functionality

- **Auth**: Register, log in, log out, refresh tokens (JWT access + refresh).
- **Profiles**: Public profile with display name, bio, avatar URL, follower/following counts.
- **Social graph**: Follow/unfollow users.
- **Posts**: Create/read/update/delete posts (text up to 500 chars and/or image URL). Author-only edit/delete; admins can delete any post.
- **Feed**: Home feed shows your posts plus posts from people you follow (newest first).
- **Engagement**: Like/unlike posts and add/delete comments.
- **Admin Panel**: Admins can read, update, and delete any user info and post info through protected endpoints under `/api/v1/admin`.

## Tech Stack

- **Node.js**: Runtime environment.
- **Express.js 5**: Web framework for both the API and the frontend page server.
- **EJS**: Simple server-side templating for the frontend pages.
- **HTML / CSS / vanilla JS**: No frontend framework, no build step.
- **CORS**: Allows the frontend server (port 5000) to call the API (port 4000).
- **MongoDB**: Database for storing users and posts.
- **Mongoose**: ODM for MongoDB.
- **bcrypt**: For password hashing.
- **jsonwebtoken**: For issuing and verifying JWTs.

## Project Structure

```
intro2backend/
├── backend/
│   └── src/
│       ├── app.js
│       ├── index.js
│       ├── config/
│       │   ├── constants.js
│       │   └── database.js
│       ├── controllers/
│       │   ├── admin.controller.js
│       │   ├── post.controller.js
│       │   └── user.controller.js
│       ├── middleware/
│       │   └── auth.middleware.js
│       ├── models/
│       │   ├── comment.model.js
│       │   ├── follow.model.js
│       │   ├── like.model.js
│       │   ├── post.model.js
│       │   └── user.model.js
│       └── routes/
│           ├── admin.route.js
│           ├── post.route.js
│           └── user.route.js
├── frontend/
│   ├── index.js           # Express page server (port 5000)
│   ├── package.json
│   ├── views/
│   │   ├── auth.ejs
│   │   ├── feed.ejs
│   │   ├── explore.ejs
│   │   ├── profile.ejs
│   │   ├── post.ejs
│   │   └── partials/nav.ejs
│   └── public/
│       ├── style.css
│       ├── api.js         # fetch wrapper (auth header + refresh retry)
│       ├── nav.js
│       ├── auth.js
│       ├── feed.js
│       ├── explore.js
│       ├── profile.js
│       └── post.js
└── package.json           # Owns all backend dependencies
```

- `backend/src/app.js`: Express app setup; mounts `/api/v1/users`, `/api/v1/posts`, and `/api/v1/admin` routers and enables CORS.
- `backend/src/index.js`: Entry point; connects to MongoDB and starts the server.
- `backend/src/config/`: Configuration files for constants and database.
- `backend/src/controllers/`: Business logic for posts, users, and admin operations.
- `backend/src/middleware/auth.middleware.js`: `verifyAccessToken` (validates Bearer JWT and loads the fresh user from DB) and `requireAdmin` (rejects non-admins with 403).
- `backend/src/models/`: Database schemas for posts and users.
- `backend/src/routes/`: API routes for posts, users, and admin.
- `frontend/index.js`: Serves the EJS pages and static assets on port 5000.
- `frontend/views/`: EJS templates for the auth (login/signup) page and the posts page.
- `frontend/public/`: Client-side CSS and plain JavaScript using `fetch`.

## API Endpoints

All social endpoints (except register/login/refresh/logout) require `Authorization: Bearer <accessToken>`.

### Auth & Profiles (`/api/v1/users`)

| Method | Path                    | Description |
| ------ | ----------------------- | ----------- |
| POST   | `/register`             | Register a new user. |
| POST   | `/login`                | Log in; returns `accessToken` + `refreshToken` + user. |
| POST   | `/logout`               | Stateless logout (client discards tokens). |
| POST   | `/refresh`              | Rotate both tokens using a refresh token. |
| GET    | `/me`                   | Current user's profile. |
| PATCH  | `/me`                   | Update `displayName`, `bio`, `avatarUrl`. |
| GET    | `/:username`            | Public profile (+ `isFollowing`, `isSelf`). |
| GET    | `/:username/posts`      | Posts by user (newest first). |
| POST   | `/:username/follow`     | Follow a user. |
| DELETE | `/:username/follow`     | Unfollow a user. |
| GET    | `/:username/followers`  | List followers. |
| GET    | `/:username/following`  | List following. |

### Posts & Engagement (`/api/v1/posts`)

| Method | Path                       | Description |
| ------ | -------------------------- | ----------- |
| POST   | `/`                        | Create a post (`content` <= 500 and/or `image` URL). |
| GET    | `/feed`                    | Home feed (self + followed), newest first. |
| GET    | `/`                        | Explore: latest posts. |
| GET    | `/:id`                     | Get a single post. |
| PATCH  | `/:id`                     | Update own post. |
| DELETE | `/:id`                     | Delete own post (admin can delete any). |
| POST   | `/:id/likes`               | Like a post (idempotent). |
| DELETE | `/:id/likes`               | Unlike a post. |
| GET    | `/:id/comments`            | List comments for a post. |
| POST   | `/:id/comments`            | Add a comment. |
| DELETE | `/:id/comments/:commentId` | Delete own comment (admin can delete any). |

### Admin (`/api/v1/admin`)

All admin routes require `Authorization: Bearer <accessToken>` and a user with `role === "admin"`.

| Method | Path            | Description |
| ------ | --------------- | ----------- |
| GET    | `/users`        | List all users (password excluded). |
| GET    | `/users/:id`    | Get a single user. |
| PATCH  | `/users/:id`    | Update user info (cannot change `role` or `password`). |
| DELETE | `/users/:id`    | Delete a user. |
| GET    | `/posts`        | List all posts (author populated). |
| GET    | `/posts/:id`    | Get a single post. |
| PATCH  | `/posts/:id`    | Update a post. |
| DELETE | `/posts/:id`    | Delete a post (+ its likes/comments). |

## Frontend Pages

| Page     | URL                  | Description |
| -------- | -------------------- | ----------- |
| Auth     | `/`                  | Combined login / signup page. |
| Feed     | `/feed`              | Home feed + post composer. |
| Explore  | `/explore`           | Latest posts from everyone. |
| Profile  | `/profile/:username` | Profile, follow button, user's posts, edit own profile. |
| Post     | `/post/:id`          | Single post with comments. |

Flow: log in or sign up → tokens stored in `localStorage` → redirected to `/feed` → logout clears tokens and returns to `/`.

## Getting Started

1. Create a `.env` file in the **repo root** (not inside `backend/`) with:
   ```
   PORT=4000
   MONGODB_URI=<your-mongodb-uri>
   JWT_ACCESS_SECRET=<secret>
   JWT_REFRESH_SECRET=<secret>
   JWT_ACCESS_EXPIRES_IN=15m
   JWT_REFRESH_EXPIRES_IN=7d
   ```
2. Install backend dependencies (from the repo root): `npm install`
3. Run the backend from the repo root: `npm start` (or `npm run dev`)
4. In a second terminal, install and run the frontend:
   ```bash
   cd frontend
   npm install
   npm start
   ```
5. Open http://localhost:5000 in your browser.

The frontend runs on **port 5000** and the backend API on **port 4000**. Port 5000 is used because port 3000 conflicted with Docker on some machines — change `PORT` in `frontend/index.js` if needed.

### Making a User an Admin

Since there is no public promote endpoint, update the user directly in MongoDB, e.g. set `role: "admin"` on their document. After their next login, their `accessToken`/middleware-loaded user will reflect the admin role.

## Notes & Known Quirks

- Always run commands from the repo root — `dotenv.config({ path: './.env' })` is CWD-relative.
- `MONGODB_URI` has no database name; `DB_NAME` in `config/constants.js` is defined but unused.
- `config/database.js` calls `process.exit(1)` on connection failure.
- Old `posts` documents (from the previous CRUD schema) are not migrated; the new Post model uses different fields.
- Social endpoints require a valid access token; the frontend retries once via `/api/v1/users/refresh` when a 401 is returned.
- No media upload service: post images are URL strings only.
- No tests, lint, typecheck, or CI exist in this repo.
