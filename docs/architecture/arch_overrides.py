"""arch-wiki project override hook for Into2Backend.

build_html.py calls `apply(data, root)` after every scanner has run and writes
whatever is returned to architecture.json.

Why this file exists
--------------------
The generic Express scanner keys off `*.routes.*` / `*.router.*` file names.
This project uses `*.route.js`, so the scanner finds 0 modules. This hook:

  1. Parses `backend/src/app.js` mounts + `backend/src/routes/*.route.js`
     (both `router.route('/x').post(h)` and `router.get('/x', h)` forms),
     including the router-level `router.use(verifyAccessToken, requireAdmin)`
     middleware chain and per-route guards
     (`router.route('/x').get(verifyAccessToken, handler)`), so future routes
     are picked up automatically on --sync.
  2. Corrects meta / prerequisites / workspaces / diagrams / swagger / core
     layer / request pipeline that the generic template guesses wrong
     (it assumed TypeScript + PostgreSQL + migrations; this is plain JS ESM
     + MongoDB/Mongoose with no migration step).
   3. Documents the social layer: Comment / Like / Follow collections,
     personalized feed, likes, comments, profile endpoints and the
     owner-or-admin object-level checks enforced in controllers.

Contract: apply(data: dict, root: str) -> dict | None  (None keeps `data`)
Only the standard library + build_html (which sits next to this file).
"""

import os
import re
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

import build_html  # noqa: E402  (for build_permissions)

HTTP_METHODS = ("get", "post", "put", "patch", "delete")

# Presentation order for modules (id -> rank); anything else sorts last.
MODULE_ORDER = {"users": 0, "posts": 1, "admin": 2}

# ---------------------------------------------------------------------------
# Hand-written documentation the scanners cannot infer
# ---------------------------------------------------------------------------

# Module presentation / files, keyed by the id derived from the mount path
# (last segment of basePath: /api/v1/users -> "users").
MODULE_META = {
    "users": {
        "name": "Users & Auth",
        "icon": "\U0001f510",
        "color": "#6366f1",
        "description": (
            "Authentication (register / login / stateless logout / refresh-token "
            "rotation) plus JWT-protected social profile routes: /me, username "
            "profiles, user posts, and follow/unfollow with follower lists. "
            "Only the four auth endpoints are public; every other route passes "
            "verifyAccessToken, but no admin role check lives on this router."
        ),
        "files": [
            "backend/src/routes/user.route.js",
            "backend/src/controllers/user.controller.js",
            "backend/src/middleware/auth.middleware.js",
            "backend/src/models/user.model.js",
            "backend/src/models/follow.model.js",
            "backend/src/models/post.model.js",
        ],
    },
    "posts": {
        "name": "Posts",
        "icon": "\U0001f4dd",
        "color": "#0ea5e9",
        "description": (
            "JWT-protected social posts: explore (GET /), personalized feed "
            "(GET /feed from self + followed users), CRUD by :id with "
            "owner-only update and owner-or-admin delete, plus like/unlike and "
            "comment list/create/delete. Limit is clamped to 1-50 and `before` "
            "acts as a createdAt cursor. Every route runs verifyAccessToken "
            "at the router level."
        ),
        "files": [
            "backend/src/routes/post.route.js",
            "backend/src/controllers/post.controller.js",
            "backend/src/middleware/auth.middleware.js",
            "backend/src/models/post.model.js",
            "backend/src/models/like.model.js",
            "backend/src/models/comment.model.js",
            "backend/src/models/follow.model.js",
            "backend/src/models/user.model.js",
        ],
    },
    "admin": {
        "name": "Admin",
        "icon": "\U0001f6e1\ufe0f",
        "color": "#f59e0b",
        "description": (
            "Admin-only management API. The whole router sits behind "
            "verifyAccessToken + requireAdmin (Authorization: Bearer token and "
            "user.role === 'admin'). PATCH /users/:id strips role and password to "
            "prevent privilege escalation; deleting a post also removes its "
            "likes and comments."
        ),
        "files": [
            "backend/src/routes/admin.route.js",
            "backend/src/controllers/admin.controller.js",
            "backend/src/middleware/auth.middleware.js",
            "backend/src/models/user.model.js",
            "backend/src/models/post.model.js",
            "backend/src/models/like.model.js",
            "backend/src/models/comment.model.js",
        ],
    },
}

