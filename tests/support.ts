import { test as base, expect, type Page } from '@playwright/test'

// Every test starts from an empty database, on the real day: this resets both before each one.
export const test = base.extend<{ freshData: void }>({
  freshData: [
    async ({ request }, use) => {
      const response = await request.post('/api/test/reset')
      expect(response.ok(), 'the app could not reset its test data').toBeTruthy()
      await use()
    },
    { auto: true },
  ],
})

export { expect }

/** A day as YYYY-MM-DD, counted from the real today: day(0), day(7), day(-3). */
export function day(offset: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/**
 * Make it another day, for the API and for the page. This is how to get something overdue or
 * expired: create it with a date that is allowed today, then travel past that date.
 */
export async function travelTo(page: Page, to: string): Promise<void> {
  const response = await page.request.post('/api/test/clock', { data: { day: to } })
  expect(response.ok(), 'the app could not move its clock').toBeTruthy()
  await page.clock.setFixedTime(new Date(`${to}T12:00:00`))
}

/**
 * What services outside the app (AI, mail, payments...) answer next, one per call, in the shape the
 * real service uses. Only those services are played; the app's own code all runs. Without this, or
 * when the answers run out, they are unavailable.
 */
export async function outsideAnswers(page: Page, answers: unknown[]): Promise<void> {
  const response = await page.request.post('/api/test/outside', { data: { answers } })
  expect(response.ok(), 'the app could not set the answers').toBeTruthy()
}

/** Make the API fail for addresses that match, to see what the page shows then. */
export async function breakApi(page: Page, url: string): Promise<void> {
  await page.route(url, (route) =>
    route.fulfill({ status: 500, json: { detail: 'Internal Server Error' } }),
  )
}

/** Hold back the API's real answers, to see what the page shows while loading. Call the result
 * to let them through. */
export async function holdApi(page: Page, url: string): Promise<() => void> {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route(url, async (route) => {
    await released
    await route.continue()
  })
  return release
}
