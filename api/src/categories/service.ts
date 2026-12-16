// Category rules: ready-made ones are protected, own ones need unique names per type (R43-R50).
import mongoose from 'mongoose'
import { forget } from '../cache.ts'
import { HttpError } from '../errors.ts'
import { countInCategory, moveToCategory } from '../transactions/service.ts'
import { Category, type CategoryType } from './model.ts'

export interface CategoryView {
  id: string
  name: string
  type: CategoryType
  icon: string
  color: string
  isBuiltIn: boolean
}

interface CategoryRow {
  _id: unknown
  ownerId?: string | null
  name: string
  type: CategoryType
  icon: string
  color: string
  isBuiltIn: boolean
}

export const DUPLICATE_MESSAGE = 'A category with this name already exists.'
const READY_MADE_MESSAGE = 'Ready-made categories cannot be changed or deleted.'
const MONGO_DUPLICATE_KEY = 11000

const READY_MADE: Array<{ name: string; type: CategoryType; icon: string; color: string }> = [
  { name: 'Food & Dining', type: 'expense', icon: 'utensils', color: '#C2410C' },
  { name: 'Shopping', type: 'expense', icon: 'bag', color: '#BE185D' },
  { name: 'Transport', type: 'expense', icon: 'bus', color: '#1D4ED8' },
  { name: 'Entertainment', type: 'expense', icon: 'film', color: '#7E22CE' },
  { name: 'Bills & Utilities', type: 'expense', icon: 'receipt', color: '#B45309' },
  { name: 'Health', type: 'expense', icon: 'heart', color: '#B91C1C' },
  { name: 'Travel', type: 'expense', icon: 'plane', color: '#0E7490' },
  { name: 'Groceries', type: 'expense', icon: 'cart', color: '#15803D' },
  { name: 'Subscriptions', type: 'expense', icon: 'repeat', color: '#4338CA' },
  { name: 'Salary', type: 'income', icon: 'wallet', color: '#1F7A6B' },
  { name: 'Other Income', type: 'income', icon: 'coins', color: '#4D7C0F' },
  { name: 'Others', type: 'both', icon: 'tag', color: '#475569' },
]

function nameKeyOf(name: string): string {
  return name.trim().toLowerCase()
}

