import { DatabaseSync } from "node:sqlite";
import pg from "pg";
const url =
  process.env.DB === ":memory:"
    ? process.env.TEST_DATABASE_URL
    : process.env.DATABASE_URL || process.env.POSTGRES_URL;
const missing = process.env.VERCEL && !url && process.env.DB !== ":memory:";
const pool =
  url &&
  new pg.Pool({
    connectionString: url,
    max: 3,
    connectionTimeoutMillis: 8000,
    allowExitOnIdle: true,
  });
pool?.on?.("error", () => console.error("Database connection interrupted"));
const local =
  !pool && !missing ? new DatabaseSync(process.env.DB || "twiggy.db") : null;
const tables = pool
  ? ["twiggy_users", "twiggy_sessions"]
  : ["users", "sessions"];
const [users, sessions] = tables;
const schema =
  "CREATE TABLE IF NOT EXISTS " +
  users +
  "(id TEXT PRIMARY KEY, hash TEXT, data TEXT); CREATE TABLE IF NOT EXISTS " +
  sessions +
  "(token TEXT PRIMARY KEY,id TEXT,expires BIGINT)";
let ready;
async function query(sql, ...params) {
  if (missing)
    throw Error("Connect PostgreSQL in Vercel and redeploy with DATABASE_URL.");
  if (local) {
    ready ??= (local.exec(schema), true);
    return local.prepare(sql).all(...params);
  }
  try {
    ready ??= pool.query(schema);
    await ready;
    let n = 0;
    return (
      await pool.query(
        sql.replaceAll("?", () => "$" + ++n),
        params,
      )
    ).rows;
  } catch (e) {
    ready = null;
    console.error("Database query failed", e.code);
    throw Error("Database unavailable. Check the PostgreSQL connection.");
  }
}
export const store = {
  async hash(id) {
    return (await query("SELECT hash FROM " + users + " WHERE id=?", id))[0]
      ?.hash;
  },
  async create(id, hash, data) {
    return (
      await query(
        "INSERT INTO " +
          users +
          " VALUES(?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id",
        id,
        hash,
        JSON.stringify(data),
      )
    ).length;
  },
  session(token, id) {
    return query(
      "INSERT INTO " + sessions + " VALUES(?,?,?)",
      token,
      id,
      Date.now() + 86400000,
    );
  },
  logout(token) {
    return query("DELETE FROM " + sessions + " WHERE token=?", token);
  },
  async find(token) {
    return (
      await query(
        "SELECT u.id,u.data FROM " +
          sessions +
          " s JOIN " +
          users +
          " u ON u.id=s.id WHERE s.token=? AND s.expires>?",
        token,
        Date.now(),
      )
    )[0];
  },
  async save(row, u) {
    const next = JSON.stringify(u);
    if (next === row.data) return;
    const changed = await query(
      "UPDATE " + users + " SET data=? WHERE id=? AND data=? RETURNING id",
      next,
      row.id,
      row.data,
    );
    if (!changed.length)
      throw Error("Your cart or account changed. Refresh and retry.");
    row.data = next;
  },
};
