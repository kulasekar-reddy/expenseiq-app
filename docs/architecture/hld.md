# ExpenseIQ: high-level design

## Your inputs

| Question | Your answer, or "AI suggestion: ..." | How the design uses it |
|---|---|---|
| Q1 Where does it run? | Only on the presenter's own laptop | No cloud hosting. Web, API, MongoDB and Redis run locally (`npm run dev`, `docker-compose.yml` for Redis). Secrets come from environment settings. |
| Q2 Users at once | One person at a time | One API process, no clustering. Chat limit counted in Redis. |
| Q3 Data per user | AI suggestion: up to a few thousand transactions per user, because the demo needs sample data plus some typing | Totals are calculated by MongoDB aggregation with indexes on date and category. Redis caches results for 5 minutes. |
| Q4 Speed | Not critical, but nothing over 5 seconds | A 5-second limit on the Groq call. If it is exceeded, chat shows "AI unavailable". Pages call plain aggregations. |
| Q5 Chat text to Groq | Send typed message and needed figures as they are | No removal step. Message text is never logged (R56). |
| Q6 API style | Separate fixed addresses per action (REST) | One router per feature under `/api/<feature>`. |
| Q7 Crash safety | Surviving a normal restart is enough | Data lives in MongoDB on a persistent store. No backups. |
| Q8 Team | One developer | One deployable with module boundaries, no extra services. |
| Q9 Real accounts later | Not planned | Single demo user. Each record still carries an owner id (cheap, serves R57). |
| Q10 Budget | Whatever the demo needs, within reason | No constraint. Nothing paid is required except Groq usage. |

**Conflict with the questions file.** It says Python, FastAPI and SQLite. The company standard and the starter say TypeScript, Express and MongoDB, and these win. The Python items in the "Already decided" list are therefore not used. Because MongoDB stays, the idea's rules about `MONGODB_URI` and refusing to start unless the database is named `expenseiq_poc` apply again. Redis is reached only through `cache.ts`, which settles the question left open there.

## Domains

| Domain | Responsible for | Owns this data | Requirements | Talks to |
|---|---|---|---|---|
| Sign-in (`auth`) | Demo login, 24-hour session, log out, refusing requests without a session | Demo user (salted password hash); sessions in Redis | R1–R5, R57 | Redis only |
| Transactions | Add, edit, delete, search, filter, day grouping, input checks | Transactions | R8, R11–R21 | Categories (is this category valid for this type?) |
| Categories | Ready-made and custom categories, delete with move to Others | Categories | R14, R43–R50 | Transactions (move and count) |
| Insights | The one place that calculates totals: Home, category, monthly and daily figures; caches them | Cached totals (Redis) | R6, R7, R10, R22–R28 | Transactions (aggregations), Categories (names) |
| Chat | Interpret messages with the AI, check the result, prepare entries, answer questions, keep past chats, limit to 20 a minute | Conversations and messages | R29–R42 | Groq via `outside.ts`; Categories; Insights; Transactions (save only on Save) |
| Demo data (`demo`) | Load sample data, clear all data | Nothing of its own | R51, R52 | Transactions, Categories, Chat (each clears its own data) |

Cross-cutting: R53 (MongoDB persistence), R54–R55 (web), R56 (logging rule), R20 (formatting in `web/src/lib`).

## Options considered

### Option A: single monolith
One Express app, with routes reading and writing any collection directly.
- Pros: quickest to start.
- Cons: totals logic would be copied into Home, Insights and Chat, which risks the "same answer everywhere" promise (R36). Category delete touches transactions from anywhere. It also breaks the company's folder rules.

### Option B: modular monolith
One deployable. One folder per domain (`model.ts`, `service.ts`, `router.ts`). Each module owns its collections and others call its `service.ts`.
- Pros: one process and one developer suit it. A single Insights module keeps all totals equal. It matches the company standard and the starter.
- Cons: boundaries are kept by discipline and review, not by the network.

