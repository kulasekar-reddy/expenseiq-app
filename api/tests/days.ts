import { isoDay } from '../src/clock.ts'

/** A day as YYYY-MM-DD, counted from the real today, for moving the test clock. */
export function day(offset: number): string {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return isoDay(date)
}
