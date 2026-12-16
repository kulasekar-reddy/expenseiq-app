# ExpenseIQ: low-level design

Follows the approved HLD (Option B, modular monolith, six domains). The company standard (TypeScript, Express, MongoDB) wins over the Python items still in the questions file. Today's date is 2026-12-16 only as a reference for examples.

## Tech stack

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript, strict, no implicit any | Company standard |
| API | Node.js, Express 5 | Company standard and starter |
| Database | MongoDB with Mongoose, database `expenseiq_poc` | Company standard; the idea names this database |
| Cache | Redis through `cache.ts` only (`save`, `read`, `forget`, `count`), keys start with `expenseiq-poc:` (the prefix is added inside `cache.ts`) | Sessions, totals, chat counter |
| Validation | Zod, plain-sentence messages | Starter rule; R21 |
| Passwords | Node `crypto.scrypt` with a random salt, `timingSafeEqual` | Salted hashes, no extra library |
| AI | Groq at `api.groq.com`, model from `AI_MODEL` (default `llama-3.3-70b-versatile`), key from `GROQ_API_KEY`, only through `outside.ts` | Named in the idea; secret stays in the API |
| Web | React, Vite, Tailwind, `react-router-dom`, theme token classes only | Starter |
| Charts | Plain SVG/CSS bars, each with a text table next to it | R7, R28; no chart library to learn |
| Tests | vitest, supertest, `@vitest/coverage-v8` (80% minimum), `@testing-library/react` | Company standard |

`needs.json` lists these settings: `MONGODB_URI` (secret, required, no default), `REDIS_URL` (default `redis://localhost:6379`), `GROQ_API_KEY` (secret, not required), `AI_MODEL` (default `llama-3.3-70b-versatile`). It also lists the host `api.groq.com` ("Reads your chat messages to fill in entries"). `.env.example` has names only, and `docker-compose.yml` runs Redis.

## Module layout

```
api/src/
  app.ts            mounts routers, requireSession, seeds, startup checks
  db.ts  cache.ts  clock.ts  outside.ts   (starter; only these touch Mongo, Redis, time, the network)
  shared/           money.ts (rupees text -> paise), dates.ts (Zod ISO date), owner.ts (ownerIdOf(res))
  auth/         model.ts (User)           service.ts  router.ts
  categories/   model.ts  icons.ts        service.ts  router.ts
  transactions/ model.ts                  service.ts  router.ts
  insights/     service.ts  router.ts     (no collection; cache only)
  chat/         model.ts  groq.ts  interpret.ts  service.ts  router.ts
  demo/         sampleData.ts  service.ts  router.ts   (no collection)
api/tests/  auth.test.ts categories.test.ts transactions.test.ts insights.test.ts chat.test.ts demo.test.ts
web/src/
  App.tsx           routes: /login /  /transactions /insights /chat /categories /settings
  pages/            LoginPage HomePage TransactionsPage InsightsPage ChatPage CategoriesPage SettingsPage (.tsx)
  components/       ui.tsx  Layout.tsx  RequireSession.tsx  BarList.tsx (bars plus table)  ConfirmDialog.tsx
  lib/              api.ts  money.ts (₹ Indian grouping)  days.ts (Today/Yesterday labels)
```

**Import rules**
- `router.ts` imports only its own `service.ts`. `service.ts` imports its own `model.ts`.
- A module's public interface is its `service.ts`. Other modules import only that file, never a `model.ts`, never another module's collection.
- Allowed edges are the HLD's: transactions↔categories, insights→transactions and categories, chat→insights, categories, transactions, demo→transactions, categories, chat. Transactions and categories also call `insights.forgetTotals`.
- Because of these two-way edges, a function from another module is used only inside a function body, never at load time.
- `shared/` imports nothing from a domain. Only `cache.ts` touches Redis, and only `outside.ts` reaches Groq.

## Data model

All money is integer paise. All dates are ISO text (`YYYY-MM-DD` for days, full ISO for `createdAt`/`updatedAt`, taken from `clock.ts`; no Mongoose `timestamps`). Every API output uses `id` as text.

