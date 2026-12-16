// Redis, for what may be forgotten: sessions, saved totals, counting requests. Its address comes
// from REDIS_URL. Every key starts with PREFIX, so the app never touches anyone else's keys.
import { createClient } from 'redis'

export const PREFIX = 'expenseiq-poc:'
let client: ReturnType<typeof createClient> | undefined

export async function connectCache(): Promise<void> {
  const url = process.env.REDIS_URL
  if (!url) throw new Error('REDIS_URL is not set: give the address of a Redis server')
  client = createClient({ url })
  client.on('error', (error: Error) => console.error(`Redis: ${error.message}`))
  await client.connect()
}

export async function closeCache(): Promise<void> {
  await client?.close()
  client = undefined
}

/** Lets a feature say "Redis isn't running" at once, instead of waiting on a command that queues. */
export function cacheIsReady(): boolean {
  return client?.isReady === true
}

function redis():ReturnType<typeof createClient> {
  if (!client) throw new Error('Redis is not connected yet')
  return client
}

/** What was saved under `key`, or undefined when there is nothing or its time is up. */
export async function read<T>(key: string): Promise<T | undefined> {
  const text = await redis().get(PREFIX + key)
  return text === null ? undefined : (JSON.parse(String(text)) as T)
}

export async function save(key: string, value: unknown, seconds: number): Promise<void> {
  await redis().set(PREFIX + key, JSON.stringify(value), { expiration: { type: 'EX', value: seconds } })
}

/** Forget every key that starts with `start`: one key, or a group such as 'totals:'. */
export async function forget(start: string): Promise<void> {
  const literal = (PREFIX + start).replace(/[\\*?[\]]/g, '\\$&')
  for await (const keys of redis().scanIterator({ MATCH: `${literal}*`, COUNT: 200 })) {
    if (keys.length > 0) await redis().del(keys)
  }
}

/** Count one more use of `key` and return how many there were in this period of `seconds`. */
export async function count(key: string, seconds: number): Promise<number> {
  const answers = await redis()
    .multi()
    .incr(PREFIX + key)
    .expire(PREFIX + key, seconds, 'NX')
    .exec()
  return Number(answers[0])
}
