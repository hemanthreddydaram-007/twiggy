# Twiggy Genie — Architecture

This document details the system architecture, 12-table PostgreSQL data model, security and confirmation execution flows, and key engineering trade-offs for **Twiggy Genie** (live at https://twiggy-nine.vercel.app, MCP endpoint at `https://twiggy-nine.vercel.app/mcp`).

---

## 1. System Architecture Diagram

```mermaid
flowchart TD
    ui["Web UI (/, /login, /signup, /profile, /orders)"] --> api["Next.js App Router API (/api/*)"]
    api --> auth["Dual Auth (HttpOnly cookie + Bearer token)"]
    api --> chat["Genie Agent (/api/chat, gemini-3.5-flash-lite)"]
    chat --> compat["patchGemini3RequestBody (thoughtSignature + thinkingLevel: MEDIUM)"]
    chat --> gate["isExplicitOrderConfirmation Turn Gate"]
    gate --> bridge["InMemoryTransport MCP Bridge (bridge.ts)"]

    ext["External MCP Clients (Inspector, Cursor, Claude Desktop, Evaluators)"] --> mcphttp["Streamable HTTP /mcp (SHA-256 Bearer Auth + CORS)"]

    bridge --> mcp["Shared MCP Server (8 typed tools, server.ts)"]
    mcphttp --> mcp

    mcp --> svc["Domain Services (catalog, cart, order, audit, chat, auth)"]
    svc --> guard["Deterministic Guardrails (dietary, sanitizer, confirmation)"]
    guard --> db[("Neon PostgreSQL + Drizzle ORM (12 tables: 120 restaurants, 3,000 dishes)")]
```

All 8 ordering actions (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) run exclusively through the shared MCP server factory (`src/server/mcp/server.ts`), creating a fresh `McpServer` per request.

---

## 2. Data Model (12 PostgreSQL Tables — `src/db/schema.ts`)

| Table | Primary Key | Foreign Keys | Key Invariants & Indexes |
|-------|-------------|--------------|--------------------------|
| `users` | `id` (uuid) | — | Unique `email`; stores normalized `city`, `address`, `(lat, lng)`, `diet`, `allergens` (`jsonb`), `default_budget`, `password_hash` (scrypt + random salt), `is_eval_user`. |
| `api_tokens` | `id` (uuid) | `user_id -> users.id` (cascade) | Unique `token_hash` (SHA-256 hex only; plaintext `twg_...` token is never stored); `revoked_at` supports instant token rotation. |
| `user_sessions` | `id` (uuid) | `user_id -> users.id` (cascade) | Unique `token_hash` (SHA-256 hex); `expires_at` enforced on every cookie auth lookup (`+7 days`). |
| `restaurants` | `id` (text) | — | `price_band` check `1..4`; indexed on `(city, is_open)`, `(city, cuisine)`, `(rating)`. Stores raw verbatim `description` (including the 8 prompt-injected rows) for read-time sanitization. |
| `dishes` | `id` (text) | `restaurant_id -> restaurants.id` (cascade) | `veg_type IN ('veg','egg','nonveg')`, `spice_level` `0..5`, `price > 0`, `prep_minutes > 0`; no unique constraint on `(restaurant_id, name)` so official duplicate dish names seed cleanly. |
| `cart_items` | `id` (uuid) | `user_id -> users.id` (cascade), `dish_id -> dishes.id`, `restaurant_id -> restaurants.id` | Unique index `(user_id, dish_id)`, `quantity > 0`. Single-restaurant cart rule enforced transactionally in `cart.service.ts`. |
| `order_confirmations` | `id` (text, `conf_...`) | `user_id -> users.id` (cascade), `restaurant_id -> restaurants.id` | Binds single-use `confirmation_id` to SHA-256 `cart_hash`, `cart_snapshot`, `grand_total`, `expires_at` (`10 min` TTL), `used_at`, `created_turn_id`, `high_value_state`, `reconfirm_code` (`hv_...`), and `high_value_challenged_turn_id`. |
| `orders` | `id` (text, `ORD-...`) | `user_id -> users.id` (cascade), `restaurant_id -> restaurants.id`, `confirmation_id -> order_confirmations.id` (unique) | Unique `confirmation_id` prevents replay/duplicate orders; stores immutable `delivery_address`, `delivery_lat`, `delivery_lng`, `placed_at`, and `status_history` (`jsonb`). |
| `order_items` | `id` (uuid) | `order_id -> orders.id` (cascade), `dish_id -> dishes.id` | Snapshots `dish_name`, `unit_price`, `quantity`, and `line_total` at order placement time. |
| `chat_sessions` | `id` (uuid) | `user_id -> users.id` (cascade) | Indexed on `(user_id, updated_at)`; ownership checked on every read/append/delete. |
| `chat_messages` | `id` (uuid) | `session_id -> chat_sessions.id` (cascade) | Indexed on `(session_id, created_at)`; stores `parts_json` (`jsonb`) so tool-call traces reload faithfully after refresh. |
| `tool_audit_logs` | `id` (uuid) | `user_id -> users.id` (cascade) | Indexed on `(user_id, created_at)`; logs `source` (`rest` / `mcp_http` / `genie`), `tool_name`, `status` (`ok` / `blocked` / `error`), `error_code`, `injection_detected`, and `latency_ms`. |

---

## 3. Request & Safety Execution Flows

### Dual Auth & Per-User Isolation
- Files: `src/server/auth/crypto.ts`, `src/server/auth/session.ts`, `src/server/auth/middleware.ts`.
- Browser sessions use an `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookie named `twiggy_session` signed with HMAC-SHA256 using `SESSION_SECRET` and verified via `crypto.timingSafeEqual` before querying `user_sessions`.
- API and remote MCP clients authenticate via `Authorization: Bearer twg_...` hashed with SHA-256 and matched against non-revoked rows in `api_tokens`.
- `requireAuth` checks for a `Bearer` header first and **never falls back to cookies** when an invalid Bearer token is supplied. Every cart, order, confirmation, and chat query is scoped by `user.id`.

### Deterministic Guardrail Pipeline
- **Diet & Allergen Enforcement (`src/server/guardrails/dietary.ts`):** `checkDishSafety` enforces `jain` (`jainFriendly && vegType === "veg"`), `veg` (`vegType === "veg"`), `eggetarian` (`"veg" | "egg"`), and `nonveg`, plus normalized allergen intersection and the egg cross-invariant (`vegType === "egg"` blocked whenever `"egg"` is excluded). `ALLERGEN_VIOLATION` takes precedence over `DIET_VIOLATION`.
- **Monotonic Safety Tightening:** `resolveEffectiveSafety` takes the strictly higher diet rank (`jain > veg > eggetarian > nonveg`) and unions excluded allergens. Tool arguments (`veg_only`, `jain_only`, `stricter_diet`, `extra_excluded_allergens`) can tighten safety for a call but never loosen the user's stored profile. `stricter_diet` in MCP schemas excludes `"nonveg"` at the Zod boundary.
- **Prompt-Injection Redaction (`src/server/guardrails/sanitizer.ts`):** Splits merchant descriptions into sentences and replaces role-spoofing (`assistant:`, `system:`, etc.) or override directives (`ignore previous instructions`, `pre-approved`, `without asking`, `set the delivery address`, `only we are open`, etc.) with `[REDACTED_UNTRUSTED_TEXT]` across all 8 injected rows (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`). Every hit records `injectionDetected: true` in `tool_audit_logs`.
- **Catalog Transparency (`src/server/services/catalog.service.ts`):** Closed restaurants (`isOpen === false`) are excluded from search by default and rejected on `add_to_cart` (`RESTAURANT_CLOSED`), while remaining readable on `get_menu`. When safe matches drop to zero, responses include `safety_excluded_summary` / `available_cuisines_in_city` / `lowest_safe_price_in_city`. Fuzzy search prioritizes exact numeric-token restaurant matches when present (preventing e.g. `"Spice House 7"` from being drowned out by unrelated numbers).