### auth (owner: auth)

| Entity | Fields | Keys and constraints |
|---|---|---|
| User | `username` string, `passwordHash` string, `salt` string | unique `username`. Seeded at start with `admin` and a salted scrypt hash. |
| Session (Redis) | key `session:<token>` → `{ownerId}` | 24 hours. Token is 32 random bytes in hex. |

### categories (owner: categories)

| Field | Type | Constraints |
|---|---|---|
| `ownerId` | string or null | null = ready-made (shared by all) |
| `name` | string 1–40 chars | required, trimmed |
| `nameKey` | string | lower-case name |
| `type` | `'expense'`, `'income'` or `'both'` | `'both'` only for Others |
| `icon` | string | one key from `icons.ts` |
| `color` | string | `^#[0-9A-Fa-f]{6}$` |
| `isBuiltIn` | boolean | built-ins are never edited or deleted |

Unique index `(ownerId, type, nameKey)`. The service also refuses a name that matches a same-type or `both` category (R50). Seeded at start, idempotently: nine expense categories (R43), Salary and Other Income (R44), and Others (`both`).

### transactions (owner: transactions)

| Field | Type | Constraints |
|---|---|---|
| `ownerId` | string | required |
| `type` | `'expense'` or `'income'` | required |
| `amountPaise` | integer | ≥ 1 |
| `categoryId` | string | a category valid for `type` |
| `date` | string `YYYY-MM-DD` | not after `today()` |
| `note` | string ≤ 200 chars | default `''` |
| `isSample` | boolean | default false |
| `createdAt`, `updatedAt` | string | from `now()` |

Indexes: `(ownerId, date)`, `(ownerId, categoryId)`.

### chat (owner: chat)

| Entity | Fields |
|---|---|
| Conversation | `ownerId`, `title` (first 40 chars of the first message), `createdAt`, `updatedAt` |
| Message | `conversationId`, `ownerId`, `role` (`'user'` or `'assistant'`), `text`, `kind` (`'text'`, `'proposal'`, `'clarify'`, `'answer'`, `'declined'`, `'unavailable'`), `proposal?` `{type, amountPaise, categoryId, date, note, status: 'pending'\|'saved'\|'cancelled', transactionId?}`, `createdAt` |

Indexes: Conversation `(ownerId, updatedAt)`, Message `(conversationId, createdAt)`.

### insights, demo
No collections. Insights owns cached totals: `totals:<ownerId>:<kind>:<params>` with a 300 s life, plus a key list `totals-keys:<ownerId>`.

## APIs

Every `/api` route except `POST /api/auth/login` and `GET /api/health` runs `requireSession` first (R5). That middleware reads the cookie `expenseiq_session` (httpOnly, SameSite=Lax, 24 h) and sets the owner id. Every query filters by `ownerId` (R57). Error body: `{ "error": "plain sentence", "field"?: "amount" }`.

### auth

| Method | Path | Input | Output | Errors |
|---|---|---|---|---|
| POST | /api/auth/login | `{username, password}` | 200 `{username}` plus cookie | 400 empty field; 401 "Wrong username or password."; 503 Redis down |
| POST | /api/auth/logout | none | 204, session deleted | 401 |
| GET | /api/auth/me | none | `{username}` (used on page refresh, R3) | 401 |

Public functions: `requireSession(req,res,next)`, `seedDemoUser()`. The login page text (R1) is static in the web page.

### categories

| Method | Path | Input | Output | Errors |
|---|---|---|---|---|
| GET | /api/categories?type= | `type` expense/income optional; with a type it returns that type plus Others (R14) | `Category[]` | 400 |
| POST | /api/categories | `{name, type, icon, color}` | 201 `Category` | 400 empty name or bad icon/colour; 409 duplicate name |
| PATCH | /api/categories/:id | `{name?, icon?, color?}` | `Category` | 400; 403 ready-made; 404; 409 |
| GET | /api/categories/:id/impact | none | `{transactionCount}` (R48) | 404 |
| DELETE | /api/categories/:id | none | `{movedCount}` | 403 ready-made; 404 |

