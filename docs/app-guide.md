# How this app is put together

Two parts in one repository, and two databases. The browser talks only to the web part, which passes
`/api` on.

| Part | Folder | Built with |
|---|---|---|
| Web | `web/` | React, TypeScript, Vite, Tailwind |
| API | `api/` | Node.js, TypeScript, Express 5, Mongoose, Zod |
| Data | MongoDB | everything that must be kept |
| Cache | Redis | what may be forgotten: sessions, saved totals, counting requests |

## API: one folder per feature

```
api/src/<feature>/model.ts      Mongoose schemas and models
api/src/<feature>/service.ts    the rules; knows nothing about HTTP
api/src/<feature>/router.ts     the endpoints; checks what comes in with Zod
api/tests/<feature>.test.ts     tests with supertest and `app` from ./setup.ts
```

- Add each router in `api/src/app.ts`: `app.use('/api/<feature>', featureRouter)`. That also makes its
  models known before the app connects.
- Node runs the TypeScript as it is, with no build step. Write imports with the ending
  (`'./model.ts'`), use `import type` for types, and don't use `enum`, `namespace` or constructor
  parameter properties.
- Check bodies and queries with Zod, and give every rule a plain sentence:
  `z.string().min(1, 'Name is required.')`. The page shows the first one as it is.
- Refuse with `throw new HttpError(409, 'plain sentence')`. Errors in async handlers are caught.
- `api/src/db.ts` connects to MongoDB and `api/src/cache.ts` to Redis. Nothing else does. Never write a
  database address in the code, not even as a default: a person's own databases may run on this
  computer.
- Put rules that must always hold in the database too: `unique` indexes, `required`, and updates that
  check and change in one step (`findOneAndUpdate` with the condition in the filter). Don't use
  transactions: a single MongoDB server has none. Order the steps so that stopping halfway loses
  nothing.
- Send plain objects (`.lean()`) with `id` as a text, never Mongoose documents or `_id`.
- `cache.ts` has `save`, `read`, `forget` and `count`. Forget saved totals on every change to what they
  are made of.
- Ask `clock.ts` for today and now (`today()`, `now()`), never `new Date()` or `Date.now()`, and don't
  use Mongoose's `timestamps`: tests move that clock to check what happens when a date has passed.
- Money is stored as whole cents or paise (an integer), never with decimals. Days are ISO texts.

## Services outside the app, and settings a person fills in

For an AI chat, mail, payments, maps and so on. `api/src/outside.ts` is the only way out:
`setting('NAME')` reads a setting and `await call(...)` calls a service over https.

- List every setting and every address in `needs.json` in the same change. Idea2Ship shows that list
  to the person when they start the app, and asks for what is in it. Nothing else can be reached.

```json
{
  "settings": [{"name": "MAIL_API_KEY", "label": "Mail key", "why": "Sends the reminders",
                "secret": true, "required": false, "get": "https://example.com/keys"},
               {"name": "MAIL_FROM", "label": "Sender address", "default": "hello@example.com"}],
  "hosts": [{"host": "api.example.com", "why": "Sends the reminders"}]
}
```

- `label` and `why` are read by a person who doesn't know the code. Give a `default` to everything
  that can have one; never to a secret. `required` is only for what the whole app can't start without.
- The app must start and work with every secret empty. Only the feature that needs it says, in plain
  words, that it isn't available. Catch `Unavailable` for the same reason.
- Never trust an answer: check each field. An AI may interpret words, but our own code calculates.
- Secrets stay in the API: never send one to the browser, log it or write it in a file.
- Tests never call a real service. `script([...])` sets the answers in unit tests.

## Web

```
web/src/pages/<Name>Page.tsx    one file per page, added as a route in App.tsx
web/src/components/ui.tsx       shared building blocks: use them, extend them
web/src/components/Layout.tsx   the header and main navigation
web/src/lib/api.ts              the only place that calls the API
web/src/theme.css               design tokens; generated, don't edit
```

- Use token classes (`bg-primary`, `text-muted`, `border-border`), never raw colours.
- Every page handles four states: loading, empty, error and filled.
- Every input has a visible label, and every button says what it does.

## Tests

- Unit tests sit next to their part (`api/tests`, `web/src/**/*.test.tsx`).
- The API's tests start a MongoDB and a Redis of their own and empty them before each test.
- `tests/idea2ship/` holds the acceptance tests Idea2Ship writes. Don't edit them.
- `POST /api/test/reset` empties the databases, `POST /api/test/clock` moves the clock and
  `POST /api/test/outside` sets what outside services answer. They exist only when `TEST_MODE=1`.
  `tests/support.ts` has helpers for all three.
- `npm run dev` starts both parts for a person who works on the code. Idea2Ship starts them itself.