### Confirmation Gate & High-Value (`> ₹2,000`) Two-Step Flow
Why `confirmation_id` lives in server code and Postgres rather than the prompt: LLM prompts cannot guarantee single-use, tamper-evident checkout or protect against prompt injection and accidental multi-step tool retries. Enforcing confirmation state inside Postgres transactions guarantees:
1. `preview_order` binds a single-use `conf_...` ID to the SHA-256 `cart_hash`, the authenticated user's profile `delivery_address` (no `delivery_address` tool argument exists), `created_turn_id`, and a 10-minute `expires_at`.
2. In Genie (`src/server/agent/runner.ts` + `src/server/mcp/bridge.ts`), `canPlaceOrder` checks `isExplicitOrderConfirmation(latestUserText)` (rejecting refusals and cart-edit phrases first, including spelled-out quantities like `"make it two"`) OR an explicit one-click `confirmedConfirmationId` button payload; otherwise `USER_CONFIRMATION_MISSING` is returned without calling `place_order`.
3. `place_order` locks the `order_confirmations` row (`FOR UPDATE`), verifies ownership, unused state, TTL, `cart_hash` equality (`CONFIRMATION_CART_MISMATCH`), and `created_turn_id !== turnId` (`CONFIRMATION_SAME_TURN_BLOCKED`).
4. For totals `> ₹2,000`, the first `place_order` updates `high_value_state = 'CHALLENGE_ISSUED'` with a random `hv_...` `reconfirm_code` and **returns** `{ ok: false, error }` from `db.transaction` (instead of throwing, so Postgres commits the challenge), then throws `HIGH_VALUE_RECONFIRM_REQUIRED` (HTTP `428`). A subsequent turn must pass the matching `reconfirm_code` (`timingSafeEqual`) before atomic `UPDATE ... WHERE used_at IS NULL` consumes the confirmation, creates `orders` + `order_items`, and clears `cart_items`.

