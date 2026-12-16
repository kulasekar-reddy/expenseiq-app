// Transaction rules: amount, date, type and category checks (R11-R14, R21). Knows nothing about HTTP.
import mongoose from 'mongoose'
import { forget } from '../cache.ts'
import { categoriesById, findCategoryForType } from '../categories/service.ts'
import { now, today } from '../clock.ts'
import { HttpError } from '../errors.ts'
import { Transaction, type TransactionType } from './model.ts'

export interface TransactionInput {
  type: TransactionType
  amount: string
  category: string
  date: string
  note: string
}

export interface TransactionView {
  id: string
  type: TransactionType
  amount: string
  amountPaise: number
  categoryId: string
  category: string
  categoryColor: string
  categoryIcon: string
  date: string
  note: string
}

export const AMOUNT_ZERO_MESSAGE = 'Amount must be more than zero.'
export const AMOUNT_DECIMALS_MESSAGE = 'Amount can have at most two decimal places.'
export const AMOUNT_INVALID_MESSAGE = 'Enter the amount as a number.'
export const FUTURE_DATE_MESSAGE = "Date can't be in the future."
export const DATE_INVALID_MESSAGE = 'Enter a valid date.'
export const CATEGORY_MISFIT_MESSAGE = 'Pick a category that fits this type.'

export const TRANSACTION_NOT_FOUND_MESSAGE = 'Transaction not found.'

const PAISE_PER_RUPEE = 100

/** Why: money is kept as whole paise, so the rupees text is checked and converted exactly, never as a float. */
export function paiseFromRupees(amount: string): number {
  const text = amount.trim()
  if (!/^-?\d+(\.\d*)?$/.test(text)) throw new HttpError(400, AMOUNT_INVALID_MESSAGE, 'amount')
  const [whole = '0', fraction = ''] = text.replace('-', '').split('.')
  if (fraction.length > 2) throw new HttpError(400, AMOUNT_DECIMALS_MESSAGE, 'amount')
  const paise = Number(whole) * PAISE_PER_RUPEE + Number(fraction.padEnd(2, '0'))
  if (text.startsWith('-') || paise <= 0) throw new HttpError(400, AMOUNT_ZERO_MESSAGE, 'amount')
  if (!Number.isSafeInteger(paise)) throw new HttpError(400, AMOUNT_INVALID_MESSAGE, 'amount')
  return paise
}

