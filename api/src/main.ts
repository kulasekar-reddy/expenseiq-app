// Starts the API: node src/main.ts --port 8000
import { parseArgs } from 'node:util'
import { createApp } from './app.ts'
import { closeCache, connectCache } from './cache.ts'
import { closeDb, connectDb } from './db.ts'

const { values } = parseArgs({ options: { port: { type: 'string', default: '8000' } } })

const app = await createApp()          // before connecting, so every model is known
await connectDb()
await connectCache()
const server = app.listen(Number(values.port), '127.0.0.1', () => {
  console.log(`The API listens on port ${values.port}`)
})

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close()
    void Promise.allSettled([closeDb(), closeCache()]).then(() => process.exit(0))
  })
}
