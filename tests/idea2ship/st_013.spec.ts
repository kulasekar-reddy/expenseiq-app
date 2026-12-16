import { expect, test, day, breakApi, holdApi, outsideAnswers } from '../support'
import type { Page } from '@playwright/test'

async function signIn(page: Page) {
  const response = await page.request.post('/api/auth/login', {
    data: { username: 'admin', password: 'admin' },
  })
  expect(response.ok()).toBeTruthy()
}

async function transactionCount(page: Page): Promise<number> {
  const response = await page.request.get('/api/transactions')
  expect(response.ok()).toBeTruthy()
  return ((await response.json()) as unknown[]).length
}

async function loadSampleByApi(page: Page) {
  const response = await page.request.post('/api/demo/sample')
  expect(response.ok()).toBeTruthy()
}

async function openSettings(page: Page) {
  await signIn(page)
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Load sample data' })).toBeVisible()
}

async function seedEverything(page: Page) {
  await loadSampleByApi(page)
  const created = await page.request.post('/api/categories', {
    data: { name: 'Pets', type: 'expense', icon: 'paw', color: '#475569' },
  })
  expect(created.status()).toBe(201)
  await outsideAnswers(page, [
    { intent: 'add_entry', type: 'expense', amount: 500, category: 'Food & Dining', date: day(0), note: 'lunch' },
  ])
  const chat = await page.request.post('/api/chat/interpret', { data: { message: 'I spent 500 on lunch' } })
  expect(chat.ok()).toBeTruthy()
  const chats = (await (await page.request.get('/api/chat/chats')).json()) as unknown[]
  expect(chats.length).toBe(1)
}

test('ST-013 c1: Load sample data adds transactions and shows "Sample data added."', async ({ page }) => {
  await openSettings(page)
  expect(await transactionCount(page)).toBe(0)
  await page.getByRole('button', { name: 'Load sample data' }).click()
  await expect(page.getByText('Sample data added.')).toBeVisible()
  expect(await transactionCount(page)).toBeGreaterThan(0)
})

test('ST-013 c2: sample transactions show on Transactions, Home and Insights', async ({ page }) => {
  await openSettings(page)
  await page.getByRole('button', { name: 'Load sample data' }).click()
  await expect(page.getByText('Sample data added.')).toBeVisible()

  await page.goto('/transactions')
  await expect(page.getByRole('heading', { name: 'Transactions' }).first()).toBeVisible()
  await expect(page.getByText('Loading transactions…')).toBeHidden()
  await expect(page.getByText(/No transactions yet/)).toBeHidden()
  await expect(page.getByText('Lunch with friends')).toBeVisible()

  await page.goto('/')
  await expect(page.getByText('Loading this month…')).toBeHidden()
  await expect(page.getByText(/No transactions this month yet/)).toBeHidden()
  const home = (await (await page.request.get('/api/insights/home')).json()) as {
    hasTransactions: boolean
    expensePaise: number
  }
  expect(home.hasTransactions).toBe(true)
  expect(home.expensePaise).toBeGreaterThan(0)

  await page.goto('/insights')
  await expect(page.getByText('Loading insights…')).toBeHidden()
  await expect(page.getByText('No spending in this date range.')).toBeHidden()
  const breakdown = (await (await page.request.get('/api/insights/categories')).json()) as {
    totalPaise: number
  }
  expect(breakdown.totalPaise).toBeGreaterThan(0)
})

