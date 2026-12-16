import { breakApi, day, expect, holdApi, test } from '../support'
import type { Page } from '@playwright/test'

async function signIn(page: Page) {
  const response = await page.request.post('/api/auth/login', {
    data: { username: 'admin', password: 'admin' },
  })
  expect(response.status()).toBe(200)
}

async function addViaApi(
  page: Page,
  data: { type: string; amount: string; category: string; date: string; note?: string },
) {
  const response = await page.request.post('/api/transactions', { data: { note: '', ...data } })
  expect(response.status()).toBe(201)
}

async function storedCount(page: Page): Promise<number> {
  const response = await page.request.get('/api/transactions')
  expect(response.status()).toBe(200)
  return ((await response.json()) as unknown[]).length
}

async function openForm(page: Page) {
  await signIn(page)
  await page.goto('/transactions/new')
  await expect(page.getByRole('button', { name: 'Save transaction' })).toBeVisible()
}

async function fillForm(page: Page, amount: string, category: string, date?: string) {
  await page.getByLabel(/Amount/).fill(amount)
  await page.getByLabel('Category').selectOption({ label: category })
  if (date) await page.getByLabel('Date').fill(date)
}

test('ST-003 c1: the add form starts with Expense, today and the cursor in Amount', async ({ page }) => {
  await openForm(page)
  await expect(page.getByLabel('Type')).toHaveValue('expense')
  await expect(page.getByLabel('Date')).toHaveValue(day(0))
  await expect(page.getByLabel(/Amount/)).toBeFocused()
})

test('ST-003 c2: a valid transaction opens Transactions with the entry and "Transaction saved."', async ({ page }) => {
  await openForm(page)
  await fillForm(page, '500', 'Food & Dining')
  await page.getByLabel(/Note/).fill('lunch')
  await page.getByRole('button', { name: 'Save transaction' }).click()
  await expect(page).toHaveURL(/\/transactions$/)
  await expect(page.getByText('Transaction saved.')).toBeVisible()
  await expect(page.getByText('Today', { exact: true })).toBeVisible()
  await expect(page.getByText('−₹500.00')).toBeVisible()
  await expect(page.getByText('Food & Dining').first()).toBeVisible()
  await expect(page.getByText('lunch')).toBeVisible()
  expect(await storedCount(page)).toBe(1)
})

test('ST-003 c3: the button says "Saving…" while the form is saved', async ({ page }) => {
  await openForm(page)
  await fillForm(page, '500', 'Food & Dining')
  const release = await holdApi(page, '**/api/transactions*')
  await page.getByRole('button', { name: 'Save transaction' }).click()
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeVisible()
  await release()
  await expect(page.getByText('Transaction saved.')).toBeVisible()
})

test('ST-003 c4: categories offered follow the type, plus Others', async ({ page }) => {
  await openForm(page)
  const options = page.getByLabel('Category').getByRole('option')
  await expect(options.filter({ hasText: 'Food & Dining' })).toHaveCount(1)
  await expect(options.filter({ hasText: 'Others' })).toHaveCount(1)
  await expect(options.filter({ hasText: 'Salary' })).toHaveCount(0)
  await page.getByLabel('Type').selectOption({ label: 'Income' })
  await expect(options.filter({ hasText: 'Salary' })).toHaveCount(1)
  await expect(options.filter({ hasText: 'Other Income' })).toHaveCount(1)
  await expect(options.filter({ hasText: 'Others' })).toHaveCount(1)
  await expect(options.filter({ hasText: 'Food & Dining' })).toHaveCount(0)
})

test('ST-003 c5: changing the type resets the chosen category', async ({ page }) => {
  await openForm(page)
  await page.getByLabel('Category').selectOption({ label: 'Food & Dining' })
  await expect(page.getByLabel('Category')).not.toHaveValue('')
  await page.getByLabel('Type').selectOption({ label: 'Income' })
  await expect(page.getByLabel('Category')).toHaveValue('')
})

test('ST-003 c6: an amount of zero is refused beside Amount and nothing is saved', async ({ page }) => {
  await openForm(page)
  await fillForm(page, '0', 'Food & Dining')
  await page.getByRole('button', { name: 'Save transaction' }).click()
  await expect(page.getByText('Amount must be more than zero.')).toBeVisible()
  await expect(page).toHaveURL(/\/transactions\/new/)
  expect(await storedCount(page)).toBe(0)
})

test('ST-003 c7: more than two decimal places is refused beside Amount', async ({ page }) => {
  await openForm(page)
  await fillForm(page, '10.505', 'Food & Dining')
  await page.getByRole('button', { name: 'Save transaction' }).click()
  await expect(page.getByText('Amount can have at most two decimal places.')).toBeVisible()
  expect(await storedCount(page)).toBe(0)
})

test('ST-003 c8: a date after today is refused', async ({ page }) => {
  await openForm(page)
  await fillForm(page, '500', 'Food & Dining', day(1))
  await page.getByRole('button', { name: 'Save transaction' }).click()
  await expect(page.getByText("Date can't be in the future.")).toBeVisible()
  expect(await storedCount(page)).toBe(0)
})

