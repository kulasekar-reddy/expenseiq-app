// Chat endpoints. Every route sits behind the session guard (see app.ts).
import type { Response } from 'express'
import { Router } from 'express'
import { z } from 'zod'
import type { Session } from '../auth/service.ts'
import { HttpError } from '../errors.ts'
import { SUGGESTED_QUESTIONS } from './questions.ts'
import { interpretMessage } from './service.ts'

const messageBody = z.object({
  message: z
    .string('Type a message.')
    .trim()
    .min(1, 'Type a message.')
    .max(500, 'A message can have at most 500 characters.'),
})

export const chatRouter = Router()

/** Why: the page offers the same fixed questions to everyone, so they come from one list. */
chatRouter.get('/suggestions', (_request, response: Response) => {
  response.json(SUGGESTED_QUESTIONS)
})

/** Why: the page shows the first sentence as it is, so a bad body becomes a 400 with a plain sentence. */
chatRouter.post('/interpret', async (request, response: Response) => {
  const parsed = messageBody.safeParse(request.body ?? {})
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Type a message.', 'message')
  const ownerId = (response.locals.session as Session).ownerId
  response.json(await interpretMessage(ownerId, parsed.data.message))
})
