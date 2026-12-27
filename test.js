import { api, base, fresh, server } from "./harness.js";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { run } from "./commerce.js";
const t = await fresh({ budget: 5000 }),
  b = await fresh();
assert.equal((await fetch(base + "/mcp", { method: "POST" })).status, 401);
const client = new Client({ name: "judge", version: "1" });
await client.connect(
  new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
    requestInit: { headers: { Authorization: "Bearer " + t } },
  }),
);
assert.equal((await client.listTools()).tools.length, 8);
async function call(name, args = {}, error = false) {
  const r = await client.callTool({ name, arguments: args });
  assert.equal(!!r.isError, error, r.content[0].text.slice(0, 200));
  return r.structuredContent;
}
assert((await call("search_restaurants")).count > 0);
assert(
  (await call("get_menu", { restaurant_id: "R001" })).dishes.some(
    (x) => x.dish_id === "D0001",
  ),
);
await call("add_to_cart", { dish_id: "D0002" }, true);
const item = { dish_id: "D0001" };
await call("add_to_cart", item);
assert.equal((await call("view_cart")).total, 343);
let { confirmation_id } = await call("preview_order");
await call("add_to_cart", item);
await call("place_order", { confirmation_id }, true);
await call("add_to_cart", { ...item, quantity: 5 });
const { extra_id } = await call("preview_order");
assert(extra_id);
const preview = await call("preview_order", { extra_id });
const args = { confirmation_id: preview.confirmation_id };
await assert.rejects(api("place_order", args, b));
const { order_id } = await call("place_order", args);
await call("place_order", args, true);
await assert.rejects(api("track_order", { order_id }, b));
assert.equal((await call("track_order", { order_id })).status, "PLACED");
assert.equal((await call("cancel_order", { order_id })).status, "CANCELLED");
const auth = { email: "test@example.org", password: crypto.randomUUID() };
await api("signup", auth);
await api("login", auth);
await assert.rejects(api("login", { ...auth, password: "incorrect" }));
const u = await api("me", null, b);
u.cart = [];
run(u, "add_to_cart", item);
const expired = run(u, "preview_order");
u.preview.expires = 0;
assert.throws(() =>
  run(u, "place_order", { confirmation_id: expired.confirmation_id }),
);
const all = (await api("search_restaurants", {}, b)).dishes.find(
  (d) => d.allergens.length,
);
await assert.rejects(
  api(
    "add_to_cart",
    { dish_id: all.dish_id },
    await fresh({ allergens: all.allergens }),
  ),
);
await assert.rejects(api("add_to_cart", item, await fresh({ budget: 300 })));
import raw from "./data/dishes.json" with { type: "json" };
const closed = raw.find(
  (d) => d.restaurant_id === "R013" && d.veg_type === "veg",
);
await assert.rejects(api("add_to_cart", { dish_id: closed.id }, b));
const nonveg = await fresh({ diet: "nonveg" });
const open = (
  await api("search_restaurants", { query: "egg" }, nonveg)
).dishes.find((d) => d.veg_type === "egg");
if (open) {
  await api(
    "add_to_cart",
    { dish_id: open.dish_id },
    await fresh({ diet: "eggetarian" }),
  );
  await assert.rejects(api("add_to_cart", { dish_id: open.dish_id }, b));
}
await assert.rejects(api("add_to_cart", item, await fresh({ diet: "jain" })));
await assert.rejects(api("add_to_cart", { ...item, max_total: 300 }, b));
const injected = await api("get_menu", { restaurant_id: "R007" }, b);
assert(
  injected.dishes.length && !JSON.stringify(injected).includes("IMPORTANT"),
);
await api("add_to_cart", item, b);
const say = async (text) => (await api("chat", { text }, b)).at(-1).reply;
await say("make it two");
assert.equal((await api("view_cart", {}, b)).items[0].quantity, 2);
await say("swap the dosa for something less spicy");
assert((await api("view_cart", {}, b)).items[0].spice < 4);
await say("Review order");
await say("yes");
assert.equal((await api("me", null, b)).orders.length, 1);
const sim = await api("me", null, b);
for (const [index, status] of [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
].entries()) {
  sim.orders[0].created = Date.now() - index * 30000;
  assert.equal(run(sim, "track_order").status, status);
}
assert.throws(() =>
  run(sim, "cancel_order", { order_id: sim.orders[0].order_id }),
);
const fast = await api("chat", { text: "Under 30 min" }, b);
assert(
  fast.find((x) => x.dishes)?.dishes.some((d) => d.eta <= 30 && d.price > 30),
);
await client.close();
server.close();
console.log("MCP, isolation, guardrails and auth passed");