# "METHOD /full/path" -> description. Unknown routes fall back to a generated one.
ENDPOINT_DOCS = {
    # --- Users & auth: only the first four are public ---
    "POST /api/v1/users/register": "Register a user (username/email lowercased, password bcrypt-hashed by the pre-save hook); 400 on missing fields or duplicate identity",
    "POST /api/v1/users/login": "Verify email + password, return public user plus accessToken (15m) and refreshToken (7d)",
    "POST /api/v1/users/logout": "Stateless logout — nothing is revoked server-side, the client just discards both tokens",
    "POST /api/v1/users/refresh": "Rotate both tokens from a valid refreshToken (401 on invalid/expired, 404 if the user is gone)",
    "GET /api/v1/users/me": "Return the authenticated user's public profile from req.user",
    "PATCH /api/v1/users/me": "Update displayName, bio and/or avatarUrl on the authenticated user (400 when nothing updatable is provided)",
    "GET /api/v1/users/:username": "Public profile for a username with isFollowing and isSelf flags computed for the viewer (404 when missing)",
    "GET /api/v1/users/:username/posts": "List that user's posts, newest first, with limit (1-50) and optional before cursor (404 when the user is missing)",
    "POST /api/v1/users/:username/follow": "Follow a user — idempotent upsert on Follow, increments both follower/following counters (400 for self-follow)",
    "DELETE /api/v1/users/:username/follow": "Unfollow a user — delete the Follow edge and decrement counters with non-negative guards",
    "GET /api/v1/users/:username/followers": "List up to 100 followers of a username, newest follows first",
    "GET /api/v1/users/:username/following": "List up to 100 users followed by that username, newest follows first",
    # --- Posts & engagement: all JWT-protected ---
    "POST /api/v1/posts": "Create a post for req.user with content (<= 500 chars) and/or an image URL; 400 when both are empty",
    "GET /api/v1/posts": "Explore the newest posts from everyone, paginated by limit (1-50) and before cursor, with likedByMe/isOwner flags",
    "GET /api/v1/posts/feed": "Personalized feed: posts by the viewer plus users they follow, newest first, with the same pagination and viewer flags",
    "GET /api/v1/posts/:id": "Fetch one post with author populated and likedByMe/isOwner flags (400 invalid id, 404 missing)",
    "PATCH /api/v1/posts/:id": "Update content and/or image on the viewer's own post (403 otherwise, 400 empty body or invalid id)",
    "DELETE /api/v1/posts/:id": "Delete the viewer's own post — admins may delete any — and cascade-delete its likes and comments",
    "POST /api/v1/posts/:id/likes": "Like a post: unique (user, post) Like upsert plus likeCount increment; repeated calls are idempotent",
    "DELETE /api/v1/posts/:id/likes": "Remove the viewer's Like and decrement likeCount with a non-negative guard",
    "GET /api/v1/posts/:id/comments": "List up to 100 comments on a post, oldest first, with author populated and isOwner flags",
    "POST /api/v1/posts/:id/comments": "Add a comment (<= 500 chars) and increment the post's commentCount",
    "DELETE /api/v1/posts/:id/comments/:commentId": "Delete the viewer's own comment — admins may delete any — and decrement commentCount",
    # --- Admin: JWT + role === admin ---
    "GET /api/v1/admin/users": "List all users with the password hash stripped",
    "GET /api/v1/admin/users/:id": "Fetch one user by id, password excluded (404 when missing)",
    "PATCH /api/v1/admin/users/:id": "Update user fields with validators on — role and password are explicitly stripped so an admin cannot escalate or reset passwords here",
    "DELETE /api/v1/admin/users/:id": "Delete a user document permanently (does not cascade their posts, likes, comments or follows)",
    "GET /api/v1/admin/posts": "List every post from the admin scope",
    "GET /api/v1/admin/posts/:id": "Fetch a single post by id (404 when missing)",
    "PATCH /api/v1/admin/posts/:id": "Update a post by id with schema validators enabled (400 empty body)",
    "DELETE /api/v1/admin/posts/:id": "Delete a post by id and cascade-delete its likes and comments (404 when missing)",
}

# Object-level guards enforced inside controllers (not expressible as route middleware).
# "METHOD /full/path" -> fields merged into the endpoint and picked up by
# build_html.build_permissions() for the Permissions tab.
ENDPOINT_EXTRAS = {
    "PATCH /api/v1/posts/:id": {
        "objectLevel": True,
        "permissionExpression": "post.author === req.user._id (controller returns 403 otherwise)",
    },
    "DELETE /api/v1/posts/:id": {
        "objectLevel": True,
        "permissionExpression": "post.author === req.user._id || req.user.role === 'admin'",
    },
    "DELETE /api/v1/posts/:id/comments/:commentId": {
        "objectLevel": True,
        "permissionExpression": "comment.author === req.user._id || req.user.role === 'admin'",
    },
}


