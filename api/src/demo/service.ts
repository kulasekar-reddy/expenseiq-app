// Demo data: load sample transactions and clear everything the person added (R51, R52).
import { deleteOwnCategories, findCategoryForType } from '../categories/service.ts'
import { deleteAllChats } from '../chat/history.ts'
import { today } from '../clock.ts'
import { HttpError } from '../errors.ts'
import { deleteAllTransactions, replaceSampleTransactions, type SampleRow } from '../transactions/service.ts'

interface SampleTemplate {
  type: 'expense' | 'income'
  category: string
  amountPaise: number
  note: string
  /** How many days before today; spread over about six months so Home, Insights and the trend all show something. */
  daysAgo: number
}

const SAMPLE_TEMPLATES: SampleTemplate[] = [
  { type: 'income', category: 'Salary', amountPaise: 6500000, note: 'Monthly salary', daysAgo: 0 },
  { type: 'expense', category: 'Food & Dining', amountPaise: 45000, note: 'Lunch with friends', daysAgo: 0 },
  { type: 'expense', category: 'Groceries', amountPaise: 182000, note: 'Weekly vegetables', daysAgo: 0 },
  { type: 'expense', category: 'Transport', amountPaise: 25000, note: 'Auto to office', daysAgo: 0 },
  { type: 'expense', category: 'Bills & Utilities', amountPaise: 120000, note: 'Electricity bill', daysAgo: 3 },
  { type: 'expense', category: 'Subscriptions', amountPaise: 19900, note: 'Music app', daysAgo: 5 },
  { type: 'expense', category: 'Food & Dining', amountPaise: 62000, note: 'Dinner out', daysAgo: 9 },
  { type: 'expense', category: 'Entertainment', amountPaise: 55000, note: 'Movie tickets', daysAgo: 14 },
  { type: 'income', category: 'Salary', amountPaise: 6500000, note: 'Monthly salary', daysAgo: 32 },
  { type: 'expense', category: 'Shopping', amountPaise: 349900, note: 'New shoes', daysAgo: 35 },
  { type: 'expense', category: 'Groceries', amountPaise: 210000, note: 'Monthly groceries', daysAgo: 40 },
  { type: 'expense', category: 'Health', amountPaise: 75000, note: 'Pharmacy', daysAgo: 48 },
  { type: 'income', category: 'Salary', amountPaise: 6500000, note: 'Monthly salary', daysAgo: 63 },
  { type: 'expense', category: 'Travel', amountPaise: 480000, note: 'Train tickets', daysAgo: 70 },
  { type: 'expense', category: 'Food & Dining', amountPaise: 38000, note: 'Cafe', daysAgo: 78 },
  { type: 'income', category: 'Other Income', amountPaise: 250000, note: 'Freelance work', daysAgo: 95 },
  { type: 'expense', category: 'Bills & Utilities', amountPaise: 135000, note: 'Internet and phone', daysAgo: 100 },
  { type: 'expense', category: 'Transport', amountPaise: 42000, note: 'Fuel', daysAgo: 125 },
  { type: 'expense', category: 'Shopping', amountPaise: 150000, note: 'Clothes', daysAgo: 140 },
  { type: 'expense', category: 'Groceries', amountPaise: 195000, note: 'Monthly groceries', daysAgo: 155 },
]

const MILLISECONDS_PER_DAY = 86_400_000

/** Why: dates are ISO day texts, so stepping back is done in UTC to avoid clock-change surprises. */
function daysBefore(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - count * MILLISECONDS_PER_DAY).toISOString().slice(0, 10)
}

async function buildSampleRows(ownerId: string): Promise<SampleRow[]> {
  const todayText = today()
  const rows: SampleRow[] = []
  for (const template of SAMPLE_TEMPLATES) {
    const category = await findCategoryForType(ownerId, template.category, template.type)
    if (!category) throw new HttpError(500, 'Something went wrong. Try again.')
    rows.push({
      type: template.type,
      amountPaise: template.amountPaise,
      categoryId: category.id,
      date: daysBefore(todayText, template.daysAgo),
      note: template.note,
    })
  }
  return rows
}

/** Add the demo transactions; earlier sample rows are replaced so repeating this never changes totals. */
export async function loadSampleData(ownerId: string): Promise<void> {
  await replaceSampleTransactions(ownerId, await buildSampleRows(ownerId))
}

/**
 * Remove the person's transactions, own categories and chats. Transactions go first so none is left
 * pointing at a deleted category if this stops halfway; ready-made categories and the login stay.
 */
export async function clearAllData(ownerId: string): Promise<void> {
  await deleteAllTransactions(ownerId)
  await deleteOwnCategories(ownerId)
  await deleteAllChats(ownerId)
}