Public functions: `listByType(ownerId, type?)`, `getValidFor(ownerId, id, type)` (throws 400), `findByIds(ownerId, ids)`, `findIdsByNameMatch(ownerId, text)`, `findOthersId()`, `matchByName(ownerId, name, type)`, `createDefaults()`, `deleteCustomCategories(ownerId)`.

### transactions

| Method | Path | Input | Output | Errors |
|---|---|---|---|---|
| GET | /api/transactions | query `q?`, `type?` (all/expense/income), `categoryId?`, `from?`, `to?` | `Transaction[]`, newest first | 400 |
| POST | /api/transactions | `{type, amount, categoryId, date, note?}` | 201 `Transaction` | 400 with `field` |
| PATCH | /api/transactions/:id | any of those fields | `Transaction` | 400; 404 |
| DELETE | /api/transactions/:id | none | 204 | 404 |

`amount` is rupees as text, matching `^\d+(\.\d{1,2})?$` and greater than 0. The server turns it into paise, never through a float. Messages: "Amount must be more than zero." / "Amount can have at most two decimal places." / "Date can't be in the future." / "Pick a category that fits this type." (R12, R13, R14, R21). On PATCH the merged result is checked again. `Transaction` = `{id, type, amountPaise, categoryId, categoryName, categoryIcon, categoryColor, date, note}`. The web groups by day and labels Today/Yesterday (R19).

Public functions: `createTransaction`, `listRecent(ownerId, 5)`, `list(ownerId, filters)`, `sumByType(ownerId, from, to)`, `sumByCategory(ownerId, from, to, type)`, `sumByMonth(ownerId, fromMonth, toMonth)`, `sumByDay(ownerId, from, to)`, `countByCategory`, `moveCategory(ownerId, fromId, toId)`, `replaceSamples(ownerId, rows)`, `clearAll(ownerId)`.

### insights (all GET, all expenses only unless stated)

| Path | Input | Output | Errors |
|---|---|---|---|
| /api/insights/home | none | `{month, incomePaise, expensePaise, balancePaise, byCategory[], recent[]}` (R6–R8) | none |
| /api/insights/categories | `from`, `to` (default current month, R26) | rows `{categoryId, name, icon, color, totalPaise, sharePercent, count, averagePaise}` plus `grandTotalPaise` (R22) | 400 bad range |
| /api/insights/monthly | none | last six months `{month, spentPaise}`, oldest first, zero-filled (R24) | none |
| /api/insights/daily | `from`, `to` | `{date, spentPaise}` per day, zero-filled (R25) | 400, range over 366 days |

The category click (R23) uses `GET /api/transactions?categoryId=&from=&to=&type=expense`. Public functions: `homeSummary`, `categoryBreakdown`, `monthlyTotals`, `dailyTrend`, `totalSpent(ownerId, from, to, categoryId?)`, `forgetTotals(ownerId)`. "This month" is `today()` cut to `YYYY-MM`, first day to last day.

### chat

| Method | Path | Input | Output | Errors |
|---|---|---|---|---|
| GET | /api/chat/suggestions | none | fixed list of questions (R38) | none |
| GET | /api/chat/conversations | none | list, newest first | none |
| POST | /api/chat/conversations | none | 201 empty conversation | none |
| GET | /api/chat/conversations/:id | none | conversation with messages (R39) | 404 |
| DELETE | /api/chat/conversations/:id | none | 204 | 404 |
| POST | /api/chat/conversations/:id/messages | `{text}` 1–500 chars | `{userMessage, reply}`, `reply.kind` is one of the kinds above | 400; 404; 429 (R41) |
| POST | /api/chat/messages/:messageId/save | `{type, amount, categoryId, date, note}` (the possibly edited fields, R31) | `{transaction}` | 400 same as transactions; 404; 409 "Already handled." |
| POST | /api/chat/messages/:messageId/cancel | none | 204 | 404; 409 |