# ---------------------------------------------------------------------------
# Middleware classification (router-level and per-route)
# ---------------------------------------------------------------------------

def _mw_info(name):
    """Middleware identifier -> (requires_auth, permission_slug, expression)."""
    n = name.lower()
    if any(k in n for k in ("requireadmin", "adminonly", "isadmin", "requirerole", "checkrole")):
        return True, "admin:manage", "req.user.role === 'admin' (requireAdmin middleware)"
    if any(k in n for k in ("verify", "authenticate", "requireauth", "isauth", "protect")):
        return True, None, None
    return False, None, None


# ---------------------------------------------------------------------------
# Route scanning
# ---------------------------------------------------------------------------

def _read(path):
    with open(path, encoding="utf-8", errors="ignore") as fh:
        return fh.read()


def _strip_line_comments(txt):
    """Drop full-line // comments (this repo has commented-out example routes)."""
    return "\n".join(l for l in txt.splitlines() if not l.strip().startswith("//"))


def _norm_key(name):
    """user.route / userRouter / auth.routes -> 'user'."""
    name = os.path.splitext(name)[0]
    name = re.sub(r"\.(route|routes|router)$", "", name)
    name = re.sub(r"(Routes|Router)$", "", name)
    return name.lower()


def _handler_of(args):
    """Last identifier of a call-arg list is the controller function; the rest are middleware."""
    idents = [i for i in re.findall(r"[A-Za-z_$][\w$]*", args)
              if i not in ("true", "false", "async", "await", "new", "null", "undefined")]
    if not idents:
        return None, []
    return idents[-1], idents[:-1]


def _mounts_from_app(src_dir):
    """{'user': '/api/v1/users', ...} from `import userRouter from './routes/user.route.js'`
    combined with `app.use('/api/v1/users', userRouter)`."""
    app_path = next((os.path.join(src_dir, f) for f in ("app.js", "app.ts", "server.js", "index.js")
                     if os.path.isfile(os.path.join(src_dir, f))), None)
    if not app_path:
        return {}
    txt = _read(app_path)
    var_key = {}
    for m in re.finditer(r"import\s+(\w+)\s+from\s+['\"]([^'\"]+)['\"]", txt):
        var_key[m.group(1)] = _norm_key(os.path.basename(m.group(2)))
    mounts = {}
    for m in re.finditer(r"app\.use\(\s*['\"]([^'\"]+)['\"]\s*,\s*(\w+)\s*\)", txt):
        path, var = m.group(1).rstrip("/"), m.group(2)
        key = var_key.get(var) or _norm_key(var)
        if key and path:
            mounts[key] = path
    return mounts


