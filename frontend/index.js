import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = 5000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.render("auth");
});

app.get("/login", (req, res) => res.redirect("/"));
app.get("/register", (req, res) => res.redirect("/"));

app.get("/feed", (req, res) => {
  res.render("feed");
});

app.get("/explore", (req, res) => {
  res.render("explore");
});

app.get("/posts", (req, res) => res.redirect("/feed"));

app.get("/profile/:username", (req, res) => {
  res.render("profile", { username: req.params.username });
});

app.get("/post/:id", (req, res) => {
  res.render("post", { postId: req.params.id });
});

app.get("/messages", (req, res) => {
  res.render("messages", { peerUsername: "" });
});

app.get("/messages/:username", (req, res) => {
  res.render("messages", { peerUsername: req.params.username });
});

app.listen(PORT, () => {
  console.log(`Frontend running at http://localhost:${PORT}`);
});
