# Twiggy Genie architecture

React talks to a single Express process. External assistants use the official MCP SDK’s stateless Streamable HTTP transport on POST /mcp. Each authenticated request gets a fresh server and transport. GET and DELETE return 405. The SDK negotiates protocol versions and publishes Zod input and output schemas. Tool results include structured content and JSON text.

## Boundaries

- server.js owns HTTP, authentication, sessions, storage coordination and NDJSON response framing. Passwords use scrypt with a random 256-bit salt. The database stores token digests with a 24-hour expiry. The browser keeps the bearer in local storage. Sign out revokes that token.
- commerce.js loads the supplied v1 JSON arrays at startup and projects allowlisted fields. Restaurant descriptions never enter prompts or responses. Eligibility combines city, is_open, diet and declared allergens. Eggetarian includes veg and egg. Nonveg allows all types. Jain requires vegetarian and jain_friendly. Ratings used for filters are restaurant ratings. ETA adds prep time to three minutes per kilometre using a local planar distance approximation. Provide latitude and longitude together, otherwise city centre is used. The address string is a label without geocoding.
- agent.js uses the same schemas and dispatcher as MCP through in-process calls. Gemini receives profile, recent turns, and compact tool results. A deterministic handler handles direct commands and a limited offline grammar. It streams trace events and Gemini text deltas. Place and cancel are excluded from model-callable functions. Chat accepts a limited set of affirmative replies for a chat-generated preview. External clients must obtain human consent themselves.
- storage.js uses local SQLite or hosted PostgreSQL. Each authenticated request reads an account snapshot, applies tool calls in memory, and saves changes conditionally against the original serialized record. Concurrent changes cause a retry error instead of overwriting the other request. A chat turn commits before sending its final reply. Order status is derived from elapsed time at read time. The browser polls every eight seconds.

## Purchase rules

A cart holds one restaurant. Quantity increments by default, absolute sets a count, zero removes, and replace_id performs a single swap. Profile edits clear cart and chat. Updates discard pending previews. The budget is a hard ceiling. Totals above ₹2,000 also require a first preview and extra_id approval followed by a final preview and confirmation_id. IDs expire after two minutes. Placement rechecks availability, price and user constraints, consumes the ID and clears the cart. Cancellation is allowed during PLACED and ACCEPTED. Each stage lasts 30 seconds until DELIVERED.

## Operational limits

Orders and payments are simulated. Inputs depend on catalog labels and cannot establish kitchen cross-contact safety. Explicit numeric price phrases are recognized by a limited parser. Put durable restrictions in the profile. The public evaluation route creates fresh accounts. For internet deployment apply ingress rate limits, HTTPS, storage retention, Gemini quotas and backups. Avoid logging bearer headers or prompt contents. Browser guest tokens expire, so create an account for persistent history.