/** Why: a date must be a real calendar day and never later than today. */
export function checkDate(date: string): void {
  const parsed = new Date(`${date}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || parsed.toISOString().slice(0, 10) !== date) {
    throw new HttpError(400, DATE_INVALID_MESSAGE, 'date')
  }
  if (date > today()) throw new HttpError(400, FUTURE_DATE_MESSAGE, 'date')
}

/** Format paise as rupees text with two decimals, for the API's answers. */
export function rupeesFromPaise(paise: number): string {
  return `${Math.floor(paise / PAISE_PER_RUPEE)}.${String(paise % PAISE_PER_RUPEE).padStart(2, '0')}`
}

type CheckedFields = Omit<TransactionInput, 'amount' | 'category'> & {
  amountPaise: number
  category: NonNullable<Awaited<ReturnType<typeof findCategoryForType>>>
}

/** Why: adding and editing must refuse the same things with the same messages, so both use these checks. */
async function checkInput(ownerId: string, input: TransactionInput): Promise<CheckedFields> {
  const amountPaise = paiseFromRupees(input.amount)
  checkDate(input.date)
  const category = await findCategoryForType(ownerId, input.category, input.type)
  if (!category) throw new HttpError(400, CATEGORY_MISFIT_MESSAGE, 'category')
  return { type: input.type, amountPaise, category, date: input.date, note: input.note }
}

function viewOf(id: string, checked: CheckedFields): TransactionView {
  return {
    id,
    type: checked.type,
    amount: rupeesFromPaise(checked.amountPaise),
    amountPaise: checked.amountPaise,
    categoryId: checked.category.id,
    category: checked.category.name,
    categoryColor: checked.category.color,
    categoryIcon: checked.category.icon,
    date: checked.date,
    note: checked.note,
  }
}

/** Add a transaction after checking every rule; nothing is saved when a check fails. */
export async function createTransaction(ownerId: string, input: TransactionInput): Promise<TransactionView> {
  const checked = await checkInput(ownerId, input)
  const created = await Transaction.create({
    ownerId,
    type: checked.type,
    amountPaise: checked.amountPaise,
    categoryId: checked.category.id,
    date: checked.date,
    note: checked.note,
    createdAt: now().getTime(),
  })
  await forget(`totals:${ownerId}`)
  return viewOf(String(created._id), checked)
}

/** Why: another person's transaction answers 404, the same as one that does not exist. */
async function findOwned(ownerId: string, id: string) {
  const row = mongoose.isValidObjectId(id) ? await Transaction.findOne({ _id: id, ownerId }).lean() : null
  if (!row) throw new HttpError(404, TRANSACTION_NOT_FOUND_MESSAGE)
  return row
}

/** Change some fields of a transaction; the merged result is checked as a whole and the old values stay if it fails. */
export async function updateTransaction(
  ownerId: string,
  id: string,
  changes: Partial<TransactionInput>,
): Promise<TransactionView> {
  const row = await findOwned(ownerId, id)
  const merged: TransactionInput = {
    type: changes.type ?? (row.type as TransactionType),
    amount: changes.amount ?? rupeesFromPaise(row.amountPaise),
    category: changes.category ?? row.categoryId,
    date: changes.date ?? row.date,
    note: changes.note ?? row.note ?? '',
  }
  const checked = await checkInput(ownerId, merged)
  await Transaction.updateOne(
    { _id: id, ownerId },
    { type: checked.type, amountPaise: checked.amountPaise, categoryId: checked.category.id, date: checked.date, note: checked.note },
  )
  await forget(`totals:${ownerId}`)
  return viewOf(id, checked)
}

/** Remove one transaction for good; callers must have confirmed with the person first. */
export async function deleteTransaction(ownerId: string, id: string): Promise<void> {
  await findOwned(ownerId, id)
  await Transaction.deleteOne({ _id: id, ownerId })
  await forget(`totals:${ownerId}`)
}

/** Why: the categories module needs a count before deleting a category, but must not read this module's data. */
export async function countInCategory(ownerId: string, categoryId: string): Promise<number> {
  return Transaction.countDocuments({ ownerId, categoryId })
}

/** Why: deleting a category must keep its transactions, so they are re-filed under another category first. */
export async function moveToCategory(ownerId: string, fromCategoryId: string, toCategoryId: string): Promise<number> {
  const result = await Transaction.updateMany({ ownerId, categoryId: fromCategoryId }, { categoryId: toCategoryId })
  await forget(`totals:${ownerId}`)
  return result.modifiedCount
}

export interface SampleRow {
  type: TransactionType
  amountPaise: number
  categoryId: string
  date: string
  note: string
}

/** Why: loading the demo twice must leave the same totals, so earlier sample rows go before the new ones come in. */
export async function replaceSampleTransactions(ownerId: string, rows: SampleRow[]): Promise<void> {
  const existing = await Transaction.find({ ownerId, isSample: true }).sort({ _id: 1 }).select('_id').lean()
  if (existing.length === rows.length && rows.length > 0) {
    // Why: rewriting the rows in place keeps their ids, so Home looks exactly the same after a second load.
    await Transaction.bulkWrite(existing.map((row, index) => ({
      updateOne: { filter: { _id: row._id, ownerId }, update: { $set: rows[index] } },
    })))
    await forget(`totals:${ownerId}`)
    return
  }
  await Transaction.deleteMany({ ownerId, isSample: true })
  const createdAt = now().getTime()
  await Transaction.insertMany(rows.map((row) => ({ ...row, ownerId, createdAt, isSample: true })))
  await forget(`totals:${ownerId}`)
}

/** Why: "Clear all data" must leave the person with no transactions at all, sample or their own. */
export async function deleteAllTransactions(ownerId: string): Promise<void> {
  await Transaction.deleteMany({ ownerId })
  await forget(`totals:${ownerId}`)
}

export interface TransactionFilter {
  search?: string
  type?: TransactionType
  categoryId?: string
  from?: string
  to?: string
}

/** Why: search and type filter must combine, and search ignores case, so one place decides what matches (R17, R18). */
function matchesFilter(view: TransactionView, filter: TransactionFilter): boolean {
  if (filter.type && view.type !== filter.type) return false
  if (filter.categoryId && view.categoryId !== filter.categoryId) return false
  if (filter.from && view.date < filter.from) return false
  if (filter.to && view.date > filter.to) return false
  const search = filter.search?.trim().toLowerCase()
  if (!search) return true
  return view.note.toLowerCase().includes(search) || view.category.toLowerCase().includes(search)
}

/** The person's transactions, newest day first, and within a day the latest added first; optionally narrowed by search text and type. */
export async function listTransactions(ownerId: string, filter: TransactionFilter = {}): Promise<TransactionView[]> {
  const query: Record<string, unknown> = { ownerId }
  if (filter.type) query.type = filter.type
  const rows = await Transaction.find(query).sort({ date: -1, createdAt: -1 }).lean()
  const categories = await categoriesById(ownerId, [...new Set(rows.map((row) => row.categoryId))])
  const views = rows.map((row) => {
    const category = categories.get(row.categoryId)
    return {
      id: String(row._id),
      type: row.type as TransactionType,
      amount: rupeesFromPaise(row.amountPaise),
      amountPaise: row.amountPaise,
      categoryId: row.categoryId,
      category: category?.name ?? 'Others',
      categoryColor: category?.color ?? '#475569',
      categoryIcon: category?.icon ?? 'tag',
      date: row.date,
      note: row.note ?? '',
    }
  })
  return views.filter((view) => matchesFilter(view, filter))
}
