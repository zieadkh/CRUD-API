# Post API — Sequence Diagrams

Source of truth: `backend/src/routes/post.route.js`,
`backend/src/controllers/post.controller.js`,
`backend/src/models/post.model.js`.

> Companion files: [Post API docs](./post.md) ·
> [Request flow chart](./post-flowchart.md)

---

## Diagram 1 — `POST /api/v1/posts/create`

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant R as post.route.js
    participant Ctrl as createPost
    participant Model as Post model
    participant DB as MongoDB (Mongoose)

    Client->>R: POST /api/v1/posts/create<br/>body { name, description, age }
    Note over R: public route — no auth middleware
    R->>Ctrl: createPost(req, res)
    Ctrl->>Ctrl: destructure name, description, age

    alt any of the three is falsy
        Ctrl-->>Client: 400 { message: "All fields are required" }
    else all three truthy
        Ctrl->>Model: Post.create({ name, description, age })
        Model->>Model: validate — required name and description, age between 1 and 150
        Model->>DB: insert document
        DB-->>Model: saved document with createdAt and updatedAt
        Model-->>Ctrl: post
        Ctrl-->>Client: 201 { message: "Post is created successfully", post }
    end

    Note over Ctrl,Client: the falsy guard rejects age 0 before schema validation runs,<br/>so 400 comes back instead of a ValidationError
```

---

## Diagram 2 — `PATCH /api/v1/posts/update/:id`

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant R as post.route.js
    participant Ctrl as updatePost
    participant DB as MongoDB (Mongoose)

    Client->>R: PATCH /api/v1/posts/update/:id<br/>body { name?, description?, age? }
    R->>Ctrl: updatePost(req, res)

    alt req.body is empty
        Ctrl-->>Client: 400 { message: "No Data provided for update" }
    else body contains at least one key
        Ctrl->>DB: Post.findByIdAndUpdate(id, req.body, { new: true })
        Note over Ctrl,DB: runValidators is NOT set — schema rules are skipped on update
        DB-->>Ctrl: post | null

        alt id not found
            Ctrl-->>Client: 404 { message: "Post not found" }
        else updated
            Ctrl-->>Client: 200 { message: "Post updated successfully", post }
        end
    end

    Note over Ctrl,Client: unexpected throw such as CastError on a malformed id →<br/>500 { message: "Internal Server ERROR", error }
```

---

## Diagram 3 — `GET /api/v1/posts/getPosts` and `DELETE /api/v1/posts/delete/:id`

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant R as post.route.js
    participant Ctrl as post.controller
    participant DB as MongoDB (Mongoose)

    Client->>R: GET /api/v1/posts/getPosts
    R->>Ctrl: getPosts(req, res)
    Ctrl->>DB: Post.find()
    DB-->>Ctrl: documents[]
    Ctrl-->>Client: 200 documents[]

    Client->>R: DELETE /api/v1/posts/delete/:id
    R->>Ctrl: deletePost(req, res)
    Ctrl->>DB: Post.findByIdAndDelete(req.params.id)
    DB-->>Ctrl: deleted document | null

    alt id not found
        Ctrl-->>Client: 404 { message: "Post not found" }
    else deleted
        Ctrl-->>Client: 200 { message: "Post was Deleted successfully" }
    end

    Note over Ctrl,Client: DELETE is a hard delete — no soft-delete flag and no cascade,<br/>and an already-missing document answers 404
```

---

## Notes shared by all three diagrams

- **No middleware runs** on `/api/v1/posts` — no authentication, no ownership check, no
  role guard. The controllers are the only gate.
- **`findByIdAndUpdate` here omits `runValidators: true`**, so `PATCH` silently accepts
  `age: 999` or an empty `name`, which `POST /create` would reject. The admin equivalent
  (`PATCH /api/v1/admin/posts/:id`) does pass `runValidators: true`.
- **`req.body` is passed through unfiltered** to the update, unlike the admin user route
  which explicitly strips sensitive keys.
- **`getPosts` has no pagination or projection** — the whole collection is serialised on
  every call.