function toView(row: CategoryRow): CategoryView {
  return {
    id: String(row._id),
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    isBuiltIn: row.isBuiltIn,
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === MONGO_DUPLICATE_KEY
}

/** Why: a person's totals may group by category, so any category change must drop saved totals. */
async function forgetTotals(ownerId: string): Promise<void> {
  await forget(`totals:${ownerId}`)
}

/** Why: the ready-made rows are made on first use, so a fresh or emptied database still has them. */
async function ensureReadyMade(): Promise<void> {
  if ((await Category.countDocuments({ isBuiltIn: true })) === READY_MADE.length) return
  for (const item of READY_MADE) {
    try {
      await Category.updateOne(
        { ownerId: null, type: item.type, nameKey: nameKeyOf(item.name) },
        { $setOnInsert: { ...item, nameKey: nameKeyOf(item.name), isBuiltIn: true } },
        { upsert: true },
      )
    } catch (error) {
      // Another request made the same row at the same moment, which is fine.
      if (!isDuplicateKeyError(error)) throw error
    }
  }
}

/** Ready-made categories first, then the person's own, each group in a steady order. */
export async function listCategories(ownerId: string): Promise<CategoryView[]> {
  await ensureReadyMade()
  const rows = await Category.find({ ownerId: { $in: [null, ownerId] } }).lean()
  const order = (row: CategoryRow): number => READY_MADE.findIndex((item) => item.name === row.name)
  const builtIn = rows.filter((row) => row.isBuiltIn).sort((a, b) => order(a) - order(b))
  const own = rows.filter((row) => !row.isBuiltIn).sort((a, b) => String(a._id).localeCompare(String(b._id)))
  return [...builtIn, ...own].map(toView)
}

/** Why: Others is both types, so a name equal to it is taken for expenses and for income. */
async function refuseDuplicate(
  ownerId: string,
  name: string,
  type: CategoryType,
  exceptId?: string,
): Promise<void> {
  const filter: Record<string, unknown> = {
    ownerId: { $in: [null, ownerId] },
    nameKey: nameKeyOf(name),
    type: { $in: [type, 'both'] },
  }
  if (exceptId) filter._id = { $ne: exceptId }
  if (await Category.exists(filter)) throw new HttpError(409, DUPLICATE_MESSAGE)
}

/** Add a category of the person's own. */
export async function createCategory(
  ownerId: string,
  input: { name: string; type: 'expense' | 'income'; icon: string; color: string },
): Promise<CategoryView> {
  await ensureReadyMade()
  await refuseDuplicate(ownerId, input.name, input.type)
  try {
    const created = await Category.create({ ...input, ownerId, nameKey: nameKeyOf(input.name) })
    await forgetTotals(ownerId)
    return toView(created.toObject())
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new HttpError(409, DUPLICATE_MESSAGE)
    throw error
  }
}

/** Why: another person's category answers 404, the same as one that does not exist (R57). */
async function findVisible(ownerId: string, id: string): Promise<CategoryRow> {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Category not found.')
  await ensureReadyMade()
  const row = await Category.findOne({ _id: id, ownerId: { $in: [null, ownerId] } }).lean()
  if (!row) throw new HttpError(404, 'Category not found.')
  return row
}

/** Change the name, icon or colour of one of the person's own categories. */
export async function updateCategory(
  ownerId: string,
  id: string,
  changes: { name?: string; icon?: string; color?: string },
): Promise<CategoryView> {
  const current = await findVisible(ownerId, id)
  if (current.isBuiltIn) throw new HttpError(403, READY_MADE_MESSAGE)
  if (changes.name !== undefined) await refuseDuplicate(ownerId, changes.name, current.type, id)
  const update = { ...changes, ...(changes.name === undefined ? {} : { nameKey: nameKeyOf(changes.name) }) }
  try {
    const saved = await Category.findOneAndUpdate({ _id: id, ownerId }, update, { returnDocument: 'after' }).lean()
    if (!saved) throw new HttpError(404, 'Category not found.')
    await forgetTotals(ownerId)
    return toView(saved)
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new HttpError(409, DUPLICATE_MESSAGE)
    throw error
  }
}

/**
 * Why: other features (transactions) pick a category by name or id and must never reach into this
 * module's data; returns undefined when it does not exist, is not visible, or does not fit the type.
 */
export async function findCategoryForType(
  ownerId: string,
  reference: string,
  type: 'expense' | 'income',
): Promise<CategoryView | undefined> {
  const all = await listCategories(ownerId)
  const wanted = nameKeyOf(reference)
  const fits = (item: CategoryView): boolean => item.type === type || item.type === 'both'
  return all.find((item) => fits(item) && (item.id === reference || nameKeyOf(item.name) === wanted))
}

/** Why: lists show a category's name and colour, and the category module owns that data. */
export async function categoriesById(ownerId: string, ids: string[]): Promise<Map<string, CategoryView>> {
  const all = await listCategories(ownerId)
  return new Map(all.filter((item) => ids.includes(item.id)).map((item) => [item.id, item]))
}

/** Why: "Clear all data" removes the person's own categories but must keep the ready-made ones. */
export async function deleteOwnCategories(ownerId: string): Promise<void> {
  await Category.deleteMany({ ownerId, isBuiltIn: false })
  await forgetTotals(ownerId)
}

/** Why: the box and the delete both need the same rule that only the person's own categories can go. */
async function findDeletable(ownerId: string, id: string): Promise<CategoryRow> {
  const current = await findVisible(ownerId, id)
  if (current.isBuiltIn) throw new HttpError(403, READY_MADE_MESSAGE)
  return current
}

/** Why: the person must be told how many transactions will move to Others before they confirm. */
export async function categoryImpact(ownerId: string, id: string): Promise<{ transactionCount: number }> {
  const current = await findDeletable(ownerId, id)
  return { transactionCount: await countInCategory(ownerId, String(current._id)) }
}

/**
 * Why: transactions must never be lost, so they move to Others first; if this stops halfway the
 * category still exists and a retry finishes the job.
 */
export async function deleteCategory(ownerId: string, id: string): Promise<{ movedCount: number }> {
  const current = await findDeletable(ownerId, id)
  const others = await Category.findOne({ isBuiltIn: true, nameKey: 'others' }).lean()
  if (!others) throw new HttpError(500, 'Something went wrong. Try again.')
  const movedCount = await moveToCategory(ownerId, String(current._id), String(others._id))
  await Category.deleteOne({ _id: id, ownerId })
  await forgetTotals(ownerId)
  return { movedCount }
}
