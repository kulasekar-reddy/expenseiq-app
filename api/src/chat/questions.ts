// Chat questions (R35-R38): the AI only says what is being asked; every number and sentence here
// comes from our own code, using the same Insights figures the Insights page shows.
import { findCategoryForType } from '../categories/service.ts'
import { categoryBreakdown, incomeTotalPaise } from '../insights/service.ts'
import { currentMonthRange, previousMonthRange, type DateRange } from '../insights/range.ts'

export const ADVICE_REPLY = "I don't give investment or tax advice."
export const OUT_OF_SCOPE_REPLY = 'I can only help with your own income and spending.'

export const SUGGESTED_QUESTIONS = [
  'How much did I spend this month?',
  'How much did I spend on food this month?',
  "What's my top category?",
  'Compare this month with last month',
  'How much income did I get this month?',
  "What's my balance this month?",
]

const QUESTION_INTENTS = ['total_spent', 'total_income', 'balance', 'top_category', 'compare_months'] as const
type QuestionIntent = (typeof QUESTION_INTENTS)[number]

/** What the AI says is being asked; unchecked until `answerQuestion` has run. */
export interface QuestionInterpretation {
  intent?: unknown
  category?: unknown
  month?: unknown
}

/** Why: the AI's own words for the intent are not trusted; anything not on our list is out of scope. */
export function isQuestion(intent: unknown): boolean {
  return intent !== undefined && intent !== 'add_entry'
}

function isQuestionIntent(intent: unknown): intent is QuestionIntent {
  return (QUESTION_INTENTS as readonly unknown[]).includes(intent)
}

/** Rupees with Indian digit grouping and two decimals, as in ₹1,25,000.00; a loss gets a minus sign. */
export function formatRupees(paise: number): string {
  const text = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(paise) / 100)
  return `${paise < 0 ? '−' : ''}₹${text}`
}

interface Period {
  range: DateRange
  label: string
}

/** Why: only this month and last month are understood; anything else means this month. */
function periodFrom(month: unknown): Period {
  return month === 'last'
    ? { range: previousMonthRange(), label: 'last month' }
    : { range: currentMonthRange(), label: 'this month' }
}

async function spentTotal(ownerId: string, found: QuestionInterpretation, period: Period): Promise<string> {
  const breakdown = await categoryBreakdown(ownerId, period.range.from, period.range.to)
  const category = typeof found.category === 'string' ? await findCategoryForType(ownerId, found.category, 'expense') : undefined
  if (!category) return `You spent ${formatRupees(breakdown.totalPaise)} ${period.label}.`
  const amountPaise = breakdown.categories.find((item) => item.categoryId === category.id)?.amountPaise ?? 0
  return `You spent ${formatRupees(amountPaise)} on ${category.name} ${period.label}.`
}

async function topCategory(ownerId: string, period: Period): Promise<string> {
  const { categories } = await categoryBreakdown(ownerId, period.range.from, period.range.to)
  const top = categories[0]
  if (!top) return `You have no spending ${period.label}.`
  return `Your top category ${period.label} is ${top.category} with ${formatRupees(top.amountPaise)}.`
}

async function compareMonths(ownerId: string): Promise<string> {
  const now = currentMonthRange()
  const before = previousMonthRange()
  const thisMonth = (await categoryBreakdown(ownerId, now.from, now.to)).totalPaise
  const lastMonth = (await categoryBreakdown(ownerId, before.from, before.to)).totalPaise
  const difference = thisMonth - lastMonth
  const result =
    difference === 0 ? 'There is no difference.' : `That is ${formatRupees(Math.abs(difference))} ${difference < 0 ? 'less' : 'more'} this month.`
  return `This month you spent ${formatRupees(thisMonth)} and last month you spent ${formatRupees(lastMonth)}. ${result}`
}

async function incomeAndBalance(ownerId: string, intent: 'total_income' | 'balance', period: Period): Promise<string> {
  const incomePaise = await incomeTotalPaise(ownerId, period.range)
  if (intent === 'total_income') return `Your income ${period.label} is ${formatRupees(incomePaise)}.`
  const expensePaise = (await categoryBreakdown(ownerId, period.range.from, period.range.to)).totalPaise
  return `Your balance ${period.label} is ${formatRupees(incomePaise - expensePaise)}.`
}

/** Answer one question about the person's own money from stored transactions, or decline in fixed words. */
export async function answerQuestion(ownerId: string, found: QuestionInterpretation): Promise<string> {
  if (found.intent === 'advice') return ADVICE_REPLY
  if (!isQuestionIntent(found.intent)) return OUT_OF_SCOPE_REPLY
  const period = periodFrom(found.month)
  switch (found.intent) {
    case 'total_spent': return spentTotal(ownerId, found, period)
    case 'top_category': return topCategory(ownerId, period)
    case 'compare_months': return compareMonths(ownerId)
    default: return incomeAndBalance(ownerId, found.intent, period)
  }
}