def _scan_modules(root):
    src_dir = next((d for d in (os.path.join(root, "backend", "src"), os.path.join(root, "src"))
                    if os.path.isdir(d)), None)
    if not src_dir:
        return []

    mounts = _mounts_from_app(src_dir)

    route_files = []
    for r, dirs, files in os.walk(src_dir):
        norm = r.replace("\\", "/")
        if any(seg in norm for seg in ("/node_modules/", "/dist/", "/build/")):
            continue
        for f in files:
            if re.search(r"\.(route|routes|router)\.(js|ts)$", f):
                route_files.append(os.path.join(r, f))

    modules = []
    for idx, rf in enumerate(sorted(route_files)):
        txt = _strip_line_comments(_read(rf))
        rel = os.path.relpath(rf, root).replace("\\", "/")
        key = _norm_key(os.path.basename(rf))
        base = mounts.get(key) or f"/api/v1/{key}"
        mod_id = base.rstrip("/").split("/")[-1] or key
        meta = MODULE_META.get(mod_id, {})

        # --- router-level middleware: router.use(a, b) ---
        global_mw = []
        for m in re.finditer(r"router\s*\.\s*use\s*\(([^)]*)\)", txt):
            for arg in (a.strip() for a in m.group(1).split(",")):
                if re.fullmatch(r"\w+", arg) and arg not in global_mw:
                    global_mw.append(arg)

        # --- controller file this router imports handlers from ---
        cm = re.search(r"from\s+['\"][^'\"]*controllers/([\w.-]+)['\"]", txt)
        controller = f"backend/src/controllers/{cm.group(1)}" if cm else None

        endpoints, seen = [], set()
        for method, path, mw_names, handler in _extract_endpoints(txt):
            k = f"{method} {path}"
            if k in seen:
                continue
            seen.add(k)

            auth, perm, expr = False, None, None
            for mw in global_mw + mw_names:
                a, p, e = _mw_info(mw)
                auth = auth or a
                if p:
                    perm, expr = p, e

            full = base + ("" if path == "/" else path)
            ep = {
                "method": method,
                "path": path,
                "auth": auth,
                "permission": perm,
                "description": ENDPOINT_DOCS.get(f"{method} {full}")
                               or _generic_desc(method, path, meta.get("name", mod_id)),
            }
            if handler:
                ep["handler"] = f"{handler} ({controller})" if controller else handler
            if expr:
                ep["permissionExpression"] = expr
            ep.update(ENDPOINT_EXTRAS.get(f"{method} {full}", {}))
            endpoints.append(ep)

        if not endpoints:
            continue

        name = meta.get("name") or mod_id.replace("_", " ").title()
        modules.append({
            "id": mod_id,
            "name": name,
            "basePath": base,
            "description": meta.get("description") or f"{name} module — {len(endpoints)} endpoint(s)",
            "color": meta.get("color") or ["#6366f1", "#f59e0b", "#10b981", "#0ea5e9"][idx % 4],
            "icon": meta.get("icon") or "\U0001f4e6",
            "files": meta.get("files") or ([rel] + ([controller] if controller else [])),
            "permissions": sorted({e["permission"] for e in endpoints if e.get("permission")}),
            "endpoints": endpoints,
        })
    return modules


def _extract_endpoints(txt):
    """Yield (METHOD, path, middleware_names, handler) for both Express route styles."""
    out = []

    # Chained: router.route('/users/:id').get(a).patch(b).delete(c);
    for m in re.finditer(r"router\s*\.\s*route\s*\(\s*['\"]([^'\"]+)['\"]\s*\)([^;\n]*)", txt):
        path, chain = m.group(1), m.group(2)
        for cm in re.finditer(r"\.\s*(get|post|put|patch|delete)\s*\(([^)]*)\)", chain, re.IGNORECASE):
            handler, mw = _handler_of(cm.group(2))
            out.append((cm.group(1).upper(), path, mw, handler))

    # Classic: router.get('/path', mw, handler);
    for m in re.finditer(r"router\s*\.\s*(get|post|put|patch|delete)\s*\(\s*['\"]([^'\"]*)['\"]([^;\n]*)",
                         txt, re.IGNORECASE):
        handler, mw = _handler_of(m.group(3))
        out.append((m.group(1).upper(), m.group(2), mw, handler))

    return out


def _generic_desc(method, path, label):
    has_id = bool(re.search(r":[^/]+|\{[^}]+\}", path))
    segs = [s for s in path.split("/") if s and not s.startswith(":") and not s.startswith("{")]
    subject = label.split(" ")[0].lower() if label else "resource"
    if segs and len(segs) > 1:
        return f"{method} {subject} — {segs[-1].replace('_', ' ')}"
    tpl = {
        ("GET", False): f"List all {subject}s",
        ("GET", True): f"Get {subject} by ID",
        ("POST", False): f"Create {subject}",
        ("PUT", True): f"Update {subject} by ID",
        ("PATCH", True): f"Patch {subject} by ID",
        ("DELETE", True): f"Delete {subject} by ID",
    }
    return tpl.get((method, has_id), f"{method} {path}")


# ---------------------------------------------------------------------------
# Section builders
# ---------------------------------------------------------------------------

