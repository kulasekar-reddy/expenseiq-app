import { expect, test, day, breakApi, holdApi } from '../support'
import type { Page } from '@playwright/test'

// Assumption: the demo login (admin / admin) is the way in, and page.request shares its session.
async function signIn(page: Page): Promise<void> {
  const response = await page.request.post('/api/auth/login', {
    data: { username: 'admin', password: 'admin' },
  })
  expect(response.ok()).toBeTruthy()
}

async function addTransaction(
  page: Page,
  type: 'expense' | 'income',
  amount: string,
  category: string,
  date: string,
  note = '',
): Promise<string> {
  const response = await page.request.post('/api/transactions', {
    data: { type, amount, category, date, note },
  })
  expect(response.status()).toBe(201)
  return ((await response.json()) as { id: string }).id
}

async function addCategory(page: Page, name: string): Promise<string> {
  const response = await page.request.post('/api/categories', {
    data: { name, type: 'expense', icon: 'paw', color: '#1F7A6B' },
  })
  expect(response.status()).toBe(201)
  return ((await response.json()) as { id: string }).id
}

/** Last day of the previous month: always in the past, never in this month. */
function lastMonthDay(): string {
  return day(-Number(day(0).slice(8)))
}

function rupees(amount: string): RegExp {
  return new RegExp(`₹${amount.replace(/[,.]/g, '\\$&')}(\\.00)?`)
}

interface HomeFigures {
  incomePaise: number
  expensePaise: number
  balancePaise: number
  categories: { category: string; amountPaise: number }[]
  recent: { note: string }[]
}

async function homeFigures(page: Page): Promise<HomeFigures> {
  const response = await page.request.get('/api/insights/home')
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as HomeFigures
}

async function seedExample(page: Page): Promise<void> {
  await addTransaction(page, 'income', '80000', 'Salary', day(0), 'pay')
  await addTransaction(page, 'expense', '500', 'Food & Dining', day(0), 'lunch')
  await addTransaction(page, 'expense', '1200', 'Transport', day(0), 'cab')
  await addTransaction(page, 'expense', '900', 'Food & Dining', lastMonthDay(), 'old dinner')
}

test('ST-007 c1: Home shows income, expenses and balance for this month only', async ({ page }) => {
  await signIn(page)
  await seedExample(page)
  await page.goto('/')
  await expect(page.getByText(rupees('80,000')).first()).toBeVisible()
  await expect(page.getByText(rupees('1,700')).first()).toBeVisible()
  await expect(page.getByText(rupees('78,300')).first()).toBeVisible()
  const figures = await homeFigures(page)
  expect(figures.incomePaise).toBe(8000000)
  expect(figures.expensePaise).toBe(170000)
  expect(figures.balancePaise).toBe(7830000)
  await expect(page.getByText(rupees('2,600'))).toHaveCount(0)
})

test('ST-007 c2: spending by category is also shown as names and amounts in text', async ({ page }) => {
  await signIn(page)
  await seedExample(page)
  await page.goto('/')
  await expect(page.getByText('Food & Dining').first()).toBeVisible()
  await expect(page.getByText('Transport').first()).toBeVisible()
  await expect(page.getByText(rupees('1,200')).first()).toBeVisible()
  await expect(page.getByText(rupees('500')).first()).toBeVisible()
  const figures = await homeFigures(page)
  expect(figures.categories).toEqual([
    expect.objectContaining({ category: 'Transport', amountPaise: 120000 }),
    expect.objectContaining({ category: 'Food & Dining', amountPaise: 50000 }),
  ])
})

test('ST-007 c3: only the five most recent transactions are listed', async ({ page }) => {
  await signIn(page)
  for (let number = 1; number <= 7; number += 1) {
    await addTransaction(page, 'expense', String(number * 10), 'Transport', day(0), `entry-${number}`)
  }
  await page.goto('/')
  for (const number of [3, 4, 5, 6, 7]) {
    await expect(page.getByText(`entry-${number}`).first()).toBeVisible()
  }
  await expect(page.getByText('entry-1')).toHaveCount(0)
  await expect(page.getByText('entry-2')).toHaveCount(0)
  const figures = await homeFigures(page)
  expect(figures.recent.map((row) => row.note)).toEqual(['entry-7', 'entry-6', 'entry-5', 'entry-4', 'entry-3'])
})

test('ST-007 c4: Add transaction on Home opens the add form', async ({ page }) => {
  await signIn(page)
  await page.goto('/')
  await page
    .getByRole('link', { name: 'Add transaction' })
    .or(page.getByRole('button', { name: 'Add transaction' }))
    .first()
    .click()
  await expect(page).toHaveURL(/\/transactions\/new$/)
})

