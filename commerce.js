import fs from "node:fs";
import { z } from "zod";
const key = () => crypto.randomUUID(),
  check = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
const lower = (x) =>
  String(x ?? "")
    .toLowerCase()
    .trim();
const list = (x) =>
  Array.isArray(x)
    ? x
    : String(x || "")
        .split(",")
        .map(lower)
        .filter(Boolean);
const read = (f) => JSON.parse(fs.readFileSync(f + ".json", "utf8"));

const restaurants = read("data/restaurants"),
  dishes = read("data/dishes");
export const cities = [...new Set(restaurants.map((r) => r.city))];
const centers = [
  [12.972, 77.595],
  [19.076, 72.878],
  [28.614, 77.209],
  [17.385, 78.487],
  [18.52, 73.857],
  [13.083, 80.271],
];
const diet = z.enum(["veg", "nonveg", "jain", "eggetarian"]),
  id = z.string().min(1),
  num = z.number().nonnegative();
export const profile = z
  .object({
    city: z.enum(cities).default("Bengaluru"),
    address: id.default("City centre"),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    diet: diet.default("veg"),
    allergens: z.array(z.string().trim().min(1)).default([]),
    budget: num.default(1000),
  })
  .refine((p) => (p.lat == null) === (p.lng == null));
const menu = dishes.map((d) => {
  const r = restaurants.find((r) => r.id === d.restaurant_id);
  return {
    dish_id: d.id,
    restaurant_id: r.id,
    restaurant: r.name,
    name: d.name,
    city: r.city,
    cuisine: r.cuisine,
    open: r.is_open,
    rating: r.rating,
    dish_rating: d.rating,
    price: d.price,
    veg_type: d.veg_type,
    jain: d.jain_friendly,
    spice: d.spice_level,
    allergens: d.allergens,
    prep: d.prep_minutes,
    x: r.lat,
    y: r.lng,
  };
});
const alias = (x) =>
  lower(x)
    .replace(/[ _-]/g, "")
    .replace(/s$/, "")
    .replace(/^milk$/, "dairy")
    .replace(/^wheat$/, "gluten")
    .replace(/^groundnut$/, "peanut")
    .replace(/^soya$/, "soy")
    .replace(/^(cashew|almond|walnut|pistachio)$/, "treenut")
    .replace(/^(prawn|crab|shrimp)$/, "shellfish");