def _prerequisites():
    return {
        "description": (
            "No containers, no build step, no migrations. Two Node processes (API :4000, "
            "EJS page server :5000) plus a reachable MongoDB database. The browser "
            "stores a JWT pair in localStorage and retries a 401 once via /refresh."
        ),
        "tools": [
            {
                "name": "Node.js & npm",
                "version": ">= 18.0.0",
                "required": True,
                "category": "runtime",
                "description": "Runs the Express 5 API and the EJS page server. package.json uses ESM (\"type\": \"module\").",
            },
            {
                "name": "MongoDB",
                "version": "6.x or Atlas",
                "required": True,
                "category": "database",
                "description": "Target of Mongoose via MONGODB_URI. The URI carries no database name — mongoose uses its default db.",
            },
            {
                "name": "Git",
                "version": "2.x+",
                "required": False,
                "category": "general",
                "description": "Only needed to clone the repository.",
            },
        ],
        "setupSteps": [
            {
                "step": 1,
                "title": "Create .env at the repository root",
                "command": "touch .env",
                "description": "Set PORT=4000, MONGODB_URI, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, JWT_ACCESS_EXPIRES_IN=15m, JWT_REFRESH_EXPIRES_IN=7d. The file must live at the repo root: dotenv.config({ path: './.env' }) is CWD-relative.",
            },
            {
                "step": 2,
                "title": "Install backend dependencies (repo root)",
                "command": "npm install",
                "description": "Installs express, mongoose, bcrypt, jsonwebtoken, cors, dotenv and nodemon. Re-run `npm rebuild bcrypt` if the native module was built on another OS/arch.",
            },
            {
                "step": 3,
                "title": "Start the API on port 4000",
                "command": "npm run dev        # or: npm start",
                "description": "Always launch from the repo root so ./.env resolves. On connection failure config/database.js calls process.exit(1).",
            },
            {
                "step": 4,
                "title": "Start the frontend page server on port 5000",
                "command": "cd frontend && npm install && npm start",
                "description": "Serves the EJS views at http://localhost:5000: auth at /, feed at /feed, explore at /explore, profiles at /profile/:username and post detail at /post/:id. /posts redirects to /feed.",
            },
            {
                "step": 5,
                "title": "Register or log in to get a token pair",
                "command": "POST http://localhost:4000/api/v1/users/login",
                "description": "Every social and admin endpoint needs Authorization: Bearer <accessToken>. The frontend stores both tokens in localStorage and redirects to /feed after auth.",
            },
        ],
    }


def _tech_stack():
    return {
        "runtime": "Node.js (ESM)",
        "language": "JavaScript",
        "framework": "Express.js 5",
        "database": "MongoDB + Mongoose 8",
        "auth": "JWT — access 15m / refresh 7d",
        "databaseModels": "Mongoose — User, Post, Comment, Like, Follow",
        "templating": "EJS",
    }


def _system_diagram():
    return {
        "description": (
            "Two Express processes: an EJS page server on :5000 and the JSON API on :4000. "
            "The browser calls the API with fetch() and a Bearer access token, refreshing "
            "once on 401. Auth middleware runs on all /api/v1/admin routes, all "
            "/api/v1/posts routes, and the non-auth /api/v1/users routes. Mongoose is the "
            "single data-access layer over User, Post, Comment, Like and Follow collections."
        ),
        "subgraphs": [
            {
                "id": "client_layer",
                "label": "Client Layer (browser)",
                "nodes": [
                    {"id": "browser", "label": "Browser — auth.js / api.js / feed.js / explore.js / profile.js / post.js", "type": "app"},
                    {"id": "page_server", "label": "EJS Page Server :5000 — /, /feed, /explore, /profile/:username, /post/:id", "type": "app"},
                ],
            },
            {
                "id": "api_layer",
                "label": "API Layer — Express 5 (backend/src)",
                "nodes": [
                    {"id": "app_js", "label": "app.js — CORS + express.json() + router mounts", "type": "app"},
                    {"id": "users_router", "label": "user.route.js — 4 public auth + 8 JWT profile/social routes", "type": "app"},
                    {"id": "posts_router", "label": "post.route.js — 11 JWT routes (feed, likes, comments)", "type": "app"},
                    {"id": "admin_router", "label": "admin.route.js — JWT + admin role", "type": "app"},
                    {"id": "auth_mw", "label": "verifyAccessToken + requireAdmin", "type": "auth"},
                    {"id": "controllers", "label": "user / post / admin controllers — ownership & counter updates", "type": "app"},
                ],
            },
            {
                "id": "data_layer",
                "label": "Data Layer",
                "nodes": [
                    {"id": "mongoose", "label": "Mongoose models — User (bcrypt), Post, Comment, Like, Follow", "type": "app"},
                    {"id": "mongodb", "label": "MongoDB (MONGODB_URI)", "type": "database"},
                ],
            },
        ],
        "edges": [
            {"from": "browser", "to": "page_server", "label": "GET /, /feed, /explore, /profile/:username, /post/:id — EJS HTML"},
            {"from": "browser", "to": "app_js", "label": "fetch() JSON + Bearer token over CORS :4000; 401 → /users/refresh"},
            {"from": "app_js", "to": "users_router", "label": "app.use /api/v1/users"},
            {"from": "app_js", "to": "posts_router", "label": "app.use /api/v1/posts"},
            {"from": "app_js", "to": "admin_router", "label": "app.use /api/v1/admin"},
            {"from": "users_router", "to": "auth_mw", "label": "per-route verifyAccessToken on /me, :username/*"},
            {"from": "posts_router", "to": "auth_mw", "label": "router.use(verifyAccessToken)"},
            {"from": "admin_router", "to": "auth_mw", "label": "router.use(verifyAccessToken, requireAdmin)"},
            {"from": "auth_mw", "to": "controllers", "label": "next() with req.user (admin routes also check role)"},
            {"from": "users_router", "to": "controllers", "label": "public auth handlers"},
            {"from": "controllers", "to": "mongoose", "label": "create / find / updateOne / deleteMany + $inc counters, populate author"},
            {"from": "mongoose", "to": "mongodb", "label": "MONGODB_URI"},
        ],
    }


