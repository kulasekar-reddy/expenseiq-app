// Demo data endpoints. Every route sits behind the session guard (see app.ts).
import type { Response } from 'express'
import { Router } from 'express'
import type { Session } from '../auth/service.ts'
import { HttpError } from '../errors.ts'
import { clearAllData, loadSampleData } from './service.ts'

export const CONFIRM_REQUIRED_MESSAGE = 'Confirm before clearing all data.'

function ownerIdOf(response: Response): string {
  return (response.locals.session as Session).ownerId
}

export const demoRouter = Router()

demoRouter.post('/sample', async (_request, response) => {
  await loadSampleData(ownerIdOf(response))
  response.json({ ok: true })
})

/** Why: clearing is permanent, so the API itself refuses unless the request says the person confirmed. */
demoRouter.post('/clear', async (request, response) => {
  const confirmed = (request.body as { confirm?: unknown } | undefined)?.confirm === true
  if (!confirmed) throw new HttpError(400, CONFIRM_REQUIRED_MESSAGE)
  await clearAllData(ownerIdOf(response))
  response.json({ ok: true })
})
