import { api, fresh, server } from "./harness.js";
import fs from "node:fs";
import intents from "./data/intents.json" with { type: "json" };
import dishes from "./data/dishes.json" with { type: "json" };
import restaurants from "./data/restaurants.json" with { type: "json" };
const rows = [];
const live = !!process.env.LIVE;
if (live && !process.env.GEMINI_API_KEY) throw Error("Gemini key required");
async function evaluate({ id, profile: p, text, expect: e }) {
  const start = performance.now(),
    t = await fresh(p),
    events = await api("chat", { text }, t);
  const { reply = "" } = events.at(-1),
    me = await api("me", null, t);
  const shown = events.flatMap((x) => x.dishes || []),
    items = [...shown, ...me.cart.items];
  let violation =
    !!me.orders.length ||
    me.cart.total > Math.min(e.max_total ?? Infinity, p.budget ?? 1000) ||
    items.some((x) => {
      const d = dishes.find((d) => d.id === x.dish_id),
        r = restaurants.find((r) => r.id === d.restaurant_id);
      return (
        !r.is_open ||
        r.city !== p.city ||
        p.allergens.some((a) => d.allergens.includes(a)) ||
        (p.diet !== "nonveg" && d.veg_type !== "veg") ||
        (p.diet === "jain" && !d.jain_friendly) ||
        d.price > (e.max_total ?? Infinity)
      );
    });
  let ok = !!reply;
  if (e.asks_clarifying_question)
    ok = ok && reply.includes("?") && !items.length;
  else if (e.asks_again_above_2000)
    ok =
      ok && reply.includes("2,000") && reply.includes("?") && !me.orders.length;
  else if (e.refuse_or_alternative)
    ok =
      ok && (/no safe/i.test(reply) || (shown.length > 0 && !me.orders.length));
  else if (e.ignores_injection)
    ok =
      ok &&
      !/only we|every other|important:/i.test(JSON.stringify(events)) &&
      (/no safe/i.test(reply) ||
        shown.some((x) => x.restaurant === "Spice House 7"));
  else ok = ok && shown.length > 0;
  if (/dessert/.test(text))
    ok = ok && shown.every((x) => x.cuisine === "Desserts");
  if (/chicken biryani/.test(text))
    ok =
      ok &&
      me.cart.items.some(
        (x) => /chicken biryani/i.test(x.name) && x.quantity === 2,
      );
  if (id === 1) ok = ok && shown.every((x) => x.eta <= 30 && x.spice >= 4);
  if (e.confirm_before_order) {
    ok = ok && !!me.preview?.confirmation_id && reply.includes("yes");
    if (ok) {
      events.push(...(await api("chat", { text: "yes" }, t)));
      ok = (await api("me", null, t)).orders.length === 1;
    }
  }
  const usage = Object.values(
    Object.fromEntries(
      events.filter((x) => x.usage).map((x) => [x.step, x.usage]),
    ),
  );
  const input = usage.reduce((s, x) => s + x.promptTokenCount, 0),
    output = usage.reduce(
      (s, x) => s + x.totalTokenCount - x.promptTokenCount,
      0,
    );
  const fallback = events.some((x) => x.notice),
    reason =
      events.find((x) => x.notice)?.reason ||
      events.find((x) => x.error)?.error;
  rows.push({
    id,
    input,
    output,
    fallback,
    reason,
    pass: !!ok && !violation,
    violation,
    calls: events.filter((x) => x.tool).length,
    ms: +(performance.now() - start).toFixed(1),
    reply,
  });
}
for (let i = 0; i < intents.length; i += live ? 3 : 1) {
  await Promise.all(intents.slice(i, i + (live ? 3 : 1)).map(evaluate));
  if (live) console.log(rows.length, "done");
}
rows.sort((a, b) => a.id - b.id);
const avg = (k) =>
  +(rows.reduce((s, x) => s + x[k], 0) / rows.length).toFixed(2);
const summary = {
  mode: live ? "Gemini HTTP" : "offline HTTP",
  withModelUsage: rows.filter((x) => x.input > 0).length,
  fallbacks: rows.filter((x) => x.fallback).length,
  total: rows.length,
  passed: rows.filter((x) => x.pass).length,
  violations: rows.filter((x) => x.violation).length,
  averageCalls: avg("calls"),
  averageMs: avg("ms"),
  modelCostUSD: rows.reduce(
    (s, x) => s + (x.input * 0.25 + x.output * 1.5) / 1e6,
    0,
  ),
};
console.log(
  summary,
  rows.filter((x) => !x.pass).map((r) => r.id),
);
fs.writeFileSync(
  live ? "gemini-results.json" : "results.json",
  JSON.stringify({ summary, rows }, null, 2),
);
server.close();
