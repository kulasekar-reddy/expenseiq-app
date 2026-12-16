import { expect, test, day, outsideAnswers, holdApi } from '../support'
import type { Page } from '@playwright/test'

const lunch = { intent: 'add_entry', type: 'expense', amount: 500, category: 'Food & Dining', date: day(0), note: 'lunch' }

async function openChat(page: Page) {
  await page.goto('/login')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  await page.goto('/chat')
}

async function send(page: Page, text: string) {
  await page.getByRole('textbox').first().fill(text)
  await page.getByRole('button', { name: 'Send' }).click()
}

const card = (page: Page) => page.getByRole('region', { name: 'Proposed entry' })

async function transactions(page: Page): Promise<Array<Record<string, unknown>>> {
  const response = await page.request.get('/api/transactions')
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as Array<Record<string, unknown>>
}

test('ST-010 c1: a card shows what was understood with Save, Edit and Cancel', async ({ page }) => {
  await outsideAnswers(page, [lunch, { intent: 'add_entry', type: 'income', amount: 80000, category: 'Salary', date: day(-1), note: '' }])
  await openChat(page)
  await send(page, 'I spent 500 on lunch')
  await expect(card(page)).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Save' })).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Edit' })).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Cancel' })).toBeVisible()
  await card(page).getByRole('button', { name: 'Cancel' }).click()
  await send(page, 'Got salary 80000 yesterday')
  await expect(card(page)).toContainText('₹80,000.00')
  await expect(card(page)).toContainText('Salary')
  await expect(card(page)).toContainText(day(-1))
  await expect(card(page)).toContainText('Income')
})

test('ST-010 c2: "I spent 500 on lunch" offers a 500.00 Food & Dining expense dated today', async ({ page }) => {
  await outsideAnswers(page, [lunch])
  await openChat(page)
  await send(page, 'I spent 500 on lunch')
  await expect(card(page)).toContainText('₹500.00')
  await expect(card(page)).toContainText('Food & Dining')
  await expect(card(page)).toContainText(day(0))
  await expect(card(page)).toContainText('lunch')
  await expect(card(page)).toContainText('Expense')
})

test('ST-010 c3: nothing is stored while the card is not saved', async ({ page }) => {
  await outsideAnswers(page, [lunch])
  await openChat(page)
  await send(page, 'I spent 500 on lunch')
  await expect(card(page)).toBeVisible()
  expect(await transactions(page)).toHaveLength(0)
})

test('ST-010 c4: Save stores one transaction and shows the Saved line', async ({ page }) => {
  await outsideAnswers(page, [lunch])
  await openChat(page)
  await send(page, 'I spent 500 on lunch')
  await card(page).getByRole('button', { name: 'Save' }).dblclick()
  await expect(page.getByText('Saved: ₹500.00 in Food & Dining.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  const rows = await transactions(page)
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ type: 'expense', amountPaise: 50000, category: 'Food & Dining', date: day(0), note: 'lunch' })
  await page.goto('/transactions')
  await expect(page.getByText('Today', { exact: true })).toBeVisible()
  await expect(page.getByText('₹500.00').first()).toBeVisible()
})

test('ST-010 c5: Cancel discards the card and stores nothing', async ({ page }) => {
  await outsideAnswers(page, [lunch])
  await openChat(page)
  await send(page, 'I spent 500 on lunch')
  await card(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(card(page)).toHaveCount(0)
  expect(await transactions(page)).toHaveLength(0)
})

test('ST-010 c6: Edit turns the card into fields and the changed values are saved', async ({ page }) => {
  await outsideAnswers(page, [lunch])
  await openChat(page)
  await send(page, 'I spent 500 on lunch')
  await card(page).getByRole('button', { name: 'Edit' }).click()
  await expect(card(page).getByLabel('Type')).toBeVisible()
  await expect(card(page).getByLabel('Amount (₹)')).toBeVisible()
  await expect(card(page).getByLabel('Category')).toBeVisible()
  await expect(card(page).getByLabel('Date')).toBeVisible()
  await expect(card(page).getByLabel('Note (optional)')).toBeVisible()
  await card(page).getByLabel('Amount (₹)').fill('650.50')
  await card(page).getByLabel('Category').selectOption({ label: 'Shopping' })
  await card(page).getByLabel('Date').fill(day(-1))
  await card(page).getByLabel('Note (optional)').fill('shoes')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved: ₹650.50 in Shopping.')).toBeVisible()
  const rows = await transactions(page)
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ amountPaise: 65050, category: 'Shopping', date: day(-1), note: 'shoes' })
})