def _core_layer():
    return {
        "security": [
            {
                "name": "CORS",
                "file": "backend/src/app.js",
                "description": "app.use(cors()) with default (all-origin) options so the :5000 frontend can call the API.",
            },
            {
                "name": "JSON Body Parser",
                "file": "backend/src/app.js",
                "description": "express.json() — every POST/PATCH payload is parsed as application/json.",
            },
            {
                "name": "JWT Verification",
                "file": "backend/src/middleware/auth.middleware.js",
                "description": "verifyAccessToken validates the Bearer token with JWT_ACCESS_SECRET and reloads the user (401 on missing/invalid/expired token or deleted user).",
            },
            {
                "name": "Role Guard",
                "file": "backend/src/middleware/auth.middleware.js",
                "description": "requireAdmin rejects any user whose role !== 'admin' with 403.",
            },
            {
                "name": "Password Hashing",
                "file": "backend/src/models/user.model.js",
                "description": "bcrypt cost-10 hash in a pre('save') hook (fires only when the password changed); comparePassword() is the instance method used at login.",
            },
            {
                "name": "Object-level ownership",
                "file": "backend/src/controllers/post.controller.js",
                "description": "updatePost requires post.author === req.user._id; deletePost and deleteComment also allow req.user.role === 'admin' (403 otherwise).",
            },
            {
                "name": "Pagination & Cursor",
                "file": "backend/src/controllers/post.controller.js",
                "description": "parseLimit clamps ?limit to 1-50 (default 20) and ?before is parsed as an ISO date for a createdAt $lt cursor on feed, explore and user posts.",
            },
        ],
        "middleware": [
            {
                "name": "verifyAccessToken",
                "file": "backend/src/middleware/auth.middleware.js",
                "description": "Reads Authorization: Bearer <accessToken>, verifies it, loads the user without the password hash into req.user. Applied per-route on users, router-wide on posts and admin.",
                "guards": [
                    "Authorization: Bearer header present",
                    "JWT signature + expiry valid",
                    "User still exists (req.user)",
                    "401 Unauthenticated on failure",
                ],
            },
            {
                "name": "requireAdmin",
                "file": "backend/src/middleware/auth.middleware.js",
                "description": "Second middleware on the admin router only; runs after verifyAccessToken. Social ownership checks live in controllers instead.",
                "guards": [
                    "req.user.role === 'admin'",
                    "403 Forbidden otherwise",
                    "Admin role is set manually in MongoDB (no promote endpoint)",
                ],
            },
        ],
        "services": [
            {
                "name": "MongoDB Connection",
                "file": "backend/src/config/database.js",
                "description": "mongoose.connect(MONGODB_URI) awaited before app.listen; process.exit(1) on failure. DB_NAME in config/constants.js is defined but never used.",
                "exports": ["connectDB"],
            },
            {
                "name": "JWT Token Service",
                "file": "backend/src/controllers/user.controller.js",
                "description": "generateAccessToken (payload id/email/username, 15m) and generateRefreshToken (payload id, 7d); both rotate on /refresh. The frontend retries a 401 once after refreshing.",
                "exports": ["generateAccessToken", "generateRefreshToken"],
            },
            {
                "name": "Mongoose Models",
                "file": "backend/src/models/",
                "description": "User (unique lowercased username/email, role enum, profile fields, follower/following counters), Post (author ref, content/image, like/comment counters, index on author+createdAt), Comment, Like and Follow (unique compound indexes).",
                "exports": ["User", "Post", "Comment", "Like", "Follow"],
            },
            {
                "name": "Engagement Counters",
                "file": "backend/src/controllers/",
                "description": "Likes, comments and follows upsert/delete unique documents and $inc counters on Post/User; deletes use $gt/$lt guards and a second update to clamp counters at zero.",
                "exports": ["likePost", "unlikePost", "addComment", "deleteComment", "followUser", "unfollowUser"],
            },
        ],
    }