test('ST-013 c3: loading sample data twice leaves the totals the same', async ({ page }) => {
  await openSettings(page)
  await page.getByRole('button', { name: 'Load sample data' }).click()
  await expect(page.getByText('Sample data added.')).toBeVisible()
  const homeBefore = await (await page.request.get('/api/insights/home')).json()
  const monthBefore = await (await page.request.get('/api/insights/categories')).json()
  const countBefore = await transactionCount(page)

  const second = page.waitForResponse((r) => r.url().includes('/api/demo/sample') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Load sample data' }).click()
  await second
  await expect(page.getByText('Sample data added.')).toBeVisible()

  expect(await (await page.request.get('/api/insights/home')).json()).toEqual(homeBefore)
  expect(await (await page.request.get('/api/insights/categories')).json()).toEqual(monthBefore)
  expect(await transactionCount(page)).toBe(countBefore)
})

test('ST-013 c4: Clear all data opens a confirmation box and removes nothing yet', async ({ page }) => {
  await signIn(page)
  await loadSampleByApi(page)
  const before = await transactionCount(page)
  expect(before).toBeGreaterThan(0)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Clear all data', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(await transactionCount(page)).toBe(before)
  await expect(page.getByText('All data cleared.')).toBeHidden()
})

test('ST-013 c5: confirming removes transactions, custom categories and chats', async ({ page }) => {
  await signIn(page)
  await seedEverything(page)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Clear all data', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /clear all data/i }).click()
  await expect(page.getByText('All data cleared.')).toBeVisible()

  expect(await transactionCount(page)).toBe(0)
  const categories = (await (await page.request.get('/api/categories')).json()) as { name: string }[]
  const names = categories.map((c) => c.name)
  expect(names).not.toContain('Pets')
  expect(names).toContain('Food & Dining')
  expect(names).toContain('Salary')
  const chats = (await (await page.request.get('/api/chat/chats')).json()) as unknown[]
  expect(chats).toEqual([])

  await page.goto('/transactions')
  await expect(page.getByText(/No transactions yet/)).toBeVisible()
})

test('ST-013 c6: after clearing, ready-made categories and Others are still listed', async ({ page }) => {
  await signIn(page)
  await seedEverything(page)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Clear all data', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /clear all data/i }).click()
  await expect(page.getByText('All data cleared.')).toBeVisible()

  const categories = (await (await page.request.get('/api/categories')).json()) as {
    name: string
    isBuiltIn: boolean
  }[]
  const names = categories.map((c) => c.name)
  for (const name of ['Food & Dining', 'Shopping', 'Transport', 'Groceries', 'Salary', 'Other Income', 'Others']) {
    expect(names).toContain(name)
  }
  expect(categories.filter((c) => c.isBuiltIn)).toHaveLength(12)
  expect(categories).toHaveLength(12)
})

test('ST-013 c7: cancelling in the box keeps all data', async ({ page }) => {
  await signIn(page)
  await seedEverything(page)
  const before = await transactionCount(page)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Clear all data', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText('All data cleared.')).toBeHidden()

  expect(await transactionCount(page)).toBe(before)
  const names = ((await (await page.request.get('/api/categories')).json()) as { name: string }[]).map((c) => c.name)
  expect(names).toContain('Pets')
  expect(((await (await page.request.get('/api/chat/chats')).json()) as unknown[]).length).toBe(1)
})

test('ST-013 c8: buttons read "Working…" while the action runs', async ({ page }) => {
  await openSettings(page)
  const releaseSample = await holdApi(page, '**/api/demo/sample')
  await page.getByRole('button', { name: 'Load sample data' }).click()
  await expect(page.getByRole('button', { name: 'Working…' }).first()).toBeVisible()
  await releaseSample()
  await expect(page.getByText('Sample data added.')).toBeVisible()

  const releaseClear = await holdApi(page, '**/api/demo/clear')
  await page.getByRole('button', { name: 'Clear all data', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /clear all data/i }).click()
  await expect(page.getByRole('button', { name: 'Working…' }).first()).toBeVisible()
  await releaseClear()
  await expect(page.getByText('All data cleared.')).toBeVisible()
})

test('ST-013 c9: a failing action shows "Couldn\'t do that. Try again."', async ({ page }) => {
  await openSettings(page)
  await breakApi(page, '**/api/demo/sample')
  await page.getByRole('button', { name: 'Load sample data' }).click()
  await expect(page.getByText("Couldn't do that. Try again.")).toBeVisible()
  await expect(page.getByText('Sample data added.')).toBeHidden()
})

test('ST-013 c9: a failing clear shows "Couldn\'t do that. Try again."', async ({ page }) => {
  await openSettings(page)
  await breakApi(page, '**/api/demo/clear')
  await page.getByRole('button', { name: 'Clear all data', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /clear all data/i }).click()
  await expect(page.getByText("Couldn't do that. Try again.")).toBeVisible()
  await expect(page.getByText('All data cleared.')).toBeHidden()
})

test('ST-013 c10: clearing without confirmation answers 400 and removes nothing', async ({ page }) => {
  await signIn(page)
  await seedEverything(page)
  const before = await transactionCount(page)

  const none = await page.request.post('/api/demo/clear', { data: {} })
  expect(none.status()).toBe(400)
  const notTrue = await page.request.post('/api/demo/clear', { data: { confirm: false } })
  expect(notTrue.status()).toBe(400)
  const asText = await page.request.post('/api/demo/clear', { data: { confirm: 'true' } })
  expect(asText.status()).toBe(400)

  expect(await transactionCount(page)).toBe(before)
  const names = ((await (await page.request.get('/api/categories')).json()) as { name: string }[]).map((c) => c.name)
  expect(names).toContain('Pets')
  expect(((await (await page.request.get('/api/chat/chats')).json()) as unknown[]).length).toBe(1)
})
