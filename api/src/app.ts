// The API. Each feature is its own folder under src/ with a `router`, added below.
import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import { ZodError } from 'zod'
import { authRouter, requireSession } from './auth/router.ts'
import { categoriesRouter } from './categories/router.ts'
import { chatRouter } from './chat/router.ts'
import { demoRouter } from './demo/router.ts'
import { HttpError } from './errors.ts'
import { insightsRouter } from './insights/router.ts'
import { logRequests } from './requestLog.ts'
import { transactionsRouter } from './transactions/router.ts'

export async function createApp(): Promise<Express> {
  const app = express()
  app.disable('x-powered-by')
  app.use(logRequests)
  app.use(express.json({ limit: '1mb' }))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })

  app.use('/api/auth', authRouter)

  if (process.env.TEST_MODE === '1') {
    const { testRouter } = await import('./testmode.ts')
    app.use('/api/test', testRouter)
  }

  // Feature routers go here, always behind the session guard (R5):
  //   app.use('/api/things', requireSession, thingsRouter)
  app.use('/api/categories', requireSession, categoriesRouter)
  app.use('/api/transactions', requireSession, transactionsRouter)
  app.use('/api/insights', requireSession, insightsRouter)
  app.use('/api/chat', requireSession, chatRouter)
  app.use('/api/demo', requireSession, demoRouter)

  app.use('/api', () => {
    throw new HttpError(404, 'Not found')
  })
  app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
    const { status, detail } = explain(error)
    if (status === 500) console.error(error)
    const field = error instanceof HttpError ? error.field : undefined
    response.status(status).json(field ? { detail, field } : { detail })
  })
  return app
}

/** What the page may show. Anything unexpected stays in the server log. */
function explain(error: unknown): { status: number; detail: string } {
  if (error instanceof HttpError) return { status: error.status, detail: error.message }
  if (error instanceof ZodError) {
    return { status: 422, detail: error.issues[0]?.message ?? 'Something is missing or wrong.' }
  }
  const status = (error as { status?: unknown } | null)?.status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return { status, detail: 'The request could not be read.' }
  }
  return { status: 500, detail: 'Something went wrong. Try again.' }
}
