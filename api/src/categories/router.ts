// Category endpoints. Every route sits behind the session guard (see app.ts).
import type { Response } from 'express'
import { Router } from 'express'
import { z } from 'zod'
import type { Session } from '../auth/service.ts'
import { HttpError } from '../errors.ts'
import { ICON_KEYS } from './icons.ts'
import { categoryImpact, createCategory, deleteCategory, listCategories, updateCategory } from './service.ts'

const nameRule = z
  .string('Enter a name.')
  .trim()
  .min(1, 'Enter a name.')
  .max(40, 'The name can have at most 40 characters.')
const iconRule = z.enum(ICON_KEYS, 'Pick an icon from the list.')
const colorRule = z.string('Pick a colour.').regex(/^#[0-9A-Fa-f]{6}$/, 'Pick a colour from the list.')

const createBody = z.object({
  name: nameRule,
  type: z.enum(['expense', 'income'], 'Choose expenses or income.'),
  icon: iconRule,
  color: colorRule,
})
const changeBody = z.object({
  name: nameRule.optional(),
  icon: iconRule.optional(),
  color: colorRule.optional(),
})

/** Why: the page shows the first sentence as it is, so every bad body becomes a 400 with one. */
function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {})
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Check the details.')
  return parsed.data
}

function ownerIdOf(response: Response): string {
  return (response.locals.session as Session).ownerId
}

export const categoriesRouter = Router()

categoriesRouter.get('/', async (_request, response) => {
  response.json(await listCategories(ownerIdOf(response)))
})

categoriesRouter.post('/', async (request, response) => {
  const input = parseBody(createBody, request.body)
  response.status(201).json(await createCategory(ownerIdOf(response), input))
})

categoriesRouter.patch('/:id', async (request, response) => {
  const changes = parseBody(changeBody, request.body)
  response.json(await updateCategory(ownerIdOf(response), String(request.params.id), changes))
})

categoriesRouter.get('/:id/impact', async (request, response) => {
  response.json(await categoryImpact(ownerIdOf(response), String(request.params.id)))
})

categoriesRouter.delete('/:id', async (request, response) => {
  response.json(await deleteCategory(ownerIdOf(response), String(request.params.id)))
})
