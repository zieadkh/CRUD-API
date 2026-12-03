# Post API — Documentation

Derived directly from the current source:

| File | Role |
|---|---|
| `backend/src/routes/post.route.js` | Mounts `/api/v1/posts` |
| `backend/src/controllers/post.controller.js` | 4 handlers (create, read, update, delete) |
| `backend/src/models/post.model.js` | `Post` schema (`name`, `description`, `age`) |

Mounted in `backend/src/app.js` as:

```js
app.use("/api/v1/posts", postRouter);
```

> **No auth middleware on this router.** All four post endpoints are public — unauthenticated
> clients can create, list, edit and delete any post.

## Diagrams

| File | Contains |
|---|---|
| [post-flowchart.md](./post-flowchart.md) | Request flow chart — route dispatch and every branch |
| [post-sequence-diagram.md](./post-sequence-diagram.md) | Sequence diagrams — create, update, read/delete |

---

## 1. Endpoints

Paths are relative to `/api/v1/posts`. Note the action verbs in the paths — this router is
not REST-nested.

| Method | Path | Handler | Success | Notes |
|---|---|---|---|---|
| `POST` | `/create` | `createPost` | `201 { message, post }` | Validates all three fields |
| `GET` | `/getPosts` | `getPosts` | `200` array of posts | No pagination, returns whole collection |
| `PATCH` | `/update/:id` | `updatePost` | `200 { message, post }` | Empty body → `400` |
| `DELETE` | `/delete/:id` | `deletePost` | `200 { message }` | Hard delete |

## 2. Schema

```js
const postSchema = new Schema({
  name:        { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  age:         { type: Number, required: true, min: 1, max: 150 },
}, { timestamps: true });
```

`createdAt` and `updatedAt` are added automatically.

## 3. Create

```js
const { name, description, age } = req.body;
if (!name || !description || !age) {
  return res.status(400).json({ message: "All fields are required" });
}
const post = await Post.create({ name, description, age });
```

> **`age: 0` is rejected**, even though the schema allows any number from 1 to 150. The
> guard uses a falsy check (`!age`), so `0` fails the field-presence test and returns
> `400 All fields are required` before validation ever runs. The schema's own `min: 1`
> would also reject it, but with a different error path.

## 4. Update

```js
if (Object.keys(req.body).length === 0) {
  return res.status(400).json({ message: "No Data provided for update" });
}
const post = await Post.findByIdAndUpdate(req.params.id, req.body, { new: true });
```

> **This is the key difference from `PATCH /api/v1/admin/posts/:id`:** there is no
> `runValidators: true` here. The post schema's `required` and `min`/`max` constraints are
> **not enforced on update**, so a request can set `age` to `999` or blank out `name`.
> The admin variant passes `runValidators: true` and does reject those.

There is also no field whitelist — `req.body` is passed straight through. Mongoose's
default strict mode silently drops keys that are not in the schema, so unknown fields are
ignored rather than written, but nothing in the controller filters them.

## 5. Read and delete

```js
// GET /getPosts — no filter, no pagination, no projection
const posts = await Post.find();

// DELETE /delete/:id
const deleted = await Post.findByIdAndDelete(req.params.id);
if (!deleted) return res.status(404).json({ message: "Post not found" });
```

`getPosts` returns every document with all fields. `deletePost` is a hard delete — no
soft-delete flag, no cascade to any other collection.

## 6. Status codes actually returned

| Code | Produced by |
|---|---|
| `200` | `getPosts`, `updatePost`, `deletePost` |
| `201` | `createPost` |
| `400` | `createPost` (missing/falsy field), `updatePost` (empty body) |
| `404` | `updatePost`, `deletePost` (id does not exist) |
| `500` | Catch-all `try/catch` in all four handlers |

> A malformed `:id` (for example `/update/abc`) throws a Mongoose `CastError`, which every
> handler catches and returns as **500**, not 400.

## 7. Security notes

| Property | Current behaviour |
|---|---|
| Authentication | None — router has no middleware |
| Ownership check | None — any caller can edit or delete any post by id |
| Authorization | None — no role check, unlike `/api/v1/admin/posts` |
| Mass assignment | `req.body` is passed directly to `findByIdAndUpdate`; strict mode drops unknown keys, so only schema paths are written |
| Validation on update | `runValidators` is off, so schema rules are bypassed on `PATCH` |
| Pagination | None — `find()` returns the entire collection |
| Rate limiting | None |
| Audit logging | None |
| Error leakage | Low — the `catch` blocks return `{ message, error }`, but a standard `Error` serialises to `{}`, so no stack trace reaches the client |

The `admin` module re-implements the same two write operations **with** validation and a
role guard, so `/api/v1/admin/posts/:id` is the safer path for anything but local testing.
