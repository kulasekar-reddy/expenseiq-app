// The date range behind Insights: one place that decides what a valid range is.
import { today } from '../clock.ts'
import { HttpError } from '../errors.ts'

export const RANGE_ORDER_MESSAGE = 'Pick a start date that is before the end date.'
export const RANGE_DATE_MESSAGE = 'Enter a valid date.'

export interface DateRange {
  from: string
  to: string
}

function isRealDay(day: string): boolean {
  const parsed = new Date(`${day}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day
}

/** Why: Insights opens on the current month, first day to last day, so a missing range means exactly that. */
export function currentMonthRange(): DateRange {
  const month = today().slice(0, 7)
  const [year = 0, monthNumber = 1] = month.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` }
}

/** Why: the API must refuse a bad range itself (400), whatever the page sent. Start and end on the same day are allowed. */
export function resolveRange(from: string | undefined, to: string | undefined): DateRange {
  const fallback = currentMonthRange()
  const range = { from: from ?? fallback.from, to: to ?? fallback.to }
  if (!isRealDay(range.from)) throw new HttpError(400, RANGE_DATE_MESSAGE, 'from')
  if (!isRealDay(range.to)) throw new HttpError(400, RANGE_DATE_MESSAGE, 'to')
  if (range.from > range.to) throw new HttpError(400, RANGE_ORDER_MESSAGE, 'from')
  return range
}