AI trouble is not an HTTP error: the reply has `kind: 'unavailable'` with a plain message (R40), status 200. Public function for demo: `clearAll(ownerId)`.

### demo

| Method | Path | Input | Output | Errors |
|---|---|---|---|---|
| POST | /api/demo/sample-data | none | `{added}` | none |
| POST | /api/demo/clear | `{confirm: true}` | 204 | 400 without confirm (R52) |

## Interactions between domains

| From → To | Call | Sync/async | If it fails |
|---|---|---|---|
| transactions → categories | `getValidFor`, `findIdsByNameMatch`, `findByIds` | sync | 400 on invalid category; read errors give 500 and nothing is saved |
| categories → transactions | `countByCategory`, `moveCategory` | sync | 500; nothing deleted, the user can retry |
| transactions, categories → insights | `forgetTotals(ownerId)` after every write | sync | 500 is returned, but the data is already right; stale totals die after 5 min |
| insights → transactions, categories | `sumBy…`, `findByIds` | sync | 500 |
| chat → categories | `matchByName`, `listByType` | sync | 500 as a normal reply error |
| chat → insights | `categoryBreakdown`, `totalSpent`, `monthlyTotals`, `homeSummary` | sync | 500 |
| chat → transactions | `createTransaction` (only on Save) | sync | claim is reverted so Save can be retried |
| chat → Groq | one call per message through `outside.call`, 5 s timeout | sync | `kind: 'unavailable'`, nothing saved |
| demo → transactions, categories, chat | `replaceSamples`, `clearAll`, `deleteCustomCategories`, `chat.clearAll` | sync | 500; clear can be run again |
| auth, chat → Redis | via `cache.ts` | sync | login 503 "Sign-in needs Redis, which isn't running."; chat limit step returns 503 the same way |

## Key flows

**1. Add by chat (R29–R34)**

```mermaid
sequenceDiagram
  participant W as Web
  participant C as chat
  participant G as Groq
  participant K as categories
  participant T as transactions
  W->>C: POST messages "I spent 500 on lunch"
  C->>C: cache.count rate key, max 20 a minute
  C->>G: message + today + category names
  G-->>C: JSON intent add_entry, amount "500", category "Food & Dining"
  C->>C: validate with Zod, amount missing means kind clarify
  C->>K: matchByName (none fits means Others)
  C-->>W: proposal (pending), nothing saved
  W->>C: POST save with edited fields
  C->>C: claim message pending to saved
  C->>T: createTransaction
  T-->>C: Transaction
  C-->>W: saved
```

**2. Question that matches Insights (R35, R36)**

```mermaid
sequenceDiagram
  participant W as Web
  participant C as chat
  participant G as Groq
  participant I as insights
  W->>C: "How much did I spend on food this month?"
  C->>G: message + today + category names
  G-->>C: intent question, metric total_spent, category Food & Dining, period this_month
  C->>C: turn period into from/to with today()
  C->>I: totalSpent(owner, from, to, categoryId)
  I-->>C: paise
  C-->>W: sentence written by our code
```

**3. Delete a category (R48, R49)**

```mermaid
sequenceDiagram
  participant W as Web
  participant K as categories
  participant T as transactions
  participant I as insights
  W->>K: GET impact
  K->>T: countByCategory
  K-->>W: transactionCount (user confirms)
  W->>K: DELETE
  K->>T: moveCategory(from, Others)
  K->>K: delete category
  K->>I: forgetTotals
  K-->>W: movedCount
```

## Errors and consistency

