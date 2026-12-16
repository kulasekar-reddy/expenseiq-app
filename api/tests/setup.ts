// Every test starts with empty databases, on the real day, with no outside service available.
import type { Express } from 'express'
import { afterAll, beforeAll, beforeEach } from 'vitest'
import { createApp } from '../src/app.ts'
import { closeCache, connectCache } from '../src/cache.ts'
import { closeDb, connectDb } from '../src/db.ts'
import { reset } from '../src/testmode.ts'

/** The API, for `request(app).get('/api/things')`. */
export let app: Express

beforeAll(async () => {
  app = await createApp()
  await connectDb()
  await connectCache()
})
beforeEach(reset)
afterAll(async () => {
  await Promise.all([closeDb(), closeCache()])
})
