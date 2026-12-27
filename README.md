# Twiggy Genie

Order food from an AI assistant over MCP. Search the India AI Open v1 catalog, edit a basket in conversation, review the exact amount and track a simulated delivery.

![Desktop ordering with live cart](docs/cart.png)

<details>
<summary>Mobile and desktop previews</summary>

<img src="docs/mobile.png" width="300" alt="Genie’s recommendations on a phone">

![Desktop home](docs/desktop.png)

</details>

## Run locally

Use Node.js 24 and npm from the project directory.

```sh
npm ci
# On a fresh checkout only
cp -n .env.example .env
npm run build
npm start
```

Open http://localhost:3000. A fresh guest session starts in Bengaluru with a vegetarian profile. Open the person icon for sign up, sign in, address, coordinates, budget, dietary rules, allergens or **Copy MCP token**. Save your profile before building a cart. Try **Something spicy**, add a dish, type “make it two”, review and confirm. Orders update every eight seconds.

Set GEMINI_API_KEY in the server-only .env to enable Gemini 3.1 Flash Lite. If your network requires an environment proxy, set NODE_USE_ENV_PROXY=1 on Node 24. Without a key, Genie uses a limited rule-based assistant. API failures may trigger a visible fallback. Profile and recent messages are sent to Google when the model is used. Never paste credentials into client code. Photos are illustrative cuisine images from Unsplash, independent of the supplied catalog.

## Connect an MCP client

Use Streamable HTTP at http://localhost:3000/mcp or your deployed HTTPS origin plus /mcp. Configure an Authorization header with Bearer followed by the copied token. Each token expires after 24 hours. No OAuth discovery is provided. For testing, mint a fresh isolated user with the public evaluation endpoint.

```sh
curl -sS http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response is a JSON object with a token field. See [test.js](test.js) for a complete SDK client. Every tool also accepts authenticated JSON POST requests at /api/TOOL_NAME.

| Tool | Example input |
| --- | --- |
| search_restaurants | `{"query":"dosa","max_price":400,"min_rating":4,"max_eta":40}` |
| get_menu | `{"restaurant_id":"R001"}` |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` |
| view_cart | `{}` |
| preview_order | `{}` |
| place_order | `{"confirmation_id":"from latest preview"}` |
| track_order | `{}` |
| cancel_order | `{"order_id":"from track_order"}` |

Show the preview and ask the user before placement. Above ₹2,000 ask once more and call preview_order with the extra_id before requesting final confirmation. A profile budget is always enforced. See [ARCHITECTURE.md](ARCHITECTURE.md) for semantics and limitations.

## Verification

```sh
npm test
npm run build
npm run test:ui
npm run eval
npm run eval:live
```

Tests use temporary in-memory SQLite and ephemeral HTTP ports. UI tests require Chromium at /usr/bin/chromium or CHROME and regenerate the screenshots. The last command uses the configured Gemini key, can incur charges, and runs up to three intents concurrently.

| Run | Passed | Detected violations | Mean calls | Mean latency | Estimated model cost |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Offline](results.json) | 35/40 | 0 | 1.23 | 12.32 ms | $0 |
| [Gemini enabled, including fallback](gemini-results.json) | 31/40 | 0 | 1.38 | 1,930 ms | $0.0078 |

These are local checks on all 40 supplied requests, including repeated texts across cities. They are not organizer scores. The Gemini-enabled run had 25 fallbacks from rate limits or timeout. Twelve requests reported model usage, including requests that then fell back. Some commands are handled locally. The cost estimate uses reported prompt and remaining tokens at assumed rates of $0.25 and $1.50 per million, excluding unreported usage and hosting. Actual billing may differ.

Each case creates a profile, calls the chat API, checks displayed tool results and cart against catalog labels, checks premature placement and, for confirmation cases, sends “yes” after a qualifying preview. Latency includes account creation and verification. Calls count attempted commerce tool invocations. Checks do not grade every generated sentence. Strict string checks can reject legitimate refusals. Missing local inventory also causes failures. The [initial live run](first-gemini-results.json) counted every fallback as failed and detected a price miss. The updated server clamps recognized numeric price requests. Current scores include successful fallback outcomes.

## Deploy on Vercel

1. Import this repository with the Vite preset and Node.js 24. Leave the root directory at the repository root.
2. In the project’s Storage tab, create or connect a Neon Postgres database. Enable Production and verify that the integration added DATABASE_URL or POSTGRES_URL with no custom prefix. Use a separate database for previews.
3. Remove any DB=/tmp/twiggy.db override. Set GEMINI_API_KEY as a server secret for live chat. Redeploy after changing variables.
4. Open the deployment. A new guest session creates the tables automatically. Sign up and add an item, then sign in from a second browser to verify persistence. The deployed MCP endpoint is /mcp.

Postgres stores users and sessions. The restaurant catalog ships with the function. Existing SQLite accounts are not imported. A missing database connection on Vercel returns a setup error. Local runs still use SQLite unless a PostgreSQL URL is configured. Use TEST_DATABASE_URL only with a disposable Postgres database when running npm test.

## Deploy with Docker

```sh
docker build -t twiggy-genie .
docker run -d --name twiggy -p 3000:3000 -v twiggy-state:/state \
  -e GEMINI_API_KEY -e DB=/state/twiggy.db twiggy-genie
```

Export the key in the host environment or inject it through a deployment secret manager. Use one replica with a persistent volume mounted at /state. Route HTTPS to container port 3000, preserve Host and Authorization, disable proxy buffering for chat, and rate-limit account creation and model requests. The public test endpoint intentionally mints tokens. No live payments or real delivery service are connected. The catalog and sample intents come from the India AI Open v1 dataset.

See the [demo outline](docs/DEMO.md) and [release checks](PROGRESS.md).
