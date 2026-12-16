// Insights endpoints. Every route sits behind the session guard (see app.ts).
import { Router } from 'express'
import type { Session } from '../auth/service.ts'
import { homeSummary } from './service.ts'

export const insightsRouter = Router()

insightsRouter.get('/home', async (_request, response) => {
  const { ownerId } = response.locals.session as Session
  response.json(await homeSummary(ownerId))
})
