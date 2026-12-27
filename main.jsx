import React, { useState as state, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Soup,
  MapPin,
  UserRound,
  ShoppingBag,
  History,
  ArrowUp,
  Plus,
  Minus,
  Star,
  Sparkles,
  Clock3,
  Flame,
  Leaf,
  X,
  ChevronDown,
  Utensils,
  Cookie,
  ArrowRight,
} from "lucide-react";
import "./style.css";
let token = localStorage.twiggy;
const request = (path, body) =>
  fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
async function api(path, body) {
  const r = await request(path, body),
    data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
const photo = (d) =>
  "/" +
  ({
    Healthy: "healthy",
    Desserts: "dessert",
    Chinese: "chinese",
    Biryani: "biryani",
    Seafood: "rice",
    "South Indian": "rice",
  }[d.cuisine] || "indian") +
  ".jpg";
function App() {
  const [me, set] = state(),
    [panel, open] = state(""),
    [items, show] = state([]),
    [log, write] = state([]),
    [busy, wait] = state(false),
    [err, error] = state(""),
    [title, label] = state("Genie’s picks"),
    [query, type] = state("");
  const end = useRef(),
    flow = useRef();
  const [browse, filter] = state(null);
  async function explore(args = {}, offset = 0) {
    const result = await api("search_restaurants", { ...args, offset });
    filter({ args, count: result.count });
    show(offset ? [...items, ...result.dishes] : result.dishes);
    label("Explore dishes");
    if (!offset) flow.current.scrollTop = 0;
  }
  const refresh = async () => {
    const m = await api("me");
    set(m);
    return m;
  };
  async function init() {
    let m;
    try {
      if (token) m = await refresh();
    } catch {
      token = null;
    }
    if (!m) {
      token = localStorage.twiggy = (await api("eval/token", {})).token;
      m = await refresh();
    }
    filter(null);
    write(m.history);
    const rows = (await api("search_restaurants", {})).dishes;
    show(
      rows
        .filter((d, i) => rows.findIndex((o) => photo(o) === photo(d)) === i)
        .slice(0, 3),
    );
    label("Genie’s picks");
  }
  useEffect(() => {
    init().catch((e) => error(e.message));
    const timer = setInterval(() => {
      if (token) refresh().catch(() => {});
    }, 8000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (log.length && !browse)
      end.current?.scrollIntoView({ block: "nearest" });
  }, [log]);
  async function action(fn) {
    error("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      error(e.message);
    }
  }
  function ask(text) {
    if (!text.trim() || busy) return;
    open("");
    type("");
    wait(true);
    show([]);
    filter(null);
    const msg = { text, trace: [], reply: "" };
    const update = () => write([...log, { ...msg }]);
    update();
    action(async () => {
      const r = await request("chat", { text });
      let buf = "";
      for await (const chunk of r.body.pipeThrough(new TextDecoderStream())) {
        buf += chunk;
        const lines = buf.split("\n");
        buf = lines.pop();
        for (const line of lines) {
          const e = JSON.parse(line);
          if (e.error) msg.reply = e.error;
          if (e.tool || e.notice) msg.trace.push(e.notice || e.tool);
          if (e.delta) msg.reply += e.delta;
          if (e.reply) msg.reply = e.reply;
          if (e.dishes) {
            show(e.dishes);
            label("Matches for you");
          }
          update();
        }
      }
    }).finally(() => wait(false));
  }
  if (!me) return <center>{err || "Finding your table…"}</center>;
  const { profile: p, cart, preview } = me;
  function change(d, q) {
    action(async () => {
      await api("add_to_cart", {
        dish_id: d.dish_id,
        quantity: q,
        absolute: true,
      });
    });
  }
  const review = preview?.chat && preview.expires > Date.now();
  const basket = (
    <aside>
      <h2>
        <ShoppingBag /> Your cart{" "}
        <small>{cart.items.reduce((n, i) => n + i.quantity, 0)}</small>
      </h2>
      {!cart.items.length ? (
        <center>
          <div className="bag">
            <ShoppingBag size={44} strokeWidth={1.3} />
            <Sparkles size={20} />
          </div>
          <h3>Your cart is empty</h3>Find a favourite and add it here.
        </center>
      ) : (
        <>
          {cart.items.map((d) => (
            <section key={d.dish_id}>
              <strong>{d.name}</strong>
              <p>
                {d.restaurant} · {d.eta} min
              </p>
              <div className="row">
                <button onClick={() => change(d, d.quantity - 1)}>
                  <Minus />
                </button>
                {d.quantity}
                <button onClick={() => change(d, d.quantity + 1)}>
                  <Plus />
                </button>
                <b>₹{d.quantity * d.price}</b>
              </div>
            </section>
          ))}
          <h3 className="row">
            Total <b>₹{cart.total}</b>
          </h3>
          <p>
            {p.address}, {p.city}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              ask(
                !review
                  ? "Review order"
                  : preview.requires_extra
                    ? "Approve amount"
                    : "Yes",
              )
            }
          >
            {!review
              ? "Review order"
              : preview.requires_extra
                ? "Approve above ₹2,000"
                : "Confirm ₹" + cart.total}
            <ArrowRight />
          </button>
        </>
      )}
      <footer>
        <Leaf /> {p.diet} · ₹{p.budget} budget{" "}
        <button onClick={() => open("Profile")}>Edit</button>
      </footer>
    </aside>
  );
  return (
    <>
      <header>
        <div className="brand">
          <i>
            <Soup />
          </i>
          Twiggy <em>Genie</em>
        </div>
        <button className="location" onClick={() => open("Profile")}>
          <MapPin />
          {p.city}
          <ChevronDown />
        </button>
        <nav>
          <button onClick={() => open("Orders")}>
            <History />
            <span>Orders</span>
          </button>
          <button className="mobile" onClick={() => open("Cart")}>
            <ShoppingBag />
            {cart.items.length}
          </button>
          <button
            title="Profile and sign in"
            className="user"
            aria-label="Profile"
            onClick={() => open("Profile")}
          >
            <UserRound />
          </button>
        </nav>
      </header>
      <main>
        <article>
          <div className="flow" ref={flow}>
            {!log.length && !browse ? (
              <>
                <div className="kicker">
                  <Sparkles /> YOUR FOOD CONCIERGE
                </div>
                <h1>
                  What are you <em>craving?</em>
                </h1>
                <p>
                  Tell me your mood, budget or favourite dish. I’ll find a
                  match.
                </p>
                <div className="chips">
                  {[
                    [Flame, "Something spicy"],
                    [Clock3, "Under 30 min"],
                    [Utensils, "Lunch under ₹300"],
                    [Cookie, "Dessert"],
                  ].map(([Icon, t]) => (
                    <button key={t} onClick={() => ask(t)}>
                      <Icon />
                      {t}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              !browse &&
              log.map((m, i) => (
                <div className="exchange" key={i}>
                  <div className="bubble">{m.text}</div>
                  <strong>
                    <Sparkles /> Genie
                  </strong>
                  <p>{m.trace?.join(" → ")}</p>
                  {m.reply || "Thinking…"}
                </div>
              ))
            )}
            {browse && (
              <>
                <button onClick={() => action(init)}>← Back to Genie</button>
                <form
                  className="filters"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const a = Object.fromEntries(new FormData(e.target));
                    for (const k in a)
                      if (!a[k]) delete a[k];
                      else if (!["query", "cuisine", "diet"].includes(k))
                        a[k] = Number(a[k]);
                    action(() => explore(a));
                  }}
                >
                  <input placeholder="Dish or restaurant" name="query" />
                  <input placeholder="Cuisine" name="cuisine" />
                  <select name="diet">
                    <option value="">My diet</option>
                    {["veg", "eggetarian", "jain", "nonveg"].map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                  <input
                    name="max_price"
                    type="number"
                    min="1"
                    placeholder="Max ₹"
                  />
                  <input
                    name="max_eta"
                    type="number"
                    min="1"
                    placeholder="Max minutes"
                  />
                  <input
                    name="min_rating"
                    type="number"
                    step=".1"
                    min="0"
                    max="5"
                    placeholder="Min rating"
                  />
                  <button className="primary">Search</button>
                </form>
                <p>{browse.count} dishes</p>
              </>
            )}
            {items.length > 0 && (
              <>
                <h2>
                  {title}
                  {!browse && (
                    <button onClick={() => action(() => explore())}>
                      Browse all <ArrowRight />
                    </button>
                  )}
                </h2>
                <div className="cards">
                  {items.map((d) => (
                    <div className="card" key={d.dish_id}>
                      <div
                        className="photo"
                        style={{ backgroundImage: "url(" + photo(d) + ")" }}
                      >
                        <small>
                          <Star size={12} fill="currentColor" />
                          {d.rating}
                        </small>
                      </div>
                      <div className="details">
                        <button
                          className="restaurant"
                          onClick={() =>
                            action(async () => {
                              filter(null);
                              flow.current.scrollTop = 0;
                              show(
                                (
                                  await api("get_menu", {
                                    restaurant_id: d.restaurant_id,
                                  })
                                ).dishes,
                              );
                              label(d.restaurant);
                            })
                          }
                        >
                          {d.restaurant} ↗
                        </button>
                        <strong>{d.name}</strong>
                        <p>
                          {d.cuisine} · {d.eta} min
                        </p>
                        <div className="row">
                          ₹{d.price}
                          <button
                            aria-label={"Add " + d.name}
                            onClick={() =>
                              change(
                                d,
                                (cart.items.find((i) => i.dish_id === d.dish_id)
                                  ?.quantity || 0) + 1,
                              )
                            }
                          >
                            <Plus />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {browse && items.length < browse.count && (
              <button
                onClick={() => action(() => explore(browse.args, items.length))}
              >
                Load more
              </button>
            )}
            <div ref={end} />
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              ask(query);
            }}
          >
            <Sparkles />
            <input
              aria-label="Message Genie"
              value={query}
              onChange={(e) => type(e.target.value)}
              placeholder="Ask Genie for anything delicious…"
            />
            <button disabled={busy} aria-label="Send">
              <ArrowUp />
            </button>
          </form>
        </article>
        <div className="desktop">{basket}</div>
      </main>
      {panel && (
        <div className="overlay" onClick={() => open("")}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button className="close" onClick={() => open("")}>
              <X />
            </button>
            {panel === "Cart" ? (
              basket
            ) : (
              <>
                <h2>{panel}</h2>
                {panel === "Orders" ? (
                  me.orders.length ? (
                    me.orders.map((o) => (
                      <section key={o.order_id}>
                        {o.items
                          .map((i) => i.quantity + " × " + i.name)
                          .join(", ")}{" "}
                        · ₹{o.total}
                        <p>{o.status}</p>
                        {["PLACED", "ACCEPTED"].includes(o.status) && (
                          <button
                            onClick={() =>
                              action(() =>
                                api("cancel_order", { order_id: o.order_id }),
                              )
                            }
                          >
                            Cancel order
                          </button>
                        )}
                      </section>
                    ))
                  ) : (
                    "No orders yet."
                  )
                ) : (
                  <form
                    key={panel}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = Object.fromEntries(new FormData(e.target));
                      action(async () => {
                        if (panel === "Profile") {
                          data.budget = +data.budget;
                          data.allergens = data.allergens
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          for (const k of ["lat", "lng"])
                            if (data[k]) data[k] = +data[k];
                            else delete data[k];
                          await api("profile", data);
                        } else
                          token = localStorage.twiggy = (
                            await api(
                              panel === "Sign in" ? "login" : "signup",
                              data,
                            )
                          ).token;
                        await init();
                        open("");
                      });
                    }}
                  >
                    {panel === "Profile" ? (
                      <>
                        {Object.entries({
                          city: me.cities,
                          diet: ["veg", "nonveg", "jain", "eggetarian"],
                        }).map(([k, v]) => (
                          <label key={k}>
                            {k}
                            <select name={k} defaultValue={p[k]}>
                              {v.map((x) => (
                                <option key={x}>{x}</option>
                              ))}
                            </select>
                          </label>
                        ))}
                        {["address", "budget", "allergens", "lat", "lng"].map(
                          (k) => (
                            <label key={k}>
                              {k === "allergens"
                                ? "Allergens (comma separated)"
                                : k}
                              <input
                                name={k}
                                defaultValue={p[k]}
                                placeholder={
                                  k === "lat" || k === "lng"
                                    ? "Optional coordinate"
                                    : ""
                                }
                              />
                            </label>
                          ),
                        )}
                        <p>Saving resets the cart and chat.</p>
                        <button className="primary">Save profile</button>
                        <button
                          type="button"
                          onClick={() =>
                            navigator.clipboard
                              .writeText(token)
                              .catch(() => error("Clipboard unavailable"))
                          }
                        >
                          Copy MCP token
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            action(async () => {
                              await api("logout", {});
                              localStorage.removeItem("twiggy");
                              location.reload();
                            })
                          }
                        >
                          Sign out
                        </button>
                      </>
                    ) : (
                      <>
                        <input
                          name="email"
                          type="email"
                          placeholder="Email"
                          required
                        />
                        <input
                          name="password"
                          type="password"
                          minLength={8}
                          placeholder="Password · 8+ characters"
                          required
                        />
                        <button className="primary">{panel}</button>
                      </>
                    )}
                  </form>
                )}
                {panel !== "Orders" && (
                  <div className="row">
                    {["Sign in", "Sign up", "Profile"]
                      .filter((x) => x !== panel)
                      .map((x) => (
                        <button key={x} onClick={() => open(x)}>
                          {x}
                        </button>
                      ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {err && (
        <button className="error" onClick={() => error("")}>
          {err} ×
        </button>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
