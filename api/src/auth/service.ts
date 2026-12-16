// Sign-in rules: check the demo login, and keep sessions in Redis for 24 hours.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { cacheIsReady, forget, read, save } from '../cache.ts'
import { now } from '../clock.ts'
import { HttpError } from '../errors.ts'
import { User } from './model.ts'

// The demo login is shown on the login page on purpose (R1). It must be replaced before any
// public use.
const DEMO_USERNAME = 'admin'
const DEMO_PASSWORD = 'admin'
const SESSION_SECONDS = 24 * 60 * 60
const KEY_LENGTH = 64

export const REDIS_DOWN_MESSAGE = "Sign-in needs Redis, which isn't running."

export interface Session {
  ownerId: string
  username: string
  expiresAt: number
}

function hashPassword(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, (error, key) => (error ? reject(error) : resolve(key)))
  })
}

/** Why: the demo user lives in the database like a real one, so it is made on first use. */
async function ensureDemoUser(): Promise<void> {
  if (await User.exists({ username: DEMO_USERNAME })) return
  const salt = randomBytes(16).toString('hex')
  const passwordHash = (await hashPassword(DEMO_PASSWORD, salt)).toString('hex')
  await User.updateOne(
    { username: DEMO_USERNAME },
    { $setOnInsert: { passwordHash, salt } },
    { upsert: true },
  )
}

/** Returns the user's id when the details are right, otherwise undefined. */
export async function checkLogin(username: string, password: string): Promise<string | undefined> {
  await ensureDemoUser()
  const user = await User.findOne({ username }).lean()
  if (!user) return undefined
  const given = await hashPassword(password, user.salt)
  const stored = Buffer.from(user.passwordHash, 'hex')
  return given.length === stored.length && timingSafeEqual(given, stored) ? String(user._id) : undefined
}

function requireCache(): void {
  if (!cacheIsReady()) throw new HttpError(503, REDIS_DOWN_MESSAGE)
}

/** Start a 24 hour session and return its secret token. */
export async function startSession(ownerId: string, username: string): Promise<string> {
  requireCache()
  const token = randomBytes(32).toString('hex')
  const session: Session = { ownerId, username, expiresAt: now().getTime() + SESSION_SECONDS * 1000 }
  await save(`session:${token}`, session, SESSION_SECONDS)
  return token
}

/** The session behind a token, or undefined when it is unknown or over 24 hours old. The time is
 * checked with our own clock as well as Redis's, so tests can move it. */
export async function findSession(token: string | undefined): Promise<Session | undefined> {
  if (!token) return undefined
  requireCache()
  const session = await read<Session>(`session:${token}`)
  if (!session) return undefined
  if (now().getTime() >= session.expiresAt) {
    await forget(`session:${token}`)
    return undefined
  }
  return session
}

/** End a session so its token stops working at once. */
export async function endSession(token: string): Promise<void> {
  requireCache()
  await forget(`session:${token}`)
}

export { SESSION_SECONDS }
