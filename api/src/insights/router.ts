// Insights endpoints. Every route sits behind the session guard (see app.ts).
import { Router } from 'express'
import type { Session } from '../auth/service.ts'
import { categoryBreakdown, dailySpending, homeSummary, monthlySpending } from './service.ts'

export const insightsRouter = Router()

insightsRouter.get('/home', async (_request, response) => {
  const { ownerId } = response.locals.session as Session
  response.json(await homeSummary(ownerId))
})

/** Why: a query value that isn't plain text must reach the service as an invalid date, not be ignored. */
function queryText(value: unknown): string | undefined {
  if (value === undefined) return undefined
  return typeof value === 'string' ? value : ''
}

insightsRouter.get('/monthly', async (_request, response) => {
  const { ownerId } = response.locals.session as Session
  response.json(await monthlySpending(ownerId))
})

insightsRouter.get('/daily', async (request, response) => {
  const { ownerId } = response.locals.session as Session
  response.json(await dailySpending(ownerId, queryText(request.query.from), queryText(request.query.to)))
})

insightsRouter.get('/categories', async (request, response) => {
  const { ownerId } = response.locals.session as Session
  response.json(await categoryBreakdown(ownerId, queryText(request.query.from), queryText(request.query.to)))
})