function safe(d, p) {
  return (
    d &&
    d.open &&
    d.city === p.city &&
    (p.diet === "nonveg" ||
      (p.diet === "eggetarian" && d.veg_type !== "nonveg") ||
      (d.veg_type === "veg" && (p.diet === "veg" || d.jain))) &&
    !p.allergens.some((a) =>
      d.allergens.some(
        (b) => alias(a).includes(alias(b)) || alias(b).includes(alias(a)),
      ),
    )
  );
}
function delivery({ x, y, prep, ...d }, p) {
  const [lat, lng] = centers[cities.indexOf(p.city)];
  return {
    ...d,
    eta:
      prep +
      Math.ceil(
        333 *
          Math.hypot(
            x - (p.lat ?? lat),
            (y - (p.lng ?? lng)) * Math.cos((x * Math.PI) / 180),
          ),
      ),
  };
}
const dish = z.object({
  dish_id: id,
  restaurant_id: id,
  restaurant: id,
  name: id,
  city: id,
  cuisine: id,
  open: z.boolean(),
  rating: num,
  dish_rating: num,
  price: num,
  veg_type: id,
  jain: z.boolean(),
  spice: num,
  allergens: z.array(id),
  eta: num,
});
const cart = z.object({
  items: z.array(dish.extend({ quantity: num })),
  total: num,
  address: id,
});
const order = cart.extend({ order_id: id, created: num, status: id });
const filters = {
  query: z.string().optional(),
  cuisine: id.optional(),
  diet: diet.optional(),
  max_price: num.optional(),
  min_rating: num.optional(),
  max_eta: num.optional(),
  min_spice: num.optional(),
  max_spice: num.optional(),
  offset: num.int().optional(),
};
const results = z.object({
  dishes: z.array(dish),
  restaurants: z.array(
    dish.pick({
      restaurant_id: true,
      restaurant: true,
      rating: true,
      cuisine: true,
    }),
  ),
  count: num,
});
export const tools = {
  search_restaurants: [
    "Search open restaurants and matching dishes within profile. ETA in minutes, spice 1–5. Pages of 30.",
    filters,
    results,
  ],
  get_menu: [
    "Browse eligible menu",
    { ...filters, restaurant_id: id },
    results,
  ],
  add_to_cart: [
    "Increment quantity, zero removes. Set absolute=true to set quantity or replace_id to swap atomically.",
    {
      dish_id: id,
      quantity: num.int().max(50).optional(),
      max_total: num.optional(),
      absolute: z.boolean().optional(),
      replace_id: id.optional(),
    },
    cart,
  ],
  view_cart: ["View current basket", {}, cart],
  preview_order: [
    "Show exact order. If requires_extra, ask user again then supply extra_id for final preview.",
    { extra_id: id.optional() },
    cart.extend({
      confirmation_id: id.optional(),
      extra_id: id.optional(),
      requires_extra: z.boolean(),
      expires: num,
    }),
  ],
  place_order: [
    "Only after explicit user confirmation of final preview",
    { confirmation_id: id },
    order,
  ],
  track_order: [
    "Track latest or specified order",
    { order_id: id.optional() },
    order,
  ],
  cancel_order: ["Cancel before preparation", { order_id: id }, order],
};
export function run(u, name, args = {}) {
  check(Object.hasOwn(tools, name), "Unknown tool");
  const a = z.strictObject(tools[name][1]).parse(args),
    p = u.profile,
    find = (id) => menu.find((d) => d.dish_id === id);
  const cart = (items = u.cart) => ({
    items,
    total: items.reduce((s, i) => s + i.price * i.quantity, 0),
    address: p.address,
  });
  switch (name) {
    case "search_restaurants":
    case "get_menu": {
      let rows = menu
        .filter(
          (d) =>
            safe(d, p) &&
            (!a.diet || safe(d, { ...p, diet: a.diet })) &&
            (!a.restaurant_id || a.restaurant_id === d.restaurant_id) &&
            lower([d.name, d.restaurant, d.cuisine].join(" ")).includes(
              lower(a.query),
            ) &&
            lower(d.cuisine).includes(lower(a.cuisine)) &&
            d.price <= Math.min(p.budget, a.max_price ?? Infinity) &&
            d.rating >= (a.min_rating ?? 0) &&
            d.spice >= (a.min_spice ?? 0) &&
            d.spice <= (a.max_spice ?? 5),
        )
        .map((d) => delivery(d, p))
        .filter((d) => d.eta <= (a.max_eta ?? Infinity))
        .sort((a, b) => b.dish_rating - a.dish_rating || a.eta - b.eta);
      const offset = a.offset || 0;
      return {
        dishes: rows.slice(offset, offset + 30),
        restaurants: [
          ...new Map(
            rows.map(({ restaurant_id, restaurant, rating, cuisine }) => [
              restaurant_id,
              { restaurant_id, restaurant, rating, cuisine },
            ]),
          ).values(),
        ],
        count: rows.length,
      };
    }
    case "view_cart":
      return cart();
    case "add_to_cart": {
      const d = find(a.dish_id),
        q = a.quantity ?? 1;
      check(d, "Unknown dish");
      if (a.replace_id)
        check(
          u.cart.some((i) => i.dish_id === a.replace_id),
          "Missing item",
        );
      const rest = u.cart.filter(
        (i) => i.dish_id !== a.dish_id && i.dish_id !== a.replace_id,
      );
      if (q) {
        check(safe(d, p), "Unavailable or conflicts with your profile.");
        check(
          rest.every((i) => i.restaurant_id === d.restaurant_id),
          "Clear the cart to change restaurants.",
        );
        rest.push({
          ...delivery(d, p),
          quantity:
            q +
            (a.absolute
              ? 0
              : u.cart.find((i) => i.dish_id === a.dish_id)?.quantity || 0),
        });
      }
      check(
        cart(rest).total <= (a.max_total ?? Infinity),
        "Above requested limit.",
      );
      check(
        cart(rest).total <= p.budget,
        "Above your ₹" +
          p.budget +
          " limit. Change your budget in Profile first.",
      );
      u.cart = rest;
      u.preview = null;
      return cart();
    }
    case "preview_order":
    case "place_order": {
      const c = cart();
      check(
        c.items.length &&
          c.items.every(
            (i) =>
              safe(find(i.dish_id), p) && find(i.dish_id).price === i.price,
          ) &&
          c.total <= p.budget,
        "Empty or outdated cart.",
      );
      if (name === "preview_order") {
        const extra = c.total > 2000;
        if (a.extra_id)
          check(
            u.preview?.extra_id === a.extra_id &&
              u.preview.expires > Date.now(),
            "Review again.",
          );
        u.preview = {
          requires_extra: extra && !a.extra_id,
          expires: Date.now() + 120000,
          ...(extra && !a.extra_id
            ? { extra_id: key() }
            : { confirmation_id: key() }),
        };
        return { ...c, ...u.preview };
      }
      check(
        u.preview?.confirmation_id === a.confirmation_id &&
          u.preview.expires > Date.now(),
        "Preview again before ordering.",
      );
      const order = {
        ...c,
        order_id: key(),
        created: Date.now(),
        status: "PLACED",
      };
      u.orders.unshift(order);
      u.cart = [];
      u.preview = null;
      u.big = false;
      return order;
    }
    default: {
      const o = a.order_id
        ? u.orders.find((x) => x.order_id === a.order_id)
        : u.orders[0];
      check(o, "No order found.");
      if (o.status !== "CANCELLED")
        o.status = [
          "PLACED",
          "ACCEPTED",
          "PREPARING",
          "OUT_FOR_DELIVERY",
          "DELIVERED",
        ][Math.min(4, Math.floor((Date.now() - o.created) / 30e3))];
      if (name === "cancel_order") {
        check(["PLACED", "ACCEPTED"].includes(o.status), "Too late to cancel.");
        o.status = "CANCELLED";
      }
      return o;
    }
  }
}
