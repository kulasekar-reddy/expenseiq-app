// Insights: the one place that adds up a person's money (R6-R10). Knows nothing about HTTP.
import { read, save } from '../cache.ts'
import { today } from '../clock.ts'
import { daysInRange, resolveDailyRange, resolveRange, type DateRange } from './range.ts'
import { listTransactions, type TransactionView } from '../transactions/service.ts'

const RECENT_COUNT = 5
const CACHE_SECONDS = 300

export interface CategorySpending {
  categoryId: string
  category: string
  categoryColor: string
  amountPaise: number
}

export interface HomeSummary {
  month: string
  incomePaise: number
  expensePaise: number
  balancePaise: number
  categories: CategorySpending[]
  recent: TransactionView[]
  hasTransactions: boolean
}

/** Why: the chart counts expenses only, and one rule for grouping keeps the chart and its table identical. */
function spendingByCategory(expenses: TransactionView[]): CategorySpending[] {
  const totals = new Map<string, CategorySpending>()
  for (const row of expenses) {
    const entry = totals.get(row.categoryId)
    if (entry) entry.amountPaise += row.amountPaise
    else {
      totals.set(row.categoryId, {
        categoryId: row.categoryId,
        category: row.category,
        categoryColor: row.categoryColor,
        amountPaise: row.amountPaise,
      })
    }
  }
  return [...totals.values()].sort((a, b) => b.amountPaise - a.amountPaise || a.category.localeCompare(b.category))
}

function sumPaise(rows: TransactionView[]): number {
  return rows.reduce((total, row) => total + row.amountPaise, 0)
}

/** Why: the list is already newest first, so the month's rows keep that order for the recent list. */
function summarise(month: string, all: TransactionView[]): HomeSummary {
  const inMonth = all.filter((row) => row.date.startsWith(month))
  const expenses = inMonth.filter((row) => row.type === 'expense')
  const incomePaise = sumPaise(inMonth.filter((row) => row.type === 'income'))
  const expensePaise = sumPaise(expenses)
  return {
    month,
    incomePaise,
    expensePaise,
    balancePaise: incomePaise - expensePaise,
    categories: spendingByCategory(expenses),
    recent: inMonth.slice(0, RECENT_COUNT),
    hasTransactions: inMonth.length > 0,
  }
}

/**
 * This month's figures for Home. Saved for a few minutes; every transaction or category change
 * forgets `totals:<owner>`, so what Home shows is never behind.
 */
export async function homeSummary(ownerId: string): Promise<HomeSummary> {
  const month = today().slice(0, 7)
  const key = `totals:${ownerId}:home:${month}`
  const saved = await read<HomeSummary>(key)
  if (saved) return saved
  const summary = summarise(month, await listTransactions(ownerId))
  await save(key, summary, CACHE_SECONDS)
  return summary
}

export interface CategoryBreakdown extends CategorySpending {
  sharePercent: number
  count: number
  averagePaise: number
}

export interface RangeBreakdown extends DateRange {
  totalPaise: number
  categories: CategoryBreakdown[]
}

/** Why: share is rounded to a whole percent and average to the nearest paisa, here and nowhere else. */
function withFigures(items: Array<CategorySpending & { count: number }>, totalPaise: number): CategoryBreakdown[] {
  return items.map((item) => ({
    ...item,
    sharePercent: Math.round((item.amountPaise / totalPaise) * 100),
    averagePaise: Math.round(item.amountPaise / item.count),
  }))
}

/**
 * Spending by category for a date range (expenses only). Worked out from the stored rows on every
 * call, so a change to a transaction or category shows at once.
 */
export async function categoryBreakdown(ownerId: string, from?: string, to?: string): Promise<RangeBreakdown> {
  const range = resolveRange(from, to)
  const expenses = await listTransactions(ownerId, { type: 'expense', ...range })
  const counts = new Map<string, number>()
  for (const row of expenses) counts.set(row.categoryId, (counts.get(row.categoryId) ?? 0) + 1)
  const totalPaise = sumPaise(expenses)
  const items = spendingByCategory(expenses).map((item) => ({ ...item, count: counts.get(item.categoryId) ?? 0 }))
  return { ...range, totalPaise, categories: withFigures(items, totalPaise) }
}

/** Why: chat answers income and balance questions, and income is added up here like everything else. */
export async function incomeTotalPaise(ownerId: string, range: DateRange): Promise<number> {
  return sumPaise(await listTransactions(ownerId, { type: 'income', ...range }))
}

const MONTHS_SHOWN = 6
const MILLISECONDS_PER_DAY = 86_400_000

export interface MonthSpending {
  month: string
  amountPaise: number
}

export interface DaySpending {
  date: string
  amountPaise: number
}

/** The last six calendar months ending with the given month (YYYY-MM), oldest first. */
function lastMonths(currentMonth: string): string[] {
  const [year = 0, month = 1] = currentMonth.split('-').map(Number)
  return Array.from({ length: MONTHS_SHOWN }, (_, index) => {
    const moved = new Date(Date.UTC(year, month - 1 - (MONTHS_SHOWN - 1 - index), 1))
    return moved.toISOString().slice(0, 7)
  })
}

/**
 * Expense spending for each of the last six months including this one, oldest first, with zero for
 * quiet months. Worked out from stored rows on every call, so changes show at once.
 */
export async function monthlySpending(ownerId: string): Promise<MonthSpending[]> {
  const months = lastMonths(today().slice(0, 7))
  const from = `${months[0]}-01`
  const to = `${months[MONTHS_SHOWN - 1]}-31`
  const expenses = await listTransactions(ownerId, { type: 'expense', from, to })
  return months.map((month) => ({
    month,
    amountPaise: sumPaise(expenses.filter((row) => row.date.startsWith(month))),
  }))
}

/** Every day from the start to the end of the range, as YYYY-MM-DD texts. */
function daysOf(range: DateRange): string[] {
  const start = Date.parse(`${range.from}T00:00:00Z`)
  return Array.from({ length: daysInRange(range) }, (_, index) =>
    new Date(start + index * MILLISECONDS_PER_DAY).toISOString().slice(0, 10))
}

/** Expense spending for each day in the range (zero when nothing was spent). Refuses ranges over 366 days. */
export async function dailySpending(ownerId: string, from?: string, to?: string): Promise<DaySpending[]> {
  const range = resolveDailyRange(from, to)
  const expenses = await listTransactions(ownerId, { type: 'expense', ...range })
  const totals = new Map<string, number>()
  for (const row of expenses) totals.set(row.date, (totals.get(row.date) ?? 0) + row.amountPaise)
  return daysOf(range).map((date) => ({ date, amountPaise: totals.get(date) ?? 0 }))
}