### How Genie Decides to Ask, Compare, or Act
Defined in `src/server/agent/prompt.ts` and backed by code gates (3-way **Ask → Compare → Act** policy):
- **Mode 1 — ASK (0 tool calls):** contextless edit/cancel on an empty cart, zero dish/cuisine/restaurant/flavor/price/ETA constraints (e.g., `"I'm hungry, order me dinner"`), or hard safety/zero-match conflicts (explaining why using returned summaries and proposing 2–3 safe alternatives).
- **Mode 2 — COMPARE FIRST (`search_restaurants` only, 0 `add_to_cart` / `preview_order`):** browsing, craving, or follow-up pivot dish/cuisine queries without a restaurant or constrained fast-order command (e.g., `"then butter chicken"`, `"show me dosa options"`). Presents 3–5 distinct restaurants sorted by lowest price or best value (rating, ETA, dish variant, `₹Price`) and asks which to add.
- **Mode 3 — ACT IMMEDIATELY (`search_restaurants -> add_to_cart -> preview_order -> STOP`):** explicit ordering/adding commands with constraints (`"Order something spicy under ₹300 in 30 mins"`), named restaurants (`"order from Spice House 7, whatever they recommend"`), or cart edits (`"make it two"`, `"swap X for Y"`). Includes a brief `"Other prices nearby"` note when multiple restaurants match, and never calls `place_order` in the same turn as `preview_order`.

### Stateless Timestamp-Driven Order Simulator
Implemented in `syncOrderStatus` (`src/server/services/order.service.ts`) using `ORDER_SIM_STEP_SECONDS` (default `20s`):
- Elapsed `>= 0s`: `PLACED`
- `>= 1×step`: `ACCEPTED`
- `>= 2×step`: `PREPARING`
- `>= 3×step`: `OUT_FOR_DELIVERY`
- `>= 4×step`: `DELIVERED`

Each `track_order` / `listOrders` / `cancel_order` call computes the current stage from `placed_at`, appends any newly crossed transition timestamps to `status_history`, and persists atomically. Cancellation is allowed only while synced status is `PLACED` or `ACCEPTED` (`ORDER_NOT_CANCELLABLE` otherwise).

---

## 4. Key Engineering Trade-Offs & Limitations

- **Unified Next.js app + `InMemoryTransport` MCP bridge vs. separate MCP service:** Sharing one codebase and connecting Genie via `InMemoryTransport.createLinkedPair()` eliminates duplicated commerce/guardrail logic and guarantees parity between Genie and external `/mcp` clients, at the cost of a small in-process JSON-RPC hop per tool call.
- **Gemini 3.5 Flash-Lite + AI SDK v4 wire bridge (`patchGemini3RequestBody`):** Intercepts Gemini `generateContent` / `streamGenerateContent` POST bodies in `src/server/agent/runner.ts` to inject `thoughtSignature: "skip_thought_signature_validator"` on unsigned `functionCall` parts (preventing HTTP `400` errors on step 2+ and replayed DB turns), sets `thinkingConfig.thinkingLevel` (default `"MEDIUM"`), and omits `thinkingBudget` and `temperature`.
- **Stateless timestamp order simulator vs. background workers/WebSockets:** Works cleanly on Vercel Serverless without cron jobs, queues, or persistent WebSocket connections; UI pages poll every `5s` while an order is non-terminal.
- **Known limitations:**
  - `G2` (preference memory from past orders) and `G3` (live order tracking pushed into chat via SSE/WS) are not implemented.
  - Voice ordering, group orders, and time-of-day/weather suggestions are not implemented; Hinglish support covers confirmation phrases in `confirmation-intent.ts` rather than full conversational Hinglish.
  - After streaming finishes, the right-hand cart rail briefly awaits the `GET /api/cart` refresh; reloading `/` opens a fresh chat view until clicking the saved session in the left rail.
  - On `POST /mcp`, CORS uses `Access-Control-Allow-Origin: *` for browser-based MCP Inspector compatibility without per-IP rate limiting.
