import { day, expect, test } from '../support'
import type { APIRequestContext, Page } from '@playwright/test'

interface CategoryRow {
  id: string
  name: string
  isBuiltIn: boolean
}

async function signIn(page: Page): Promise<void> {
  const response = await page.request.post('/api/auth/login', { data: { username: 'admin', password: 'admin' } })
  expect(response.status()).toBe(200)
}

async function categories(request: APIRequestContext): Promise<CategoryRow[]> {
  const response = await request.get('/api/categories')
  expect(response.status()).toBe(200)
  return (await response.json()) as CategoryRow[]
}

async function addCategory(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.post('/api/categories', {
    data: { name, type: 'expense', icon: 'paw', color: '#1D4ED8' },
  })
  expect(response.status()).toBe(201)
  return ((await response.json()) as CategoryRow).id
}

async function addTransactions(request: APIRequestContext, categoryId: string, count: number, notePrefix = 'Pet item'): Promise<void> {
  for (let index = 1; index <= count; index += 1) {
    const response = await request.post('/api/transactions', {
      data: { type: 'expense', amount: '100.00', category: categoryId, date: day(0), note: `${notePrefix} ${index}` },
    })
    expect(response.status()).toBe(201)
  }
}

async function openDialogFor(page: Page): Promise<void> {
  await page.goto('/categories')
  await page.getByRole('button', { name: /^Delete(?! category)/ }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
}

test('ST-006 c1: a Delete option sits beside each custom category and none beside ready-made ones', async ({ page }) => {
  await signIn(page)
  await addCategory(page.request, 'Pets')
  await addCategory(page.request, 'Gadgets')
  await page.goto('/categories')
  await expect(page.getByText('Pets').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Delete/ })).toHaveCount(2)
  await expect(page.getByRole('button', { name: /Pets/ }).filter({ hasText: /Delete/ }).or(page.getByRole('button', { name: /^Delete/ }).first())).toBeVisible()
})

test('ST-006 c2: Delete opens a box with the count and both buttons, and deletes nothing yet', async ({ page }) => {
  await signIn(page)
  const petsId = await addCategory(page.request, 'Pets')
  await addTransactions(page.request, petsId, 12)
  await openDialogFor(page)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('12 transactions will move to Others.')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Delete category', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible()
  const rows = await categories(page.request)
  expect(rows.some((row) => row.id === petsId)).toBe(true)
  const impact = await page.request.get(`/api/categories/${petsId}/impact`)
  expect(((await impact.json()) as { transactionCount: number }).transactionCount).toBe(12)
})

test('ST-006 c2: a category with 0 transactions says 0 will move and can be deleted', async ({ page }) => {
  await signIn(page)
  const petsId = await addCategory(page.request, 'Pets')
  await openDialogFor(page)
  await expect(page.getByRole('dialog').getByText('0 transactions will move to Others.')).toBeVisible()
  await page.getByRole('button', { name: 'Delete category', exact: true }).click()
  await expect(page.getByText('Category deleted. 0 transactions moved to Others.')).toBeVisible()
  const rows = await categories(page.request)
  expect(rows.some((row) => row.id === petsId)).toBe(false)
})

