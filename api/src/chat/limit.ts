// The chat message limit (R41): at most 20 messages in any rolling minute, per person.
import { cacheIsReady, read, save } from '../cache.ts'
import { now } from '../clock.ts'
import { HttpError } from '../errors.ts'

export const MESSAGE_LIMIT = 20
export const WINDOW_MILLISECONDS = 60_000
export const TOO_FAST_MESSAGE = "You're sending messages too fast. Wait a minute and try again."
export const REDIS_DOWN_MESSAGE = "Chat needs Redis, which isn't running."

/** Why: the limit lives in Redis so it survives restarts; refused messages are not counted, so waiting a minute always works. */
export async function allowMessage(ownerId: string): Promise<void> {
  if (!cacheIsReady()) throw new HttpError(503, REDIS_DOWN_MESSAGE)
  const key = `chat-rate:${ownerId}`
  const nowMilliseconds = now().getTime()
  const recent = ((await read<number[]>(key)) ?? []).filter((sentAt) => sentAt > nowMilliseconds - WINDOW_MILLISECONDS)
  if (recent.length >= MESSAGE_LIMIT) throw new HttpError(429, TOO_FAST_MESSAGE)
  await save(key, [...recent, nowMilliseconds], WINDOW_MILLISECONDS / 1000)
}
