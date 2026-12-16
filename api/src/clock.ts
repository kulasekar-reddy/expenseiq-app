// What day and time it is. Use this everywhere, never new Date() or Date.now(): tests move this
// clock to see what happens when a date has passed.

let moved = 0

/** The current time. */
export function now(): Date {
  return new Date(Date.now() + moved)
}

/** The day it is here, as YYYY-MM-DD. */
export function today(): string {
  return isoDay(now())
}

/** The local day of a date, as YYYY-MM-DD. */
export function isoDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

/** For tests only: make it `day` (YYYY-MM-DD) from now on, or the real day again with null. */
export function moveTo(day: string | null): void {
  moved = 0
  if (day === null) return
  const real = new Date()
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const then = new Date(real)
  then.setFullYear(year, month - 1, date)
  moved = then.getTime() - real.getTime()
}
