import { expect, test, day } from '../support'
import type { Page } from '@playwright/test'

interface Row {
  id: string
  amount: string
  amountPaise: number
  categoryId: string
  category: string
  date: string
  note: string
  type: string
}

async function signIn(page: Page): Promise<void> {
  const response = await page.request.post('/api/auth/login', { data: { username: 'admin', password: 'admin' } })
  expect(response.status()).toBe(200)
}

async function addExpense(page: Page, amount: string, date: string, note = ''): Promise<Row> {
  const response = await page.request.post('/api/transactions', {
    data: { type: 'expense', amount, category: 'Food & Dining', date, note },
  })
  expect(response.status()).toBe(201)
  return (await response.json()) as Row
}

async function allRows(page: Page): Promise<Row[]> {
  const response = await page.request.get('/api/transactions')
  expect(response.status()).toBe(200)
  return (await response.json()) as Row[]
}

function editControl(page: Page) {
  return page.getByRole('link', { name: /^Edit/ }).or(page.getByRole('button', { name: /^Edit/ }))
}

function deleteControl(page: Page) {
  return page.getByRole('button', { name: /^Delete/ }).or(page.getByRole('link', { name: /^Delete/ }))
}

async function openEditForm(page: Page): Promise<void> {
  await page.goto('/transactions')
  await editControl(page).first().click()
  await expect(page.getByLabel(/Amount/)).toBeVisible()
}

test('ST-005 c1: Edit opens the form filled with the transaction', async ({ page }) => {
  await signIn(page)
  const row = await addExpense(page, '500', day(0), 'team lunch')
  await openEditForm(page)
  await expect(page).toHaveURL(new RegExp(`/transactions/${row.id}/edit`))
  await expect(page.getByLabel(/Amount/)).toHaveValue(/^500(\.00)?$/)
  await expect(page.getByLabel('Category')).toHaveValue(row.categoryId)
  await expect(page.getByLabel('Date')).toHaveValue(day(0))
  await expect(page.getByLabel(/Note/)).toHaveValue('team lunch')
})

test('ST-005 c2: saving a change shows the update and "Transaction saved."', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '500', day(0))
  await openEditForm(page)
  await page.getByLabel(/Amount/).fill('450')
  await page.getByLabel(/Note/).fill('lunch with team')
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page).toHaveURL(/\/transactions$/)
  await expect(page.getByText('Transaction saved.')).toBeVisible()
  await expect(page.getByText('₹450.00')).toBeVisible()
  await expect(page.getByText('lunch with team')).toBeVisible()
  const rows = await allRows(page)
  expect(rows).toHaveLength(1)
  expect(rows[0]?.amountPaise).toBe(45000)
  expect(rows[0]?.note).toBe('lunch with team')
})

test('ST-005 c3: a future date is refused with the add-form message and the old date is kept', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '500', day(0), 'keep')
  await openEditForm(page)
  await page.getByLabel('Date').fill(day(14))
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText("Date can't be in the future.")).toBeVisible()
  const rows = await allRows(page)
  expect(rows[0]?.date).toBe(day(0))
})

test('ST-005 c3: a zero amount is refused in the page and the old amount is kept', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '500', day(0))
  await openEditForm(page)
  await page.getByLabel(/Amount/).fill('0')
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(page.getByText('Amount must be more than zero.')).toBeVisible()
  expect((await allRows(page))[0]?.amountPaise).toBe(50000)
})

test('ST-005 c3: the API refuses broken edits with the add-form messages and keeps old values', async ({ page }) => {
  await signIn(page)
  const row = await addExpense(page, '500', day(0), 'keep')

  const decimals = await page.request.patch(`/api/transactions/${row.id}`, { data: { amount: '10.123' } })
  expect(decimals.status()).toBe(400)
  expect((await decimals.json()).detail).toBe('Amount can have at most two decimal places.')

  const future = await page.request.patch(`/api/transactions/${row.id}`, { data: { date: day(14) } })
  expect(future.status()).toBe(400)
  expect((await future.json()).detail).toBe("Date can't be in the future.")

  const misfit = await page.request.patch(`/api/transactions/${row.id}`, { data: { category: 'Salary' } })
  expect(misfit.status()).toBe(400)
  expect((await misfit.json()).detail).toBe('Pick a category that fits this type.')

  const after = (await allRows(page))[0]
  expect(after?.amountPaise).toBe(50000)
  expect(after?.date).toBe(day(0))
  expect(after?.category).toBe('Food & Dining')
  expect(after?.note).toBe('keep')
})

test('ST-005 c4: Delete opens a confirmation box and deletes nothing yet', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '500', day(0))
  await page.goto('/transactions')
  await deleteControl(page).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Delete transaction' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
  expect(await allRows(page)).toHaveLength(1)
})

test('ST-005 c5: confirming removes the transaction and shows "Transaction deleted."', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '500', day(0))
  await page.goto('/transactions')
  await expect(page.getByText('₹500.00')).toBeVisible()
  await deleteControl(page).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete transaction' }).click()
  await expect(page.getByText('Transaction deleted.')).toBeVisible()
  await expect(page.getByText('₹500.00')).toHaveCount(0)
  expect(await allRows(page)).toHaveLength(0)
})

test('ST-005 c6: Cancel closes the box and keeps the transaction', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '500', day(0))
  await page.goto('/transactions')
  await deleteControl(page).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('₹500.00')).toBeVisible()
  expect(await allRows(page)).toHaveLength(1)
})

test('ST-005 c6: Escape closes the box and keeps the transaction', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '500', day(0))
  await page.goto('/transactions')
  await deleteControl(page).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('₹500.00')).toBeVisible()
  expect(await allRows(page)).toHaveLength(1)
})

test('ST-005 c7: editing or deleting a missing transaction answers 404', async ({ page }) => {
  await signIn(page)
  const missing = '000000000000000000000000'
  const edit = await page.request.patch(`/api/transactions/${missing}`, { data: { amount: '10' } })
  expect(edit.status()).toBe(404)
  const remove = await page.request.delete(`/api/transactions/${missing}`)
  expect(remove.status()).toBe(404)
  const badEdit = await page.request.patch('/api/transactions/not-an-id', { data: { amount: '10' } })
  expect(badEdit.status()).toBe(404)
  const badRemove = await page.request.delete('/api/transactions/not-an-id')
  expect(badRemove.status()).toBe(404)
})
