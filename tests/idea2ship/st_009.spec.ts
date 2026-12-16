import { expect, test } from '../support'
import { day } from '../support'
import type { Page } from '@playwright/test'

interface MonthRow {
  month: string
  amountPaise: number
}
interface DayRow {
  date: string
  amountPaise: number
}

async function signIn(page: Page): Promise<void> {
  const response = await page.request.post('/api/auth/login', {
    data: { username: 'admin', password: 'admin' },
  })
  expect(response.status()).toBe(200)
}

async function addTransaction(
  page: Page,
  fields: { type?: 'expense' | 'income'; amount: string; date: string; category?: string },
): Promise<string> {
  const type = fields.type ?? 'expense'
  const response = await page.request.post('/api/transactions', {
    data: {
      type,
      amount: fields.amount,
      category: fields.category ?? (type === 'income' ? 'Salary' : 'Food & Dining'),
      date: fields.date,
      note: '',
    },
  })
  expect(response.status()).toBe(201)
  return ((await response.json()) as { id: string }).id
}

/** The first day of the calendar month `back` months before the month of today. */
function monthStart(back: number): string {
  const [year = 0, month = 1] = day(0).split('-').map(Number)
  const moved = new Date(Date.UTC(year, month - 1 - back, 1))
  return `${moved.toISOString().slice(0, 7)}-01`
}

async function monthly(page: Page): Promise<MonthRow[]> {
  const response = await page.request.get('/api/insights/monthly')
  expect(response.status()).toBe(200)
  return (await response.json()) as MonthRow[]
}

async function daily(page: Page, from: string, to: string): Promise<DayRow[]> {
  const response = await page.request.get(`/api/insights/daily?from=${from}&to=${to}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as DayRow[]
}

async function seedMonths(page: Page): Promise<void> {
  await addTransaction(page, { amount: '1000', date: monthStart(5) })
  await addTransaction(page, { amount: '2500', date: monthStart(1) })
  await addTransaction(page, { amount: '1700', date: day(0) })
}

test('ST-009 c1: shows the last six months, current month included, oldest first', async ({ page }) => {
  await signIn(page)
  await seedMonths(page)
  const rows = await monthly(page)
  expect(rows.map((row) => row.month)).toEqual([5, 4, 3, 2, 1, 0].map((back) => monthStart(back).slice(0, 7)))
  expect(rows.map((row) => row.amountPaise)).toEqual([100000, 0, 0, 0, 250000, 170000])
})

test('ST-009 c1: the Insights page lists the monthly figures', async ({ page }) => {
  await signIn(page)
  await seedMonths(page)
  await page.goto('/insights')
  await expect(page.getByRole('table').filter({ hasText: /₹1,000/ }).filter({ hasText: /₹2,500/ }).first()).toBeVisible()
})

test('ST-009 c2: a month with no spending is zero', async ({ page }) => {
  await signIn(page)
  await seedMonths(page)
  const rows = await monthly(page)
  expect(rows).toHaveLength(6)
  for (const index of [1, 2, 3]) expect(rows[index]?.amountPaise).toBe(0)
})

test('ST-009 c2: with no transactions all six months are zero', async ({ page }) => {
  await signIn(page)
  const rows = await monthly(page)
  expect(rows).toHaveLength(6)
  expect(rows.every((row) => row.amountPaise === 0)).toBe(true)
})

test('ST-009 c3: the daily view has every day of the range, zero when nothing was spent', async ({ page }) => {
  await signIn(page)
  await addTransaction(page, { amount: '500', date: day(-2) })
  await addTransaction(page, { amount: '300', date: day(0) })
  const rows = await daily(page, day(-2), day(0))
  expect(rows).toEqual([
    { date: day(-2), amountPaise: 50000 },
    { date: day(-1), amountPaise: 0 },
    { date: day(0), amountPaise: 30000 },
  ])
})

test('ST-009 c3: income does not count in the daily view', async ({ page }) => {
  await signIn(page)
  await addTransaction(page, { type: 'income', amount: '80000', date: day(-1) })
  const rows = await daily(page, day(-2), day(0))
  expect(rows.map((row) => row.amountPaise)).toEqual([0, 0, 0])
})

test('ST-009 c4: monthly and daily views also come as tables with the same figures', async ({ page }) => {
  await signIn(page)
  await seedMonths(page)
  await addTransaction(page, { amount: '500', date: day(0) })
  await page.goto('/insights')
  await expect(page.getByRole('table').filter({ hasText: /₹2,500/ }).first()).toBeVisible()
  await expect(page.getByRole('table').filter({ hasText: /₹2,200/ }).first()).toBeVisible()
})

test('ST-009 c5: applying a new range updates the daily view and leaves the six months unchanged', async ({ page }) => {
  await signIn(page)
  await seedMonths(page)
  await addTransaction(page, { amount: '500', date: day(0) })
  const before = await monthly(page)
  await page.goto('/insights')
  await page.getByLabel(/^(from|start)/i).first().fill(day(0))
  await page.getByLabel(/^(to|end)/i).first().fill(day(0))
  await page.getByRole('button', { name: /apply/i }).first().click()
  await expect(page.getByRole('table').filter({ hasText: /₹2,200/ }).first()).toBeVisible()
  await expect(page.getByRole('table').filter({ hasText: /₹2,500/ }).first()).toBeVisible()
  expect(await monthly(page)).toEqual(before)
})

test('ST-009 c6: adding, editing and deleting a transaction changes both views at once', async ({ page }) => {
  await signIn(page)
  expect((await monthly(page))[5]?.amountPaise).toBe(0)
  const id = await addTransaction(page, { amount: '500', date: day(0) })
  expect((await monthly(page))[5]?.amountPaise).toBe(50000)
  expect((await daily(page, day(0), day(0)))[0]?.amountPaise).toBe(50000)

  const edited = await page.request.patch(`/api/transactions/${id}`, { data: { amount: '750' } })
  expect(edited.status()).toBe(200)
  expect((await monthly(page))[5]?.amountPaise).toBe(75000)
  expect((await daily(page, day(0), day(0)))[0]?.amountPaise).toBe(75000)

  const removed = await page.request.delete(`/api/transactions/${id}`)
  expect(removed.status()).toBe(204)
  expect((await monthly(page))[5]?.amountPaise).toBe(0)
  expect((await daily(page, day(0), day(0)))[0]?.amountPaise).toBe(0)
})

test('ST-009 c7: a range of 367 days is refused with a clear message', async ({ page }) => {
  await signIn(page)
  const response = await page.request.get(`/api/insights/daily?from=${day(-366)}&to=${day(0)}`)
  expect(response.status()).toBe(400)
  expect(((await response.json()) as { detail: string }).detail).toBe('Pick a range of 366 days or fewer.')
})

test('ST-009 c7: a range of exactly 366 days is accepted', async ({ page }) => {
  await signIn(page)
  const rows = await daily(page, day(-365), day(0))
  expect(rows).toHaveLength(366)
})

test('ST-009 c7: the page shows the message for a range over 366 days', async ({ page }) => {
  await signIn(page)
  await page.goto('/insights')
  await page.getByLabel(/^(from|start)/i).first().fill(day(-400))
  await page.getByLabel(/^(to|end)/i).first().fill(day(0))
  await page.getByRole('button', { name: /apply/i }).first().click()
  await expect(page.getByText('Pick a range of 366 days or fewer.')).toBeVisible()
})
