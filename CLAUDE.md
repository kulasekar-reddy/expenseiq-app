<!-- idea2ship:start -->
## Idea2Ship: how to work in this repo (generated; edit Company standards instead)
- Project: ExpenseIQ. Work only on the story you are given.
- Follow the existing code's conventions when they differ from the rules below, and say so.
- The api part is in `api/`. From the repo root, run only these: test `npm --prefix api test`, build `npm --prefix api run build`, add a package `npm --prefix api install <name>`.
- The web part is in `web/`. From the repo root, run only these: test `npm --prefix web test`, build `npm --prefix web run build`, add a package `npm --prefix web install <name>`.
- Never write files in `tests/idea2ship/`: it holds the acceptance tests Idea2Ship writes from the stories.
- Never commit, push, or touch files under .idea2ship*/.
- Build to the approved design in `docs/architecture/hld.md` and `docs/architecture/lld.md`: one module per domain, each owning its data; other domains are used only through their public interface. If a story can't be done that way, stop and say so.
- The person decided these themselves. Follow each one exactly and never use something else instead. If one can't be done in this app, say so in your summary:
  - Website built with React, TypeScript, Vite and Tailwind
  - API built with Node.js 24, TypeScript, Express and Mongoose
  - Database is MongoDB Atlas, using only a database named expenseiq_poc
  - Redis runs in local Docker at localhost:6379
  - Login sessions are kept in Redis for 24 hours
  - Cached totals are kept in Redis for 5 minutes
  - AI uses the Groq API, default model llama-3.3-70b-versatile
  - Read MONGODB_URI, GROQ_API_KEY and AI_MODEL from environment variables; never commit them or send them to the browser
  - Refuse to start if the database is not expenseiq_poc
  - All Redis keys start with expenseiq-poc:
  - Clear cached totals whenever a transaction or category changes
  - Store amounts as whole paise
  - The AI only interprets the message; the API checks its output and calculates every total from the database
  - npm run dev starts both the website and the API
  - Include a docker-compose.yml for Redis and an .env.example without real values
- Build what people see from the approved design: `docs/design/ux.md` (pages, navigation, flows, and the exact words for empty, loading and error states) and `docs/design/preview.html` (how each page looks; read its HTML and match the layout). Use the theme's token classes for every colour. Never edit `theme.css` or files in `docs/design/`.

Writing tone: plain english.
Design: follow the project's approved design. Where it says nothing: accessible (WCAG 2.1 AA), clear labels, visible focus.
Security & compliance:
- Validate all input in the API, not only in the page
- Passwords are stored only as salted hashes
- People see only the data the requirements let them see
- Personal data is never written to logs
Tech stack: typescript with Express; database mongodb; frontend react; hosting aws; CI github-actions.
Architecture: modular monolith, REST APIs.
Module / folder structure:
api/src/<feature>/            – model.ts (Mongoose), service.ts (rules), router.ts (HTTP)
api/src                       – app.ts adds every feature's router; db.ts; cache.ts (Redis)
api/tests                     – <feature>.test.ts
web/src/pages                 – <Name>Page.tsx, one per page
web/src/components            – shared building blocks (ui.tsx) and the layout
web/src/lib                   – the API client and helpers
web/src                       – App.tsx holds the routes
Style guide: strict TypeScript, ESLint + Prettier, no implicit any.
Coding rules:
- Small functions with one job; no function over ~40 lines
- Names say what things are; no abbreviations
- Every public function has a docstring/comment saying why, not what
- No duplicated logic; extract shared code
- Handle errors explicitly; never swallow exceptions
- No secrets, keys or passwords in code or config files
Tests: vitest, at least 80% coverage.
If the existing code already follows a different convention, follow the code and say so.
<!-- idea2ship:end -->