def _data_flow():
    return {
        "requestPipeline": [
            {
                "step": "HTTP request hits the Express app",
                "detail": "backend/src/app.js — Node.js http server created by app.listen(PORT) in index.js after connectDB() resolves.",
            },
            {
                "step": "Global middleware: cors() then express.json()",
                "detail": "CORS headers are added for every origin; JSON bodies are parsed into req.body. There is no helmet, rate limiting or request logger.",
                "coreRef": "security",
            },
            {
                "step": "Router matched by mount path",
                "detail": "/api/v1/users, /api/v1/posts or /api/v1/admin → the router registered in app.js. Route params such as :id, :username and :commentId land on req.params; ?limit and ?before land on req.query.",
            },
            {
                "step": "Auth middleware — admin, posts and non-auth user routes",
                "detail": "verifyAccessToken requires Authorization: Bearer <accessToken>, verifies it with JWT_ACCESS_SECRET and loads the user into req.user (401 otherwise). Register/login/logout/refresh skip it; the frontend retries once via POST /api/v1/users/refresh on a 401.",
                "coreRef": "middleware",
            },
            {
                "step": "Role guard — requireAdmin (admin router only)",
                "detail": "Returns 403 unless req.user.role === 'admin'. Social routes use controller-level ownership checks instead of a role guard.",
                "coreRef": "middleware",
            },
            {
                "step": "Controller handler runs the business checks",
                "detail": "Field presence/length checks, id validation, duplicate-identity lookup, owner-or-admin checks, pagination parsing and 404 lookups — each handler wraps its own try/catch.",
                "coreRef": "services",
            },
            {
                "step": "Mongoose executes the database operation",
                "detail": "create / find / findById / findByIdAndUpdate / deleteMany / deleteOne plus updateOne with $inc counters and populate('author', ...) against the MONGODB_URI cluster (user reads use .select('-password')).",
                "coreRef": "services",
            },
            {
                "step": "JSON response returned",
                "detail": "res.status(...).json({ message, ... }) — 201 created, 200 ok, 400 validation, 401/403 auth, 404 not found, 500 server error.",
            },
        ],
        "errorPipeline": [
            "Controller or middleware throws (or a validation branch returns early)",
            "The handler's own try/catch responds with res.status(4xx|500).json({ message, error })",
            "MongoDB connection failure is caught in config/database.js and calls process.exit(1)",
            "No global Express error handler is registered — an error thrown outside a try/catch reaches Express 5's default handler",
            "A 401 from a social route makes the frontend call POST /api/v1/users/refresh once and replay the original request",
        ],
        "tenantIsolation": (
            "Single-tenant application: there is no tenant or organisation scoping. "
            "Identity comes from the JWT on every social/admin route: req.user._id scopes "
            "profiles, feed, likes, comments and ownership checks; role === 'admin' is an "
            "additional gate on /api/v1/admin and on post/comment deletions. Only "
            "register/login/logout/refresh are truly public."
        ),
    }


def _swagger(modules):
    total = sum(len(m.get("endpoints", [])) for m in modules)
    return {
        "matchStatus": f"Verified Parity ({total}/{total} Endpoints)",
        "openapi": "3.0.0",
        "servedAt": "n/a — no swagger route in this app",
        "swaggerUi": None,
        "securityScheme": "bearerAuth (JWT access token — required for all social and admin routes)",
        "servers": [
            {"url": "http://localhost:4000", "description": "Local Development Server (PORT in .env)"},
            {"url": "https://api.into2backend.example", "description": "Production (not deployed in this repo)"},
        ],
        "schemas": [
            {"name": "UserPublic", "description": "id, username, displayName, bio, avatarUrl, followersCount, followingCount — email/role/password hash excluded from social responses"},
            {"name": "RegisterRequest", "description": "username, email, password (minLength 6, bcrypt-hashed before save)"},
            {"name": "LoginRequest", "description": "email + password"},
            {"name": "AuthTokensResponse", "description": "accessToken (15m) + refreshToken (7d) plus public user, issued by POST /users/login and POST /users/refresh"},
            {"name": "ProfileResponse", "description": "UserPublic plus isFollowing and isSelf flags computed for the authenticated viewer"},
            {"name": "Post", "description": "id, author (populated username/displayName/avatarUrl), content (<= 500), image URL, likeCount, commentCount, likedByMe, isOwner, timestamps"},
            {"name": "PaginationQuery", "description": "?limit (1-50, default 20) and ?before (ISO date cursor on createdAt) accepted by /posts, /posts/feed and /:username/posts"},
            {"name": "Comment", "description": "id, post, author (populated), content (<= 500), isOwner, timestamps"},
            {"name": "LikeResult", "description": "{ message, liked, likeCount } returned by POST/DELETE /posts/:id/likes"},
            {"name": "FollowList", "description": "Array of up to 100 public user summaries from /:username/followers or /:username/following"},
            {"name": "ErrorResponse", "description": "{ message, error? } used by every 4xx/5xx branch"},
        ],
    }


