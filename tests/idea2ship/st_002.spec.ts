import { expect, holdApi, test } from '../support'
import type { Page } from '@playwright/test'

const EXPENSE_NAMES = [
  'Food & Dining',
  'Shopping',
  'Transport',
  'Entertainment',
  'Bills & Utilities',
  'Health',
  'Travel',
  'Groceries',
  'Subscriptions',
]

interface CategoryRow {
  id: string
  name: string
  type: string
  icon: string
  color: string
  isBuiltIn: boolean
}

async function signIn(page: Page): Promise<void> {
  const response = await page.request.post('/api/auth/login', {
    data: { username: 'admin', password: 'admin' },
  })
  expect(response.status()).toBe(200)
}

async function listCategories(page: Page): Promise<CategoryRow[]> {
  const response = await page.request.get('/api/categories')
  expect(response.status()).toBe(200)
  return (await response.json()) as CategoryRow[]
}

async function addCategoryByApi(page: Page, name: string, type: 'expense' | 'income', color = '#8A4FFF') {
  return page.request.post('/api/categories', { data: { name, type, icon: 'paw', color } })
}

async function openCategories(page: Page): Promise<void> {
  await signIn(page)
  await page.goto('/categories')
}

/** The add form may sit behind an "Add category" button; open it only if the name field is hidden. */
async function openForm(page: Page): Promise<void> {
  const name = page.getByLabel('Name')
  if (await name.first().isVisible()) return
  await page.getByRole('button', { name: /add.*category|new category/i }).first().click()
  await expect(name.first()).toBeVisible()
}

async function submitForm(page: Page): Promise<void> {
  await page.locator('form').getByRole('button', { name: /add|save|create/i }).first().click()
}

test('ST-002 c1: lists the nine ready-made expense categories', async ({ page }) => {
  await openCategories(page)
  const rows = await listCategories(page)
  for (const name of EXPENSE_NAMES) {
    const row = rows.find((item) => item.name === name)
    expect(row, name).toBeDefined()
    expect(row?.type).toBe('expense')
    expect(row?.isBuiltIn).toBe(true)
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  }
})

test('ST-002 c2: lists Salary, Other Income and Others', async ({ page }) => {
  await openCategories(page)
  const rows = await listCategories(page)
  expect(rows.find((item) => item.name === 'Salary')?.type).toBe('income')
  expect(rows.find((item) => item.name === 'Other Income')?.type).toBe('income')
  expect(rows.find((item) => item.name === 'Others')?.type).toBe('both')
  for (const name of ['Salary', 'Other Income', 'Others']) {
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  }
})

test('ST-002 c3: no Delete option beside ready-made categories', async ({ page }) => {
  await openCategories(page)
  await expect(page.getByText('Salary', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /delete/i })).toHaveCount(0)
})

test('ST-002 c4: deleting a ready-made category is refused with 403', async ({ page }) => {
  await signIn(page)
  const rows = await listCategories(page)
  for (const name of ['Salary', 'Food & Dining', 'Others']) {
    const row = rows.find((item) => item.name === name)
    const response = await page.request.delete(`/api/categories/${row?.id}`)
    expect(response.status(), name).toBe(403)
  }
  const after = await listCategories(page)
  expect(after.some((item) => item.name === 'Salary')).toBe(true)
})

test('ST-002 c5: adding Pets shows it with "Category saved."', async ({ page }) => {
  await openCategories(page)
  await openForm(page)
  await page.getByLabel('Name').first().fill('Pets')
  const type = page.getByLabel('Used for')
  if (await type.count()) await type.selectOption('expense')
  await page.getByLabel('Icon').selectOption({ index: 1 })
  await page.getByLabel('Colour').selectOption({ index: 1 })
  await submitForm(page)
  await expect(page.getByText('Category saved.')).toBeVisible()
  await expect(page.getByText('Pets', { exact: true }).first()).toBeVisible()
  const rows = await listCategories(page)
  const pets = rows.filter((item) => item.name === 'Pets')
  expect(pets).toHaveLength(1)
  expect(pets[0]?.type).toBe('expense')
  expect(pets[0]?.isBuiltIn).toBe(false)
})

test('ST-002 c5: the API creates Pets with the exact values given', async ({ page }) => {
  await signIn(page)
  const response = await addCategoryByApi(page, 'Pets', 'expense', '#8A4FFF')
  expect(response.status()).toBe(201)
  const body = (await response.json()) as CategoryRow
  expect(body.name).toBe('Pets')
  expect(body.type).toBe('expense')
  expect(body.color).toBe('#8A4FFF')
  expect(body.icon).toBe('paw')
})

test('ST-002 c6: changing name shows new values and "Category saved."', async ({ page }) => {
  await signIn(page)
  expect((await addCategoryByApi(page, 'Pets', 'expense')).status()).toBe(201)
  await page.goto('/categories')
  await page.getByRole('button', { name: /edit/i }).first().click()
  const name = page.getByLabel('Name').first()
  await name.fill('Pet care')
  await submitForm(page)
  await expect(page.getByText('Category saved.')).toBeVisible()
  await expect(page.getByText('Pet care', { exact: true }).first()).toBeVisible()
  const rows = await listCategories(page)
  expect(rows.some((item) => item.name === 'Pet care')).toBe(true)
  expect(rows.some((item) => item.name === 'Pets')).toBe(false)
})

