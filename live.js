import { chat } from "./agent.js";
import { run, profile } from "./commerce.js";
const u = { cart: [], orders: [], profile: profile.parse({}), history: [] };
console.log(
  await chat(
    "Find me dosas under 400",
    () => u,
    (n, a) => run(u, n, a),
    (e) => {
      if (e.tool || e.notice) console.log(e.tool || e.notice);
    },
  ),
);
