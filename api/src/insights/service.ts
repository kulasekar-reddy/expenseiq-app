// Insights: the one place that adds up a person's money (R6-R10). Knows nothing about HTTP.
import { read, save } from '../cache.ts'
import { today } from '../clock.ts'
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
