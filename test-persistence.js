import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
if (!process.env.TEST_DATABASE_URL)
  throw Error("Set TEST_DATABASE_URL to a disposable PostgreSQL URL");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.VERCEL = "1";
delete process.env.DB;
if (!process.argv[2]) {
  const invoke = (step, token = "") =>
    execFileSync(process.execPath, [import.meta.filename, step], {
      encoding: "utf8",
      env: { ...process.env, TEST_TOKEN: token },
    }).trim();
  const token = invoke("create");
  assert(token);
  invoke("check", token);
  console.log("Cart and bearer session survived a cold start");
} else {
  const { default: app } = await import("./api/handler.js");
  const server = app.listen(0);
  let token = process.env.TEST_TOKEN;
  async function post(path, body) {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      },
    );
    assert.equal(response.status, 200);
    return response.json();
  }
  try {
    if (process.argv[2] === "create") {
      token = (await post("eval/token", {})).token;
      await post("add_to_cart", { dish_id: "D0001" });
      process.stdout.write(token);
    } else {
      assert.equal((await post("view_cart", {})).total, 343);
      const { confirmation_id } = await post("preview_order", {});
      const attempts = await Promise.allSettled([
        post("place_order", { confirmation_id }),
        post("place_order", { confirmation_id }),
      ]);
      assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1);
    }
  } finally {
    server.close();
  }
}