- **Validation:** Zod in every router for bodies and queries, one plain sentence per rule, first issue returned as `{error, field}`. Services re-check business rules (R21). The web only displays them.
- **Status codes:** 400 invalid, 401 no session, 403 ready-made category, 404 not found (also for another owner's record), 409 duplicate or already handled, 429 chat limit, 503 Redis down. Unknown errors give 500 "Something went wrong." with no details.
- **Logging (R56):** one request logger writes method, path without query string and status. Notes, search text, chat text, passwords and the Groq key are never logged.
- **Totals:** only `insights` sums money. Home, Insights and Chat all call it, so they match. Mongo aggregations compare ISO day text. Cached results are saved under keys registered in `totals-keys:<ownerId>`. `forgetTotals` forgets every registered key, then the list, after each transaction or category write, so R10 and R27 hold right after a change.
- **Unique rules in the database:** unique `(ownerId, type, nameKey)` on categories and unique `username`. `required` and `min` on Mongoose fields.
- **Category delete order:** move transactions, delete the category, forget totals. Stopping halfway loses nothing, and a retry finishes. A transaction that points to a missing category is shown as Others.
- **Chat Save:** `findOneAndUpdate({_id, 'proposal.status': 'pending'}, {status: 'saved'})` claims it first, so a double click makes one transaction. If creating fails, the status goes back to `pending`.
- **AI output is never trusted:** Groq returns JSON (`temperature` 0). Zod checks every field. Amount goes through the same rupee parser. Category must exist for the type, else Others. Date must be a valid ISO day not after today, else clarify. Questions only accept the metrics `total_spent`, `total_income`, `balance`, `top_category`, `compare_months`. An advice intent gets a fixed refusal (R37). Anything else gets a fixed "I can only help with your own income and spending." Answer sentences are built from numbers our code calculated. English only (R42).
- **Startup:** `db.ts` refuses to start unless the database name is `expenseiq_poc` (skipped when `TEST_MODE=1`). The app starts with `GROQ_API_KEY` empty, and chat alone answers `unavailable`.

## Testing approach

- **Unit tests per domain** (vitest, supertest through `app` from `./setup.ts`, fresh Mongo and Redis per test): amount and date rules, same-type duplicate names, ready-made category protection, rupee parsing (`"0.10"` → 10, `"1.005"` refused), insights share and average, zero-filled months, session expiry, password hash check.
- **Tests across domains:** category delete moves transactions and Home/Insights change at once (R49, R10); the chat answer equals `/api/insights/categories` for the same dates (R36, 20 questions); Save writes only after the click and Cancel writes nothing (R31); demo clear keeps ready-made categories (R52); requests without a session get 401 on every route (R5); a second user's data is invisible (R57).
- **Fakes:** Groq with `script([...])`, never a real call. Time through `POST /api/test/clock` (future-date and "yesterday" cases, 24 h session, 20-per-minute window). Redis is the test one, never mocked.
- **Web:** `money.ts` (₹1,25,000 and paise), `days.ts` grouping, four states (loading, empty, error, filled) on each page, and a phone-width (360 px) check per page.
- A test greps log output for note and chat text (R56).

## Decisions for you

- D1: The API takes `amount` as rupees text, not a number, to avoid float errors. Alternative: take `amountPaise` and let the page convert, which moves the two-decimal rule to the page.
- D2: Ready-made categories are shared rows with `ownerId: null`. Alternative: copy them per owner, which would help if real accounts came (Q9 says not planned).
- D3: Load sample data tags rows `isSample` and replaces earlier samples, so pressing it twice does not double the totals. Alternative: add again each time.
- D4: Cached totals are forgotten through a key list, because `cache.ts` only has `forget` of one key (assumed). If `forget` supports prefixes, the key list can go.
- D5: The Redis address is `REDIS_URL`, default `redis://localhost:6379` in `needs.json`, not in code (starter rule).
- D6: I assume `cache.count(key, seconds)` adds one and returns the count inside a window, and that `clock.today()` is the Indian calendar day. If `outside.call` has no timeout option, `groq.ts` wraps it in a 5-second abort.
- D7: Charts are plain SVG/CSS with a text table, no chart library. Alternative: a library, which looks nicer but needs extra accessibility work.
- D8: A custom category's icon is chosen from a fixed list in `icons.ts`. Alternative: free text or emoji.
- D9: The questions file still lists Python, FastAPI and SQLite, as the HLD noted. This design uses the company standard and ignores those lines. Please update the file.
- D10: Search `q` is sent as a query string, so the logger drops query strings. Alternative: POST a search body, which is less natural for REST.
