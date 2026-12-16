// Only exists while tests run: empty databases for each test, a clock that can be moved, and
// outside services that answer what the test says.
import { Router } from 'express'
import { z } from 'zod'
import { forget } from './cache.ts'
import { moveTo, today } from './clock.ts'
import { emptyDb } from './db.ts'
import { script } from './outside.ts'

export const testRouter = Router()

export async function reset(): Promise<void> {
  moveTo(null)
  script([])
  await Promise.all([emptyDb(), forget('')])
}

testRouter.post('/reset', async (_request, response) => {
  await reset()
  response.json({ status: 'reset' })
})

testRouter.post('/clock', (request, response) => {
  moveTo(z.object({ day: z.iso.date() }).parse(request.body).day)
  response.json({ today: today() })
})

testRouter.post('/outside', (request, response) => {
  const { answers } = z.object({ answers: z.array(z.unknown()) }).parse(request.body)
  script(answers)
  response.json({ answers: answers.length })
})
