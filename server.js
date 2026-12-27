import express from "express";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { run, tools, profile, cities } from "./commerce.js";
import { chat } from "./agent.js";
import { z } from "zod";
const db = new DatabaseSync(process.env.DB || "twiggy.db");
db.exec(
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, hash TEXT, data TEXT); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,id TEXT,expires INTEGER)",
);
const rand = () => randomBytes(32).toString("hex"),
  digest = (s) => createHash("sha256").update(s).digest("hex"),
  derive = (pw, salt) =>
    promisify(scrypt)(pw, salt, 64, { N: 32768, maxmem: 67108864 });
const app = express();
app.use(express.json({ limit: "32kb" }));
app.use((req, res, next) => {
  if (
    req.headers.origin &&
    new URL(req.headers.origin).host !== req.headers.host
  )
    return res.sendStatus(403);
  res.set("Cache-Control", "no-store");
  next();
});
app.post(["/api/signup", "/api/login", "/api/eval/token"], async (req, res) => {
  let id = rand(),
    hash = null;
  if (req.path != "/api/eval/token") {
    const { email, password } = z
      .object({ email: z.email(), password: z.string().min(8).max(256) })
      .parse(req.body);
    id = email.toLowerCase();
    const old = db.prepare("SELECT hash FROM users WHERE id=?").get(id)?.hash;
    const salt = old?.split(":")[0] || rand(),
      buf = await derive(password, salt);
    if (req.path === "/api/login") {
      if (!old || !timingSafeEqual(buf, Buffer.from(old.split(":")[1], "hex")))
        return res.status(401).json({ error: "Invalid credentials" });
    } else hash = salt + ":" + buf.toString("hex");
  }
  if (req.path != "/api/login") {
    const data = {
      profile: profile.parse(req.body),
      orders: [],
      cart: [],
      history: [],
    };
    if (
      !db
        .prepare("INSERT OR IGNORE INTO users VALUES(?,?,?)")
        .run(id, hash, JSON.stringify(data)).changes
    )
      return res.status(409).json({ error: "Account exists" });
  }
  const token = rand();
  db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
    digest(token),
    id,
    Date.now() + 86400000,
  );
  res.json({ token });
});
app.use(["/api", "/mcp"], (req, res, next) => {
  const token = digest(
    req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1] || "",
  );
  const row = db
    .prepare("SELECT id FROM sessions WHERE token=? AND expires>?")
    .get(token, Date.now());
  if (!row)
    return res
      .status(401)
      .set("WWW-Authenticate", "Bearer")
      .json({ error: "Sign in again" });
  req.load = () =>
    JSON.parse(
      db.prepare("SELECT data FROM users WHERE id=?").get(row.id).data,
    );
  req.save = (u) =>
    db
      .prepare("UPDATE users SET data=? WHERE id=?")
      .run(JSON.stringify(u), row.id);
  req.call = (n, a) => {
    const u = req.load(),
      r = run(u, n, a);
    if (n === "preview_order" && req.originalUrl === "/api/chat")
      u.preview.chat = true;
    req.save(u);
    return r;
  };
  req.logout = () =>
    db.prepare("DELETE FROM sessions WHERE token=?").run(token);
  next();
});
app.post("/mcp", async (req, res) => {
  const server = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
  for (const [name, [description, inputSchema, outputSchema]] of Object.entries(
    tools,
  ))
    server.registerTool(
      name,
      { description, inputSchema, outputSchema },
      async (a) => {
        const r = req.call(name, a);
        return {
          content: [{ type: "text", text: JSON.stringify(r) }],
          structuredContent: r,
        };
      },
    );
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", (_, res) => res.sendStatus(405));
app.get("/api/me", (req, res) => {
  const u = req.load();
  for (const o of u.orders) run(u, "track_order", { order_id: o.order_id });
  res.json({
    ...u,
    cities,
    cart: run(u, "view_cart"),
    mode: process.env.GEMINI_API_KEY ? "Gemini" : "Offline",
  });
});
app.post("/api/logout", (req, res) => {
  req.logout();
  res.json({});
});
app.post("/api/profile", (req, res) => {
  const u = req.load();
  u.profile = profile.parse(req.body);
  u.cart = [];
  u.preview = null;
  u.history = [];
  req.save(u);
  res.json(u.profile);
});
app.post("/api/chat", async (req, res) => {
  const text = z.string().trim().min(1).max(1500).parse(req.body.text);
  res.type("application/x-ndjson");
  const send = (e) => res.write(JSON.stringify(e) + "\n");
  try {
    const reply = await chat(text, req.load, req.call, send);
    const u = req.load();
    u.history = [...u.history, { text, reply }].slice(-12);
    req.save(u);
    send({ reply });
  } catch (e) {
    send({ error: e.message });
  }
  res.end();
});
app.post("/api/:tool", (req, res) =>
  res.json(req.call(req.params.tool, req.body)),
);
app.use(express.static("dist"));
app.use((e, req, res, next) =>
  res
    .status(400)
    .json({ error: e instanceof z.ZodError ? e.issues[0].message : e.message }),
);
export const server = app.listen(Number(process.env.PORT ?? 3000));