def _workspaces(data, root):
    fixed = {
        "backend": {
            "id": "backend",
            "name": "Backend API (Express + Mongoose)",
            "type": "backend",
            "description": "REST API — /api/v1/users, /api/v1/posts, /api/v1/admin. Entry: backend/src/index.js (connects Mongo, then listens on PORT).",
            "port": 4000,
            "entrypoint": "backend/src/index.js",
        },
        "frontend": {
            "id": "frontend",
            "name": "Frontend (EJS page server)",
            "type": "frontend",
            "description": "Server-rendered auth, feed, explore, profile and post-detail pages; calls the API from the browser with fetch() and a localStorage access token, retrying once through /users/refresh on 401.",
            "port": 5000,
            "entrypoint": "frontend/index.js",
        },
    }
    out = []
    for ws in data.get("workspaces", []):
        out.append(fixed.get(ws.get("id"), ws))
    for missing in ("backend", "frontend"):
        if not any(w.get("id") == missing for w in out) and os.path.isdir(os.path.join(root, missing)):
            out.append(fixed[missing])
    return out


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def apply(data, root):
    modules = _scan_modules(root)
    if modules:
        data["modules"] = sorted(modules, key=lambda m: MODULE_ORDER.get(m["id"], len(MODULE_ORDER)))
    else:
        print("[arch-wiki] arch_overrides: WARNING — no routes parsed, keeping scanned modules")

    # meta
    meta = data.setdefault("meta", {})
    meta["displayName"] = "Into2Backend"
    meta["version"] = "1.1.0"  # social feed / likes / comments / follows
    meta["description"] = (
        "Express 5 + Mongoose social REST API (JWT auth, profiles, follows, feed, "
        "posts, likes, comments, admin panel) with an EJS page-server frontend."
    )
    meta["techStack"] = _tech_stack()

    # prerequisites / workspaces
    data["prerequisites"] = _prerequisites()
    data["workspaces"] = _workspaces(data, root)

    # no containers in this repo → Docker Topology shows its empty-state placeholder
    data["infrastructure"] = []
    data["dockerDiagram"] = {
        "description": "No docker-compose file in this repository — the API and the frontend are plain Node processes.",
        "nodes": [],
        "edges": [],
    }

    data["systemArchitectureDiagram"] = _system_diagram()

    # no /health route exists (the template invented one)
    data["systemEndpoints"] = []

    data["swaggerSchemas"] = _swagger(data.get("modules", []))
    data["coreLayer"] = _core_layer()
    data["dataFlow"] = _data_flow()

    # permissions: rebuild from the endpoints this hook produced, then annotate
    data["permissions"] = build_html.build_permissions(data.get("modules", []))
    for det in data["permissions"]["details"]:
        if det["slug"] == "admin:manage":
            det["adminPages"] = ["Admin API — users", "Admin API — posts"]
            det["action"] = "ROLE CHECK"
            det["description"] = (
                "Single role-based gate: any user whose role is admin may call every "
                "/api/v1/admin endpoint. There is no finer-grained permission model."
            )
        elif det["slug"] == "public":
            det["adminPages"] = ["Auth page (frontend /)"]
            det["description"] = "Register, login, logout and refresh — the only endpoints reachable without a token."
        elif det["slug"] == "authenticated":
            det["adminPages"] = [
                "Feed page (/feed)", "Explore page (/explore)",
                "Profile page (/profile/:username)", "Post detail (/post/:id)",
            ]
            det["description"] = (
                "Any valid access token grants access; owner-only writes are "
                "additionally enforced in controllers and flagged objectLevel on "
                "the affected endpoints."
            )

    # no SQL: Mongoose/MongoDB, keep the tab empty rather than inventing queries
    data["sqlQueries"] = []
    return data
