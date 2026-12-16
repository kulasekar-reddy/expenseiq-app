import { expect, test } from '../support'
import type { APIRequestContext, Page } from '@playwright/test'

async function signIn(request: APIRequestContext) {
  const response = await request.post('/api/auth/login', { data: { username: 'admin', password: 'admin' } })
  expect(response.ok()).toBeTruthy()
}

async function add(
  request: APIRequestContext,
  data: { type: 'expense' | 'income'; amount: string; category: string; note?: string; date?: string },
) {
  const response = await request.post('/api/transactions', {
    data: { note: '', date: day(0), ...data },
  })
  expect(response.status()).toBe(201)
}

import { day } from '../support'

async function seedExample(page: Page) {
  await signIn(page.request)
  await add(page.request, { type: 'expense', amount: '500', category: 'Food & Dining', note: 'lunch' })
  await add(page.request, { type: 'expense', amount: '300', category: 'Transport', note: 'auto to office' })
  await add(page.request, { type: 'income', amount: '80000', category: 'Salary' })
  await page.goto('/transactions')
  await expect(page.getByText(/80,000\.00/)).toBeVisible()
}

const food = (page: Page) => page.getByText(/500\.00/)
const transport = (page: Page) => page.getByText(/300\.00/)
const salary = (page: Page) => page.getByText(/80,000\.00/)
const searchBox = (page: Page) => page.getByLabel(/search/i)
const filter = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('ST-004 c1: search matches category name, ignoring case', async ({ page }) => {
  await seedExample(page)
  await searchBox(page).fill('food')
  await expect(food(page)).toBeVisible()
  await expect(transport(page)).toHaveCount(0)
  await expect(salary(page)).toHaveCount(0)
  await searchBox(page).fill('FOOD')
  await expect(food(page)).toBeVisible()
  await expect(transport(page)).toHaveCount(0)
})

test('ST-004 c1: search matches the note, ignoring case', async ({ page }) => {
  await seedExample(page)
  await searchBox(page).fill('OfFiCe')
  await expect(transport(page)).toBeVisible()
  await expect(food(page)).toHaveCount(0)
  await expect(salary(page)).toHaveCount(0)
  await searchBox(page).fill('lunch')
  await expect(food(page)).toBeVisible()
  await expect(transport(page)).toHaveCount(0)
})

test('ST-004 c2: All, Expenses and Income filter by type', async ({ page }) => {
  await seedExample(page)
  await filter(page, 'Expenses').click()
  await expect(food(page)).toBeVisible()
  await expect(transport(page)).toBeVisible()
  await expect(salary(page)).toHaveCount(0)
  await filter(page, 'Income').click()
  await expect(salary(page)).toBeVisible()
  await expect(food(page)).toHaveCount(0)
  await expect(transport(page)).toHaveCount(0)
  await filter(page, 'All').click()
  await expect(food(page)).toBeVisible()
  await expect(transport(page)).toBeVisible()
  await expect(salary(page)).toBeVisible()
})

test('ST-004 c3: search and type filter must both match', async ({ page }) => {
  await seedExample(page)
  await searchBox(page).fill('office')
  await filter(page, 'Expenses').click()
  await expect(transport(page)).toBeVisible()
  await expect(food(page)).toHaveCount(0)
  await expect(salary(page)).toHaveCount(0)
  await searchBox(page).fill('salary')
  await expect(page.getByText('Nothing matches your search.')).toBeVisible()
  await filter(page, 'Income').click()
  await expect(salary(page)).toBeVisible()
  await expect(page.getByText('Nothing matches your search.')).toHaveCount(0)
})

test('ST-004 c3: example, expenses chosen then search cleared shows both expenses only', async ({ page }) => {
  await seedExample(page)
  await filter(page, 'Expenses').click()
  await searchBox(page).fill('food')
  await expect(transport(page)).toHaveCount(0)
  await searchBox(page).fill('')
  await expect(food(page)).toBeVisible()
  await expect(transport(page)).toBeVisible()
  await expect(salary(page)).toHaveCount(0)
})

test('ST-004 c4: shows "Nothing matches your search." when nothing matches', async ({ page }) => {
  await seedExample(page)
  await searchBox(page).fill('office')
  await filter(page, 'Income').click()
  await expect(page.getByText('Nothing matches your search.')).toBeVisible()
  await expect(food(page)).toHaveCount(0)
  await expect(transport(page)).toHaveCount(0)
  await expect(salary(page)).toHaveCount(0)
})

test('ST-004 c4: a search with no match at all shows the message', async ({ page }) => {
  await seedExample(page)
  await searchBox(page).fill('zzzz-no-such-thing')
  await expect(page.getByText('Nothing matches your search.')).toBeVisible()
})

test('ST-004 c5: filtered list keeps day groups, labels and amount format', async ({ page }) => {
  await signIn(page.request)
  await add(page.request, { type: 'expense', amount: '500', category: 'Food & Dining', note: 'lunch', date: day(0) })
  await add(page.request, { type: 'expense', amount: '300', category: 'Transport', note: 'auto to office', date: day(-1) })
  await add(page.request, { type: 'income', amount: '80000', category: 'Salary', date: day(0) })
  await page.goto('/transactions')
  await expect(page.getByText(/80,000\.00/)).toBeVisible()

  await searchBox(page).fill('food')
  await expect(page.getByText(/Today/)).toBeVisible()
  await expect(page.getByText(/Yesterday/)).toHaveCount(0)
  await expect(page.getByText('₹500.00')).toBeVisible()
  await expect(page.getByText(/−\s*₹500\.00/)).toBeVisible()

  await searchBox(page).fill('transport')
  await expect(page.getByText(/Yesterday/)).toBeVisible()
  await expect(page.getByText(/Today/)).toHaveCount(0)
  await expect(page.getByText(/−\s*₹300\.00/)).toBeVisible()

  await searchBox(page).fill('')
  await filter(page, 'Income').click()
  await expect(page.getByText(/Today/)).toBeVisible()
  await expect(page.getByText(/\+\s*₹80,000\.00/)).toBeVisible()
})

test('ST-004 api: the list endpoint filters by search and type', async ({ page }) => {
  await signIn(page.request)
  await add(page.request, { type: 'expense', amount: '500', category: 'Food & Dining', note: 'lunch' })
  await add(page.request, { type: 'expense', amount: '300', category: 'Transport', note: 'auto to office' })
  await add(page.request, { type: 'income', amount: '80000', category: 'Salary' })
  const search = await page.request.get('/api/transactions?search=FOOD')
  const found = (await search.json()) as { amount: string }[]
  expect(found.map((row) => row.amount)).toEqual(['500.00'])
  const both = await page.request.get('/api/transactions?search=office&type=income')
  expect(await both.json()).toEqual([])
  const expenses = (await (await page.request.get('/api/transactions?type=expense')).json()) as { amount: string }[]
  expect(expenses.map((row) => row.amount).sort()).toEqual(['300.00', '500.00'])
})
