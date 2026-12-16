# ExpenseIQ

Built with Idea2Ship. Needs [Node.js](https://nodejs.org) 24 or newer, MongoDB and Redis.

## Start it

1. Install: `npm install && npm --prefix api install && npm --prefix web install`
2. Copy `.env.example` to `.env` and fill it in. [needs.json](needs.json) says what each setting is for.
3. If you don't have MongoDB and Redis running: `docker compose up -d`
4. `npm run dev`, then open http://localhost:5173.

## Test it

```bash
npm --prefix api test
npm --prefix api run build
npm --prefix web test
npm --prefix web run build
```

The API's tests start their own MongoDB and Redis, so `mongod` and `redis-server` must be installed.
They never touch your data.

How the code is laid out: [docs/app-guide.md](docs/app-guide.md).