### Option C: microservices
A service and database per domain.
- Pros: independent scaling and releases.
- Cons: for one user and one developer it adds network hops, several deployments, and harder consistency. MongoDB on a single server has no transactions, so cross-service changes such as category delete would be fragile.

### Option D: hybrid
Not proposed. No domain has a security, load or technology reason to be separate. Groq is already external.

| Criteria | A Monolith | B Modular monolith | C Microservices |
|---|---|---|---|
| Team size and skills (1 dev) | good | good | weak: too much to run |
| Load and peaks (1 user) | good | good | weak: no benefit |
| How often parts change | weak: tangled | good | good |
| Data that must never be wrong (totals) | weak: logic copied | good: one calculation | weak: spread across services |
| Time to first release | good | good | weak |
| Cost to run | good | good | weak |
| Ease of operating | good | good | weak |

## Recommended architecture

Option B, as the company standard requires. One Express API holds six modules under `api/src/<feature>/`. It talks to MongoDB through `db.ts`, to Redis through `cache.ts`, and to Groq only through `outside.ts`. The React app in `web/` calls the API through `web/src/lib/api.ts`, with `/api` passed on by Vite. Everything runs on the presenter's laptop.

## Why this architecture

1. **One developer, one user (Q2, Q8, Q10):** one process is the least to build and run.
2. **Totals must match everywhere (R10, R27, R36):** Insights is the only module that calculates totals. Home, Insights and Chat all call it, so they cannot disagree.
3. **Data safety (R49, Q7):** category delete is a Categories rule that asks Transactions to move records. No cross-module table access.
4. **AI is not trusted with numbers (R33, R36):** Chat asks Groq only to interpret. Our own code validates and calculates.
5. **Speed (Q3, Q4):** a few thousand records per user are fine with indexed aggregation, with a short cache on top.
6. **Possible later growth (Q9):** modules with clear interfaces can be pulled out if needed.

What we lose with the others:
- **A:** duplicated totals logic and a messy, hard-to-test codebase.
- **C:** extra operating effort and fragile multi-step changes, with no gain for one user.

## Components

```mermaid
flowchart LR
  Browser[React web app] -->|/api REST| App[Express app.ts]
  App --> Auth[auth]
  App --> Tx[transactions]
  App --> Cat[categories]
  App --> Ins[insights]
  App --> Chat[chat]
  App --> Demo[demo]
  Tx --> Cat
  Cat --> Tx
  Ins --> Tx
  Ins --> Cat
  Chat --> Ins
  Chat --> Cat
  Chat --> Tx
  Demo --> Tx
  Demo --> Cat
  Demo --> Chat
  Auth --> Cache[(Redis via cache.ts)]
  Ins --> Cache
  Chat --> Cache
  Tx --> DB[(MongoDB via db.ts)]
  Cat --> DB
  Chat --> DB
  Auth --> DB
  Chat --> Out[outside.ts] --> Groq[Groq API]
```

- **auth:** checks `admin`/`admin` against a salted hash stored at start-up. It issues a session token kept in Redis for 24 hours. Middleware guards every `/api` route except login.
- **transactions:** Zod checks (amount over zero, at most two decimals, no future date in Indian time, category valid for the type). It stores integer paise.
- **categories:** seeds ready-made categories at start, enforces unique names per type, and runs delete in a safe order.
- **insights:** the aggregation queries, the 5-minute cache, and the "forget totals" call. Transactions and Categories trigger it on every change.
- **chat:** builds the Groq request, validates its answer, and refuses advice requests. It keeps a 20-per-minute counter and stores chats.
- **demo:** sample data and clear-all (after confirmation).
- **web:** pages Login, Home, Transactions, Insights, Chat, Categories, Settings. It uses theme tokens only and shows all four states on each page.

## Data ownership

