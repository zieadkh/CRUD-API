# Post API — Request Flow Chart

Source of truth: `backend/src/routes/post.route.js`,
`backend/src/controllers/post.controller.js`,
`backend/src/models/post.model.js`.

> Companion files: [Post API docs](./post.md) ·
> [Sequence diagrams](./post-sequence-diagram.md)

---

## How to read this chart

- The post router has **no middleware**. Each `router.route(...)` call goes straight to its
  controller, so there is no 401/403 layer.
- Every `4xx` below is produced inside a controller.
- Writes go through Mongoose directly; there are no hooks on the `Post` schema.
- Any throw — including `CastError` for a malformed `:id` — becomes `500`.

---

## Chart

```mermaid
flowchart TD
    A([Client calls /api/v1/posts/*]) --> B{Route + method}
    B -- "POST /create" --> C1[Read name, description, age]
    B -- "GET /getPosts" --> G1[(Post.find)]
    B -- "PATCH /update/:id" --> U1[Read req.body and req.params.id]
    B -- "DELETE /delete/:id" --> D1[(Post.findByIdAndDelete id)]

    C1 --> C2{name, description and age all truthy?}
    C2 -- No --> E400a[400 All fields are required]
    C2 -- Yes --> C3[(Post.create name, description, age)]
    C3 --> C4[201 message + post]

    U1 --> U2{req.body empty?}
    U2 -- Yes --> E400b[400 No Data provided for update]
    U2 -- No --> U3[(Post.findByIdAndUpdate id and body<br/>new true only)]
    U3 --> U4{Post found?}
    U4 -- No --> E404a[404 Post not found]
    U4 -- Yes --> U5[200 message + post]

    D1 --> D2{Post found?}
    D2 -- No --> E404b[404 Post not found]
    D2 -- Yes --> D3[200 Post was Deleted successfully]

    G1 --> G2[200 posts array]
    G2 --> Z([Response sent])
    C4 --> Z
    U5 --> Z
    D3 --> Z

    C3 -. ValidationError .-> E500[500 Internal Server ERROR]
    U3 -. CastError on bad id .-> E500
    D1 -. CastError on bad id .-> E500
    G1 -. query failure .-> E500
```

---

## Exit summary

| Exit | Condition | Produced in |
|---|---|---|
| `201` | `name`, `description` and `age` all truthy | `createPost` |
| `400` | Any of the three create fields missing or falsy — **including `age: 0`** | `createPost` |
| `400` | `PATCH` with an empty `req.body` | `updatePost` |
| `404` | `PATCH` or `DELETE` on a non-existent id | `updatePost`, `deletePost` |
| `500` | Schema `ValidationError` on create, `CastError` on a malformed id, or any DB failure | all four handlers |
| `200` | `GET /getPosts`, successful `PATCH`, successful `DELETE` | `getPosts`, `updatePost`, `deletePost` |

> **No 401 and no 403 appear in this chart.** Unlike `/api/v1/admin`, the post module has
> no authentication or role guard at all — the only rejection paths are 400, 404 and 500.
