import { breakApi, day, expect, holdApi, outsideAnswers, test, travelTo } from './support'

test('the app opens and its API answers', async ({ page, request }) => {
  const health = await request.get('/api/health')
  expect(await health.json()).toEqual({ status: 'ok' })
  await page.goto('/')
  await expect(page.getByRole('main')).toBeVisible()
})

test('tests can move the clock, break the API and hold it back', async ({ page }) => {
  await page.goto('/')
  await outsideAnswers(page, ['Hi', { amount: 500 }])
  await travelTo(page, day(30))
  expect(await page.evaluate(() => new Date().toDateString())).toBe(
    new Date(`${day(30)}T12:00:00`).toDateString(),
  )
  await breakApi(page, '**/api/health')
  expect(await page.evaluate(async () => (await fetch('/api/health')).status)).toBe(500)
  await page.unroute('**/api/health')
  const release = await holdApi(page, '**/api/health')
  const answer = page.evaluate(async () => (await fetch('/api/health')).status)
  release()
  expect(await answer).toBe(200)
})
