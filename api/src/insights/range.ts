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

export const RANGE_LENGTH_MESSAGE = 'Pick a range of 366 days or fewer.'
export const MAX_RANGE_DAYS = 366
const MILLISECONDS_PER_DAY = 86_400_000

/** Why: the daily view and the chart size grow with the range, so one place counts days and enforces the limit. */
export function daysInRange(range: DateRange): number {
  const span = Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)
  return Math.round(span / MILLISECONDS_PER_DAY) + 1
}

/** Why: Insights opens on the current month, first day to last day, so a missing range means exactly that. */
export function currentMonthRange(): DateRange {
  const month = today().slice(0, 7)
  const [year = 0, monthNumber = 1] = month.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` }
}

/** Why: chat compares this month with last month, and must use the same month edges as Insights. */
export function previousMonthRange(): DateRange {
  const [year = 0, monthNumber = 1] = today().slice(0, 7).split('-').map(Number)
  const first = new Date(Date.UTC(year, monthNumber - 2, 1))
  const month = first.toISOString().slice(0, 7)
  const lastDay = new Date(Date.UTC(year, monthNumber - 1, 0)).getUTCDate()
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

/** Why: the daily trend refuses a range over 366 days with a clear sentence, as a 400. */
export function resolveDailyRange(from: string | undefined, to: string | undefined): DateRange {
  const range = resolveRange(from, to)
  if (daysInRange(range) > MAX_RANGE_DAYS) throw new HttpError(400, RANGE_LENGTH_MESSAGE, 'to')
  return range
}
