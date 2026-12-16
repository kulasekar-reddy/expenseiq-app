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