| Data | Owner | How others get it |
|---|---|---|
| Transactions | transactions | `service.ts` functions: list, aggregate, move category, count by category |
| Categories | categories | `service.ts`: list by type, find, validate |
| Chats | chat | Only the demo module asks it to clear |
| Totals (cache) | insights | Other modules call insights and never read the cache directly |
| Sessions, rate counters | auth, chat | Only through `cache.ts`, with the `expenseiq-poc:` prefix |

How data that must never be wrong stays right:
- Amounts are integer paise. Totals always come from MongoDB, never from the AI or the browser.
- Unique indexes on category name plus type. The API repeats every page check (R21).
- Category delete order: move transactions to Others first, then delete the category, then forget the cached totals. Stopping halfway loses nothing, and a retry finishes it.
- Cached totals are forgotten on every transaction or category change.
- "Today" and "now" come from `clock.ts`, in Indian time.

## Deployment

- Presenter's laptop: web and API through `npm run dev`; Redis from `docker-compose.yml`; MongoDB reached through `MONGODB_URI`.
- Settings (`MONGODB_URI`, `GROQ_API_KEY`, `AI_MODEL`) come from the environment and are listed in `needs.json`. Groq's host is listed as an allowed outside address. `.env.example` has no real values.
- No scaling is needed. The app starts with every secret empty; chat alone then says it is unavailable (R40).

## Security and quality

- **Sign-in:** an httpOnly cookie token whose session lives in Redis. All routes are refused without it (R5). The demo login is for local use only and must be replaced before any online use.
- **Input:** Zod on every body and query, with plain-sentence messages.
- **Sensitive data:** notes and chat text are never logged. Request logs hold method, path and status only. Per Q5, chat text goes to Groq unchanged.
- **Secrets:** the Groq key stays in the API and never goes to the browser or logs.
- **Targets:** every page and chat answer under 5 seconds (Q4). The Groq call has a 5-second timeout.
- **Quality:** vitest with at least 80% coverage; tests use `script([...])` for the AI, never a real service. WCAG 2.1 AA contrast, no colour-only meaning, no sideways scrolling at 360 px.
- **Monitoring:** only error logs and a health route. Enough for a laptop demo.

## Risks and how it can evolve

| Risk | Response |
|---|---|
| Groq slow, down or wrong | Timeout, clear message, our own validation; the rest of the app is unaffected |
| Redis stopped | Sign-in and totals cache stop; a clear error says Redis is needed |
| Personal details sent to Groq (Q5) | Accepted by you; see D4 |
| Module boundaries blurred over time | Rule: only import another module's `service.ts` |

Signals for splitting a module later:
- **Chat as its own service:** AI calls hold up other requests, or its release pace clearly differs.
- **Insights:** aggregations regularly take over 1 second at tens of thousands of records.
- **Auth:** real accounts are introduced, or the app goes public.

## Decisions for you

- D1 (AI suggestion, Q3): size for up to a few thousand transactions per user, with indexed aggregation and a 5-minute cache. Alternative: tens of thousands, which would add stronger indexes and pre-computed monthly totals. Changing it adds work but no new parts.
- D2: the database is MongoDB, as the company standard says, not SQLite. `MONGODB_URI` is an environment setting; the idea named Atlas but Q1 says laptop only. AI suggestion: use a local MongoDB on the laptop with the `expenseiq_poc` name check restored, and use Atlas only if you want it. Please update the questions file, which still says Python.
- D3 (AI suggestion): Chat answers are written by our code from calculated numbers, and Groq only reads the question. Alternative: Groq words the answer, with our numbers checked afterwards. That reads more naturally but adds a check and sends more data out.
- D4: Q5 sends text to Groq untouched. We follow your answer. The cost is that personal details typed into a note or chat go to a third party. AI suggestion: add a one-line notice on the Chat page, without changing what is sent.
- D5 (AI suggestion): if Redis is down, sign-in is refused with a clear message rather than keeping sessions in MongoDB. This keeps one place for sessions. Alternative: store sessions in MongoDB, which adds code for a demo.