test('ST-003 c9: a category that does not fit the type is refused', async ({ page }) => {
  await signIn(page)
  const response = await page.request.post('/api/transactions', {
    data: { type: 'income', amount: '500', category: 'Food & Dining', date: day(0), note: '' },
  })
  expect(response.status()).toBe(400)
  const body = await response.json()
  expect(body.detail).toBe('Pick a category that fits this type.')
  expect(body.field).toBe('category')
  const reverse = await page.request.post('/api/transactions', {
    data: { type: 'expense', amount: '500', category: 'Salary', date: day(0), note: '' },
  })
  expect(reverse.status()).toBe(400)
  expect((await reverse.json()).detail).toBe('Pick a category that fits this type.')
  expect(await storedCount(page)).toBe(0)
})

test('ST-003 c10: the API answers 400 with a sentence and the field, and saves nothing', async ({ page }) => {
  await signIn(page)
  const valid = { type: 'expense', amount: '500', category: 'Food & Dining', date: day(0), note: '' }
  const cases: Array<[Record<string, unknown>, string, string]> = [
    [{ amount: '0' }, 'Amount must be more than zero.', 'amount'],
    [{ amount: '-5' }, 'Amount must be more than zero.', 'amount'],
    [{ amount: '10.505' }, 'Amount can have at most two decimal places.', 'amount'],
    [{ amount: 'abc' }, 'Enter the amount as a number.', 'amount'],
    [{ date: day(1) }, "Date can't be in the future.", 'date'],
    [{ date: '2026-02-30' }, 'Enter a valid date.', 'date'],
    [{ type: 'gift' }, 'Choose expense or income.', 'type'],
    [{ category: 'No such category' }, 'Pick a category that fits this type.', 'category'],
  ]
  for (const [change, detail, field] of cases) {
    const response = await page.request.post('/api/transactions', { data: { ...valid, ...change } })
    expect(response.status(), JSON.stringify(change)).toBe(400)
    const body = await response.json()
    expect(body.detail, JSON.stringify(change)).toBe(detail)
    expect(body.field, JSON.stringify(change)).toBe(field)
  }
  expect(await storedCount(page)).toBe(0)
})

test('ST-003 c11: transactions are grouped by day, Today then Yesterday, newest first', async ({ page }) => {
  await signIn(page)
  await addViaApi(page, { type: 'income', amount: '125000', category: 'Salary', date: day(-1) })
  await addViaApi(page, { type: 'expense', amount: '500', category: 'Food & Dining', date: day(0) })
  await page.goto('/transactions')
  const today = page.getByText('Today', { exact: true })
  const yesterday = page.getByText('Yesterday', { exact: true })
  await expect(today).toBeVisible()
  await expect(yesterday).toBeVisible()
  const todayBox = await today.boundingBox()
  const yesterdayBox = await yesterday.boundingBox()
  expect(todayBox!.y).toBeLessThan(yesterdayBox!.y)
  const expenseBox = await page.getByText('−₹500.00').boundingBox()
  const incomeBox = await page.getByText('+₹1,25,000.00').boundingBox()
  expect(expenseBox!.y).toBeLessThan(incomeBox!.y)
})

test('ST-003 c12: amounts use Indian grouping, two decimals, "+" for income and "−" for expenses', async ({ page }) => {
  await signIn(page)
  await addViaApi(page, { type: 'income', amount: '125000', category: 'Salary', date: day(-1) })
  await addViaApi(page, { type: 'expense', amount: '500', category: 'Food & Dining', date: day(0) })
  await addViaApi(page, { type: 'expense', amount: '12.5', category: 'Transport', date: day(0) })
  await page.goto('/transactions')
  await expect(page.getByText('+₹1,25,000.00')).toBeVisible()
  await expect(page.getByText('−₹500.00')).toBeVisible()
  await expect(page.getByText('−₹12.50')).toBeVisible()
})

test('ST-003 c13: with no transactions the empty message is shown', async ({ page }) => {
  await signIn(page)
  await page.goto('/transactions')
  await expect(page.getByText('No transactions yet. Add one or load sample data in Settings.')).toBeVisible()
})

test('ST-003 c14: "Loading transactions…" shows while the list loads', async ({ page }) => {
  await signIn(page)
  const release = await holdApi(page, '**/api/transactions*')
  await page.goto('/transactions')
  await expect(page.getByText('Loading transactions…')).toBeVisible()
  await release()
  await expect(page.getByText('No transactions yet. Add one or load sample data in Settings.')).toBeVisible()
})

test("ST-003 c15: a failed load shows \"Couldn't load transactions. Try again.\"", async ({ page }) => {
  await signIn(page)
  await breakApi(page, '**/api/transactions*')
  await page.goto('/transactions')
  await expect(page.getByText("Couldn't load transactions. Try again.")).toBeVisible()
})