test('ST-010 c7: edited values that break a rule are refused with the add form messages', async ({ page }) => {
  await outsideAnswers(page, [lunch])
  await openChat(page)
  await send(page, 'I spent 500 on lunch')
  await card(page).getByRole('button', { name: 'Edit' }).click()

  await card(page).getByLabel('Amount (₹)').fill('0')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(card(page).getByText('Amount must be more than zero.')).toBeVisible()

  await card(page).getByLabel('Amount (₹)').fill('12.345')
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(card(page).getByText('Amount can have at most two decimal places.')).toBeVisible()

  await card(page).getByLabel('Amount (₹)').fill('500')
  await card(page).getByLabel('Date').fill(day(5))
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(card(page).getByText("Date can't be in the future.")).toBeVisible()

  await card(page).getByLabel('Date').fill(day(0))
  await card(page).getByLabel('Category').selectOption({ label: 'Choose a category' })
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(card(page).getByText('Pick a category that fits this type.')).toBeVisible()

  expect(await transactions(page)).toHaveLength(0)
})

test('ST-010 c8: a missing amount gets "How much was it?" and no card', async ({ page }) => {
  await outsideAnswers(page, [{ intent: 'add_entry', type: 'expense', amount: null, category: 'Food & Dining', date: day(0), note: 'lunch' }])
  await openChat(page)
  await send(page, 'I spent money on lunch')
  await expect(page.getByText('How much was it?')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  expect(await transactions(page)).toHaveLength(0)
})

test('ST-010 c9: when no category fits, Others is proposed and can be changed', async ({ page }) => {
  await outsideAnswers(page, [{ intent: 'add_entry', type: 'expense', amount: 250, category: 'Haircut', date: day(0), note: 'haircut' }])
  await openChat(page)
  await send(page, 'Paid 250 for a haircut')
  await expect(card(page)).toContainText('Others')
  await expect(card(page)).toContainText('₹250.00')
  await card(page).getByRole('button', { name: 'Edit' }).click()
  await card(page).getByLabel('Category').selectOption({ label: 'Shopping' })
  await card(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Saved: ₹250.00 in Shopping.')).toBeVisible()
  const rows = await transactions(page)
  expect(rows).toHaveLength(1)
  expect(rows[0]).toMatchObject({ category: 'Shopping', amountPaise: 25000 })
})

test('ST-010 c10: "Thinking…" is shown while chat works on a message', async ({ page }) => {
  await outsideAnswers(page, [lunch])
  await openChat(page)
  const release = await holdApi(page, '**/api/chat/interpret')
  await send(page, 'I spent 500 on lunch')
  await expect(page.getByText('Thinking…')).toBeVisible()
  await release()
  await expect(card(page)).toBeVisible()
  await expect(page.getByText('Thinking…')).toHaveCount(0)
})

test('ST-010 c11: chat replies are in English', async ({ page }) => {
  await outsideAnswers(page, [{ intent: 'add_entry', type: 'expense', amount: null, category: 'Others', date: day(0), note: '' }])
  await openChat(page)
  await send(page, 'I spent money on lunch')
  await expect(page.getByText('How much was it?')).toBeVisible()
  await send(page, 'Hello there')
  await expect(page.getByText('The AI is unavailable right now. You can still add transactions by hand.')).toBeVisible()
})

test('ST-010 c12: the AI notice is shown on the Chat page', async ({ page }) => {
  await openChat(page)
  await expect(page.getByText('Messages are sent to an AI service. Avoid personal details.')).toBeVisible()
})