test('ST-007 c5: adding, editing and deleting a transaction updates Home at once', async ({ page }) => {
  await signIn(page)
  await seedExample(page)
  await page.goto('/')
  await expect(page.getByText(rupees('1,700')).first()).toBeVisible()

  const addedId = await addTransaction(page, 'expense', '300', 'Food & Dining', day(0), 'snack')
  await page.goto('/')
  await expect(page.getByText(rupees('2,000')).first()).toBeVisible()
  await expect(page.getByText(rupees('800')).first()).toBeVisible()
  await expect(page.getByText('snack').first()).toBeVisible()
  expect((await homeFigures(page)).expensePaise).toBe(200000)

  const edit = await page.request.patch(`/api/transactions/${addedId}`, { data: { amount: '400' } })
  expect(edit.ok()).toBeTruthy()
  await page.reload()
  await expect(page.getByText(rupees('2,100')).first()).toBeVisible()
  await expect(page.getByText(rupees('900')).first()).toBeVisible()

  const removal = await page.request.delete(`/api/transactions/${addedId}`)
  expect(removal.status()).toBe(204)
  await page.reload()
  await expect(page.getByText(rupees('1,700')).first()).toBeVisible()
  await expect(page.getByText('snack')).toHaveCount(0)
})

test('ST-007 c6: adding a category shows its name on Home straight away', async ({ page }) => {
  await signIn(page)
  await addTransaction(page, 'expense', '100', 'Transport', day(0), 'bus')
  await page.goto('/')
  await expect(page.getByText('Transport').first()).toBeVisible()
  const categoryId = await addCategory(page, 'Pets')
  await addTransaction(page, 'expense', '250', categoryId, day(0), 'food for dog')
  await page.reload()
  await expect(page.getByText('Pets').first()).toBeVisible()
  await expect(page.getByText(rupees('250')).first()).toBeVisible()
})

test('ST-007 c6: renaming a category shows the new name on Home straight away', async ({ page }) => {
  await signIn(page)
  const categoryId = await addCategory(page, 'Pets')
  await addTransaction(page, 'expense', '250', categoryId, day(0), 'toy')
  await page.goto('/')
  await expect(page.getByText('Pets').first()).toBeVisible()
  const rename = await page.request.patch(`/api/categories/${categoryId}`, { data: { name: 'Cats' } })
  expect(rename.ok()).toBeTruthy()
  await page.reload()
  await expect(page.getByText('Cats').first()).toBeVisible()
  await expect(page.getByText('Pets')).toHaveCount(0)
})

test('ST-007 c6: deleting a category moves its spending to Others on Home', async ({ page }) => {
  await signIn(page)
  const categoryId = await addCategory(page, 'Pets')
  for (let number = 1; number <= 12; number += 1) {
    await addTransaction(page, 'expense', '500', categoryId, day(0), `pet-${number}`)
  }
  await page.goto('/')
  await expect(page.getByText('Pets').first()).toBeVisible()
  await expect(page.getByText(rupees('6,000')).first()).toBeVisible()

  const removal = await page.request.delete(`/api/categories/${categoryId}`)
  expect(removal.ok()).toBeTruthy()
  await page.reload()
  await expect(page.getByText('Others').first()).toBeVisible()
  await expect(page.getByText(rupees('6,000')).first()).toBeVisible()
  await expect(page.getByText('Pets')).toHaveCount(0)
  const figures = await homeFigures(page)
  expect(figures.categories).toEqual([expect.objectContaining({ category: 'Others', amountPaise: 600000 })])
})

test('ST-007 c7: a month with no transactions shows the empty message', async ({ page }) => {
  await signIn(page)
  await addTransaction(page, 'expense', '900', 'Food & Dining', lastMonthDay(), 'last month only')
  await page.goto('/')
  await expect(page.getByText('No transactions this month yet. Add your first one.')).toBeVisible()
})

test('ST-007 c8: Home shows "Loading this month…" while it loads', async ({ page }) => {
  await signIn(page)
  await addTransaction(page, 'expense', '500', 'Food & Dining', day(0), 'lunch')
  const release = await holdApi(page, '**/api/insights/home')
  await page.goto('/')
  await expect(page.getByText('Loading this month…')).toBeVisible()
  await release()
  await expect(page.getByText('Loading this month…')).toHaveCount(0)
})

test('ST-007 c9: a failed load shows the error and a Try again button', async ({ page }) => {
  await signIn(page)
  await breakApi(page, '**/api/insights/home')
  await page.goto('/')
  await expect(page.getByText("Couldn't load Home. Try again.")).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})
