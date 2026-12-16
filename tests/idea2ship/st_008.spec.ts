import { expect, test, day, breakApi, holdApi } from '../support'
import type { Page } from '@playwright/test'

async function signIn(page: Page) {
  const response = await page.request.post('/api/auth/login', {
    data: { username: 'admin', password: 'admin' },
  })
  expect(response.status()).toBe(200)
}

async function addExpense(page: Page, amount: string, category: string, date: string, note: string) {
  const response = await page.request.post('/api/transactions', {
    data: { type: 'expense', amount, category, date, note },
  })
  expect(response.status()).toBe(201)
  return (await response.json()) as { id: string }
}

async function seedDecember(page: Page) {
  const today = day(0)
  await addExpense(page, '500', 'Food & Dining', today, 'lunch')
  await addExpense(page, '300', 'Food & Dining', today, 'snack')
  await addExpense(page, '200', 'Transport', today, 'bus')
}

function monthRange(): { from: string; to: string } {
  const month = day(0).slice(0, 7)
  const [year, monthNumber] = month.split('-').map(Number)
  const last = new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

const startField = (page: Page) => page.getByLabel(/start|from/i)
const endField = (page: Page) => page.getByLabel(/end|to$/i)

test('ST-008 c1: opens on the current month, first day to last day', async ({ page }) => {
  await signIn(page)
  await page.goto('/insights')
  const { from, to } = monthRange()
  await expect(startField(page)).toHaveValue(from)
  await expect(endField(page)).toHaveValue(to)
})

test('ST-008 c2: Apply shows spending for the entered range', async ({ page }) => {
  await signIn(page)
  const older = day(-60)
  await addExpense(page, '750', 'Shopping', older, 'old shoes')
  await page.goto('/insights')
  await startField(page).fill(day(-62))
  await endField(page).fill(day(-58))
  await page.getByRole('button', { name: 'Apply' }).click()
  const row = page.getByRole('row', { name: /Shopping/ })
  await expect(row).toBeVisible()
  await expect(row).toContainText(/₹750/)
})

test('ST-008 c3: each category shows total, share, count and average', async ({ page }) => {
  await signIn(page)
  await seedDecember(page)
  await page.goto('/insights')
  const food = page.getByRole('row', { name: /Food & Dining/ })
  await expect(food).toBeVisible()
  await expect(food).toContainText(/₹800/)
  await expect(food).toContainText('80%')
  await expect(food.getByRole('cell', { name: '2', exact: true })).toBeVisible()
  await expect(food).toContainText(/₹400/)
  const transport = page.getByRole('row', { name: /Transport/ })
  await expect(transport).toContainText(/₹200/)
  await expect(transport).toContainText('20%')
  await expect(transport.getByRole('cell', { name: '1', exact: true })).toBeVisible()
})

test('ST-008 c4: spending is shown as a table with text figures next to the bars', async ({ page }) => {
  await signIn(page)
  await seedDecember(page)
  await page.goto('/insights')
  const table = page.getByRole('table').first()
  await expect(table).toBeVisible()
  await expect(table.getByRole('row', { name: /Food & Dining/ })).toContainText('80%')
  await expect(table.getByRole('row', { name: /Transport/ })).toContainText('20%')
  // Bars carry the name and amount as text too, so meaning is not only colour.
  await expect(page.getByText(/Food & Dining/).first()).toBeVisible()
  expect(await page.getByText(/₹800/).count()).toBeGreaterThanOrEqual(1)
})

test('ST-008 c5: clicking a category row lists its expense transactions', async ({ page }) => {
  await signIn(page)
  await seedDecember(page)
  await page.goto('/insights')
  await page.getByRole('row', { name: /Food & Dining/ }).click()
  await expect(page.getByText('lunch')).toBeVisible()
  await expect(page.getByText('snack')).toBeVisible()
  await expect(page.getByText('bus')).toHaveCount(0)
})

test('ST-008 c6: figures update straight away after add, edit and delete', async ({ page }) => {
  await signIn(page)
  await seedDecember(page)
  await page.goto('/insights')
  await expect(page.getByRole('row', { name: /Transport/ })).toContainText(/₹200/)

  const added = await addExpense(page, '100', 'Transport', day(0), 'tram')
  await page.goto('/insights')
  await expect(page.getByRole('row', { name: /Transport/ })).toContainText(/₹300/)

  const edit = await page.request.patch(`/api/transactions/${added.id}`, { data: { amount: '150' } })
  expect(edit.status()).toBe(200)
  await page.goto('/insights')
  await expect(page.getByRole('row', { name: /Transport/ })).toContainText(/₹350/)

  const removed = await page.request.delete(`/api/transactions/${added.id}`)
  expect(removed.status()).toBe(204)
  await page.goto('/insights')
  await expect(page.getByRole('row', { name: /Transport/ })).toContainText(/₹200/)
  await expect(page.getByRole('row', { name: /Transport/ })).not.toContainText(/₹350/)
})

test('ST-008 c6: deleting a category moves its spending to Others at once', async ({ page }) => {
  await signIn(page)
  const created = await page.request.post('/api/categories', {
    data: { name: 'Pets', type: 'expense', icon: 'paw', color: '#1D4ED8' },
  })
  expect(created.status()).toBe(201)
  const category = (await created.json()) as { id: string }
  await addExpense(page, '400', 'Pets', day(0), 'food for dog')
  await page.goto('/insights')
  await expect(page.getByRole('row', { name: /Pets/ })).toContainText(/₹400/)
  const removed = await page.request.delete(`/api/categories/${category.id}`)
  expect(removed.status()).toBe(200)
  await page.goto('/insights')
  await expect(page.getByRole('row', { name: /Pets/ })).toHaveCount(0)
  await expect(page.getByRole('row', { name: /Others/ })).toContainText(/₹400/)
})

test('ST-008 c7: a start date after the end date shows a message', async ({ page }) => {
  await signIn(page)
  await page.goto('/insights')
  await startField(page).fill(day(10))
  await endField(page).fill(day(0))
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('Pick a start date that is before the end date.')).toBeVisible()
})

test('ST-008 c7: the API refuses a bad range with 400', async ({ page }) => {
  await signIn(page)
  const response = await page.request.get(`/api/insights/categories?from=${day(10)}&to=${day(0)}`)
  expect(response.status()).toBe(400)
})

test('ST-008 c8: a range without spending shows the empty message', async ({ page }) => {
  await signIn(page)
  await seedDecember(page)
  await page.goto('/insights')
  await expect(page.getByRole('row', { name: /Food & Dining/ })).toBeVisible()
  await startField(page).fill(day(-400))
  await endField(page).fill(day(-380))
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('No spending in this date range.')).toBeVisible()
})

test('ST-008 c9: shows "Loading insights…" while loading', async ({ page }) => {
  await signIn(page)
  const release = await holdApi(page, '**/api/insights/categories**')
  await page.goto('/insights')
  await expect(page.getByText('Loading insights…')).toBeVisible()
  await release()
})

test('ST-008 c10: shows an error when insights cannot be loaded', async ({ page }) => {
  await signIn(page)
  await breakApi(page, '**/api/insights/categories**')
  await page.goto('/insights')
  await expect(page.getByText("Couldn't load insights. Try again.")).toBeVisible()
})
