// Transaction endpoints. Every route sits behind the session guard (see app.ts).
import type { Response } from 'express'
import { Router } from 'express'
import { z } from 'zod'
import type { Session } from '../auth/service.ts'
import { HttpError } from '../errors.ts'
import { TRANSACTION_TYPES } from './model.ts'
import { createTransaction, deleteTransaction, listTransactions, updateTransaction } from './service.ts'

// The amount may arrive as rupees text or a number; the service checks it exactly as text.
const amountRule = z
  .union([z.string(), z.number()], 'Enter the amount as a number.')
  .transform((value) => (typeof value === 'number' ? String(value) : value))

const createBody = z.object({
  type: z.enum(TRANSACTION_TYPES, 'Choose expense or income.'),
  amount: amountRule,
  category: z.string('Pick a category that fits this type.').trim().min(1, 'Pick a category that fits this type.'),
  date: z.string('Enter a valid date.'),
  note: z.string('The note must be text.').trim().max(200, 'The note can have at most 200 characters.').default(''),
})

/** Why: the page shows the first sentence as it is, so every bad body becomes a 400 naming the field. */
function parseWith<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {})
  if (parsed.success) return parsed.data
  const issue = parsed.error.issues[0]
  throw new HttpError(400, issue?.message ?? 'Check the details.', String(issue?.path[0] ?? ''))
}

// An edit may send any of the fields; the service merges them with the stored ones.
const updateBody = createBody.partial().extend({ note: createBody.shape.note.unwrap().optional() })

function parseBody(body: unknown): z.infer<typeof createBody> {
  return parseWith(createBody, body)
}

function ownerIdOf(response: Response): string {
  return (response.locals.session as Session).ownerId
}

export const transactionsRouter = Router()

const listQuery = z.object({
  search: z.string('Search must be text.').max(100, 'Search can have at most 100 characters.').optional(),
  type: z.enum(TRANSACTION_TYPES, 'Choose expense or income.').optional(),
  categoryId: z.string('Category must be text.').max(100, 'Category is too long.').optional(),
  from: z.string('Enter a valid date.').regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date.').optional(),
  to: z.string('Enter a valid date.').regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date.').optional(),
})

/** Why: the query string is user input, so it is checked like a body and refused with a plain sentence. */
function parseListQuery(query: unknown): z.infer<typeof listQuery> {
  const parsed = listQuery.safeParse(query ?? {})
  if (parsed.success) return parsed.data
  const issue = parsed.error.issues[0]
  throw new HttpError(400, issue?.message ?? 'Check the search.', String(issue?.path[0] ?? ''))
}

transactionsRouter.get('/', async (request, response) => {
  response.json(await listTransactions(ownerIdOf(response), parseListQuery(request.query)))
})

transactionsRouter.post('/', async (request, response) => {
  const input = parseBody(request.body)
  response.status(201).json(await createTransaction(ownerIdOf(response), input))
})

transactionsRouter.patch('/:id', async (request, response) => {
  const changes = parseWith(updateBody, request.body)
  response.json(await updateTransaction(ownerIdOf(response), String(request.params.id), changes))
})

transactionsRouter.delete('/:id', async (request, response) => {
  await deleteTransaction(ownerIdOf(response), String(request.params.id))
  response.status(204).end()
})