test('ST-002 c6: the API changes name, icon and colour of an own category', async ({ page }) => {
  await signIn(page)
  const created = (await (await addCategoryByApi(page, 'Pets', 'expense')).json()) as CategoryRow
  const response = await page.request.patch(`/api/categories/${created.id}`, {
    data: { name: 'Pet care', icon: 'gift', color: '#112233' },
  })
  expect(response.status()).toBe(200)
  const body = (await response.json()) as CategoryRow
  expect(body.name).toBe('Pet care')
  expect(body.icon).toBe('gift')
  expect(body.color).toBe('#112233')
})

test('ST-002 c7: an empty or blank name is refused with "Enter a name."', async ({ page }) => {
  await openCategories(page)
  await openForm(page)
  await page.getByLabel('Name').first().fill('   ')
  await submitForm(page)
  await expect(page.getByText('Enter a name.')).toBeVisible()
  const rows = await listCategories(page)
  expect(rows.filter((item) => !item.isBuiltIn)).toHaveLength(0)
})

test('ST-002 c7: the API refuses a blank name with 400', async ({ page }) => {
  await signIn(page)
  for (const name of ['', '   ']) {
    const response = await addCategoryByApi(page, name, 'expense')
    expect(response.status()).toBe(400)
    expect(((await response.json()) as { detail: string }).detail).toBe('Enter a name.')
  }
})

test('ST-002 c8: a same-type name in other letters is refused', async ({ page }) => {
  await signIn(page)
  expect((await addCategoryByApi(page, 'Pets', 'expense')).status()).toBe(201)
  const response = await addCategoryByApi(page, 'pets', 'expense')
  expect(response.status()).toBe(409)
  expect(((await response.json()) as { detail: string }).detail).toBe(
    'A category with this name already exists.',
  )
  const rows = await listCategories(page)
  expect(rows.filter((item) => item.name.toLowerCase() === 'pets')).toHaveLength(1)
})

test('ST-002 c8: the page shows the duplicate message', async ({ page }) => {
  await signIn(page)
  expect((await addCategoryByApi(page, 'Pets', 'expense')).status()).toBe(201)
  await page.goto('/categories')
  await openForm(page)
  await page.getByLabel('Name').first().fill('pets')
  const type = page.getByLabel('Used for')
  if (await type.count()) await type.selectOption('expense')
  await submitForm(page)
  await expect(page.getByText('A category with this name already exists.')).toBeVisible()
})

test('ST-002 c8: a name equal to Others is a duplicate for both types', async ({ page }) => {
  await signIn(page)
  expect((await addCategoryByApi(page, 'others', 'expense')).status()).toBe(409)
  expect((await addCategoryByApi(page, 'OTHERS', 'income')).status()).toBe(409)
})

test('ST-002 c8: an income category named Pets is allowed beside expense Pets', async ({ page }) => {
  await signIn(page)
  expect((await addCategoryByApi(page, 'Pets', 'expense')).status()).toBe(201)
  const income = await addCategoryByApi(page, 'Pets', 'income')
  expect(income.status()).toBe(201)
  expect(((await income.json()) as CategoryRow).type).toBe('income')
  const rows = await listCategories(page)
  expect(rows.filter((item) => item.name === 'Pets')).toHaveLength(2)
})

test('ST-002 c9: editing a ready-made category is refused with 403', async ({ page }) => {
  await signIn(page)
  const rows = await listCategories(page)
  const salary = rows.find((item) => item.name === 'Salary')
  const response = await page.request.patch(`/api/categories/${salary?.id}`, {
    data: { name: 'Pay' },
  })
  expect(response.status()).toBe(403)
  const after = await listCategories(page)
  expect(after.find((item) => item.id === salary?.id)?.name).toBe('Salary')
})

test('ST-002 c10: with no own categories the page says so', async ({ page }) => {
  await openCategories(page)
  await expect(page.getByText("You haven't added any categories yet.")).toBeVisible()
})

test('ST-002 c10: the empty message goes away once one is added', async ({ page }) => {
  await signIn(page)
  expect((await addCategoryByApi(page, 'Pets', 'expense')).status()).toBe(201)
  await page.goto('/categories')
  await expect(page.getByText('Pets', { exact: true }).first()).toBeVisible()
  await expect(page.getByText("You haven't added any categories yet.")).toHaveCount(0)
})

test('ST-002 c11: shows "Loading categories…" while loading', async ({ page }) => {
  await signIn(page)
  const release = await holdApi(page, '**/api/categories')
  await page.goto('/categories')
  await expect(page.getByText('Loading categories…')).toBeVisible()
  await release()
  await expect(page.getByText('Salary', { exact: true }).first()).toBeVisible()
})
