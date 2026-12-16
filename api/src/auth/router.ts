// Sign-in, sign-out and "who am I" endpoints, plus the guard every other route uses.
import type { NextFunction, Request, Response } from 'express'
import { Router } from 'express'
import { z } from 'zod'
import { HttpError } from '../errors.ts'
import {
  checkLogin,
  endSession,
  findSession,
  SESSION_SECONDS,
  startSession,
  type Session,
} from './service.ts'

const COOKIE_NAME = 'expenseiq_session'
const NOT_SIGNED_IN = 'Sign in to continue.'

const loginBody = z.object({
  username: z.string('Enter your username.').trim().min(1, 'Enter your username.'),
  password: z.string('Enter your password.').min(1, 'Enter your password.'),
})

function tokenFrom(request: Request): string | undefined {
  const cookies = (request.headers.cookie ?? '').split(';')
  for (const cookie of cookies) {
    const [name, ...rest] = cookie.trim().split('=')
    if (name === COOKIE_NAME) return rest.join('=')
  }
  return undefined
}

function setCookie(response: Response, token: string, seconds: number): void {
  response.append(
    'Set-Cookie',
    `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}`,
  )
}

/** Why: one guard in front of every data route, so no page can forget to check (R5). */
export async function requireSession(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const session = await findSession(tokenFrom(request))
  if (!session) throw new HttpError(401, NOT_SIGNED_IN)
  response.locals.session = session
  next()
}

export const authRouter = Router()

authRouter.post('/login', async (request, response) => {
  const parsed = loginBody.safeParse(request.body ?? {})
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Enter your details.')
  const { username, password } = parsed.data
  const ownerId = await checkLogin(username, password)
  if (!ownerId) throw new HttpError(401, 'Wrong username or password.')
  setCookie(response, await startSession(ownerId, username), SESSION_SECONDS)
  response.json({ username })
})

authRouter.post('/logout', requireSession, async (request, response) => {
  await endSession(tokenFrom(request) ?? '')
  setCookie(response, '', 0)
  response.status(204).end()
})

authRouter.get('/me', requireSession, (_request, response) => {
  const session = response.locals.session as Session
  response.json({ username: session.username })
})
