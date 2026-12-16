// Helpers for rupees and Indian days, shared by the transaction pages.

const INDIA_TIME_ZONE = 'Asia/Kolkata'

/** Why: "today" for a person in India must not depend on the browser's own time zone. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

/** Add whole days to a YYYY-MM-DD text without involving any time zone. */
export function addDays(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

/** How many days a range covers, counting both its first and its last day. */
export function daysInRange(from: string, to: string): number {
  const span = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)
  return Math.round(span / 86_400_000) + 1
}

/** Why: the trend charts label a month as "Jul 2026" and never rely on a raw YYYY-MM text. */
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'long', year: 'numeric' })
    .format(new Date(`${month}-01T00:00:00Z`))
}

/** First and last day of the month that contains the given day, as YYYY-MM-DD texts. */
export function monthRange(day: string): { from: string; to: string } {
  const [year = 0, month = 1] = day.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const prefix = day.slice(0, 7)
  return { from: `${prefix}-01`, to: `${prefix}-${String(lastDay).padStart(2, '0')}` }
}

/** Why: the list says Today and Yesterday, and a plain date such as "15 Dec 2026" for older days. */
export function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today'
  if (day === addDays(today, -1)) return 'Yesterday'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
  }).format(new Date(`${day}T00:00:00Z`))
}

/** Rupees with Indian digit grouping and two decimals, as in ₹1,25,000.00. */
export function formatRupees(paise: number): string {
  const text = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(paise / 100)
  return `₹${text}`
}

/** Amount with its sign: "+" before income and "−" before expenses. */
export function formatSigned(paise: number, type: 'income' | 'expense'): string {
  return `${type === 'income' ? '+' : '−'}${formatRupees(paise)}`
}