test('ST-006 c3: Delete category removes it, moves its 12 transactions and shows the real count', async ({ page }) => {
  await signIn(page)
  const petsId = await addCategory(page.request, 'Pets')
  await addTransactions(page.request, petsId, 12)
  await openDialogFor(page)
  await page.getByRole('button', { name: 'Delete category', exact: true }).click()
  await expect(page.getByText('Category deleted. 12 transactions moved to Others.')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const rows = await categories(page.request)
  expect(rows.some((row) => row.id === petsId)).toBe(false)
  const list = await page.request.get('/api/transactions')
  const moved = ((await list.json()) as { category: string; note: string }[]).filter((row) => row.note.startsWith('Pet item'))
  expect(moved).toHaveLength(12)
  for (const row of moved) expect(row.category).toBe('Others')
})

test('ST-006 c4: Cancel closes the box and keeps the category and its transactions', async ({ page }) => {
  await signIn(page)
  const petsId = await addCategory(page.request, 'Pets')
  await addTransactions(page.request, petsId, 3)
  await openDialogFor(page)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const rows = await categories(page.request)
  expect(rows.some((row) => row.id === petsId)).toBe(true)
  const impact = await page.request.get(`/api/categories/${petsId}/impact`)
  expect(((await impact.json()) as { transactionCount: number }).transactionCount).toBe(3)
})

test('ST-006 c4: Escape closes the box and keeps the category and its transactions', async ({ page }) => {
  await signIn(page)
  const petsId = await addCategory(page.request, 'Pets')
  await addTransactions(page.request, petsId, 3)
  await openDialogFor(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const rows = await categories(page.request)
  expect(rows.some((row) => row.id === petsId)).toBe(true)
  const impact = await page.request.get(`/api/categories/${petsId}/impact`)
  expect(((await impact.json()) as { transactionCount: number }).transactionCount).toBe(3)
})

test('ST-006 c5: former transactions show under Others on the Transactions page straight away', async ({ page }) => {
  await signIn(page)
  const petsId = await addCategory(page.request, 'Pets')
  await addTransactions(page.request, petsId, 2, 'Kibble')
  await openDialogFor(page)
  await page.getByRole('button', { name: 'Delete category', exact: true }).click()
  await expect(page.getByText('Category deleted. 2 transactions moved to Others.')).toBeVisible()
  await page.goto('/transactions')
  await expect(page.getByText('Kibble 1')).toBeVisible()
  await expect(page.getByText('Kibble 2')).toBeVisible()
  const list = await page.request.get('/api/transactions')
  const rows = ((await list.json()) as { category: string; note: string }[]).filter((row) => row.note.startsWith('Kibble'))
  expect(rows).toHaveLength(2)
  for (const row of rows) expect(row.category).toBe('Others')
})

test('ST-006 c6: Home and Insights totals change straight away after the delete', async ({ page }) => {
  await signIn(page)
  const petsId = await addCategory(page.request, 'Pets')
  await addTransactions(page.request, petsId, 2)
  // Read the totals first so any saved copy exists before the delete.
  const before = await page.request.get('/api/insights/home')
  const beforeBody = (await before.json()) as { categories: { category: string }[] }
  expect(beforeBody.categories.map((item) => item.category)).toContain('Pets')
  await openDialogFor(page)
  await page.getByRole('button', { name: 'Delete category', exact: true }).click()
  await expect(page.getByText('Category deleted. 2 transactions moved to Others.')).toBeVisible()

  const home = (await (await page.request.get('/api/insights/home')).json()) as {
    expensePaise: number
    categories: { category: string; amountPaise: number }[]
  }
  expect(home.categories.map((item) => item.category)).not.toContain('Pets')
  expect(home.categories.find((item) => item.category === 'Others')?.amountPaise).toBe(20000)
  expect(home.expensePaise).toBe(20000)

  const insights = (await (await page.request.get('/api/insights/categories')).json()) as {
    totalPaise: number
    categories: { category: string; amountPaise: number; count: number }[]
  }
  expect(insights.categories.map((item) => item.category)).not.toContain('Pets')
  const others = insights.categories.find((item) => item.category === 'Others')
  expect(others?.amountPaise).toBe(20000)
  expect(others?.count).toBe(2)
  expect(insights.totalPaise).toBe(20000)
})

test('ST-006 c7: deleting a ready-made category is refused with 403 and changes nothing', async ({ page }) => {
  await signIn(page)
  const before = await categories(page.request)
  const builtIn = before.filter((row) => row.isBuiltIn)
  expect(builtIn.length).toBeGreaterThan(0)
  const food = builtIn.find((row) => row.name === 'Food & Dining')
  expect(food).toBeDefined()
  await addTransactions(page.request, food!.id, 1, 'Meal')
  const response = await page.request.delete(`/api/categories/${food!.id}`)
  expect(response.status()).toBe(403)
  const after = await categories(page.request)
  expect(after.map((row) => row.id).sort()).toEqual(before.map((row) => row.id).sort())
  const list = (await (await page.request.get('/api/transactions')).json()) as { category: string; note: string }[]
  expect(list.find((row) => row.note === 'Meal 1')?.category).toBe('Food & Dining')
  const others = builtIn.find((row) => row.name === 'Others')
  const othersResponse = await page.request.delete(`/api/categories/${others!.id}`)
  expect(othersResponse.status()).toBe(403)
})
