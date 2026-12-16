import { expect, test, day, outsideAnswers } from '../support'
import type { Page } from '@playwright/test'

const ADVICE = "I don't give investment or tax advice."
const OUT_OF_SCOPE = 'I can only help with your own income and spending.'

function rupees(paise: number): string {
  const text = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Math.abs(paise) / 100,
  )
  return `₹${text}`
}

/** First and last day of the month `offset` months from the current one. */
function monthRange(offset: number): { from: string; to: string } {
  const [year = 0, month = 1] = day(0).split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10)
  const last = new Date(Date.UTC(year, month + offset, 0)).toISOString().slice(0, 10)
  return { from: first, to: last }
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
}

async function addExpense(page: Page, amount: string, category: string, date: string): Promise<void> {
  const response = await page.request.post('/api/transactions', {
    data: { type: 'expense', amount, category, date, note: '' },
  })
  expect(response.status()).toBe(201)
}

async function seedExampleData(page: Page): Promise<void> {
  await addExpense(page, '500', 'Food & Dining', day(0))
  await addExpense(page, '300', 'Food & Dining', day(0))
  await addExpense(page, '200', 'Transport', day(0))
}

async function ask(page: Page, message: string): Promise<{ status: number; reply?: string }> {
  const response = await page.request.post('/api/chat/interpret', { data: { message } })
  const body = response.ok() ? ((await response.json()) as { reply?: string }) : {}
  return { status: response.status(), reply: body.reply }
}

type Breakdown = {
  totalPaise: number
  categories: { category: string; amountPaise: number }[]
}

async function insights(page: Page, range?: { from: string; to: string }): Promise<Breakdown> {
  const query = range ? `?from=${range.from}&to=${range.to}` : ''
  const response = await page.request.get(`/api/insights/categories${query}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as Breakdown
}

test('ST-011 c1: food question answers with the Food & Dining total for this month', async ({ page }) => {
  await signIn(page)
  await seedExampleData(page)
  await outsideAnswers(page, [{ intent: 'total_spent', category: 'Food & Dining', month: 'this' }])
  const result = await ask(page, 'How much did I spend on food this month?')
  expect(result.status).toBe(200)
  expect(result.reply).toBe('You spent ₹800.00 on Food & Dining this month.')
})

test('ST-011 c1: last month food spending is not mixed into this month', async ({ page }) => {
  await signIn(page)
  await seedExampleData(page)
  await addExpense(page, '999', 'Food & Dining', monthRange(-1).to)
  await outsideAnswers(page, [{ intent: 'total_spent', category: 'Food & Dining', month: 'this' }])
  const result = await ask(page, 'How much did I spend on food this month?')
  expect(result.reply).toBe('You spent ₹800.00 on Food & Dining this month.')
})

test('ST-011 c2: top category names the highest category with its total', async ({ page }) => {
  await signIn(page)
  await seedExampleData(page)
  await outsideAnswers(page, [{ intent: 'top_category', month: 'this' }])
  const result = await ask(page, "What's my top category?")
  expect(result.status).toBe(200)
  expect(result.reply).toBe('Your top category this month is Food & Dining with ₹800.00.')
})

test('ST-011 c3: compare months gives both totals and the difference', async ({ page }) => {
  await signIn(page)
  await addExpense(page, '1000', 'Transport', day(0))
  await addExpense(page, '2500', 'Shopping', monthRange(-1).to)
  await outsideAnswers(page, [{ intent: 'compare_months' }])
  const result = await ask(page, 'Compare this month with last month')
  expect(result.status).toBe(200)
  expect(result.reply).toBe(
    'This month you spent ₹1,000.00 and last month you spent ₹2,500.00. That is ₹1,500.00 less this month.',
  )
})

test('ST-011 c4: chat totals equal Insights for the same dates', async ({ page }) => {
  await signIn(page)
  await seedExampleData(page)
  await addExpense(page, '700', 'Food & Dining', monthRange(-1).to)
  await addExpense(page, '150.50', 'Shopping', monthRange(-1).to)

  const thisMonth = await insights(page, monthRange(0))
  const lastMonth = await insights(page, monthRange(-1))
  const food = (b: Breakdown) => b.categories.find((c) => c.category === 'Food & Dining')?.amountPaise ?? 0
  expect(thisMonth.totalPaise).toBe(100000)
  expect(food(thisMonth)).toBe(80000)
  expect(food(lastMonth)).toBe(70000)

  const cases = [
    { found: { intent: 'total_spent', month: 'this' }, expected: `You spent ${rupees(thisMonth.totalPaise)} this month.` },
    { found: { intent: 'total_spent', month: 'last' }, expected: `You spent ${rupees(lastMonth.totalPaise)} last month.` },
    {
      found: { intent: 'total_spent', category: 'Food & Dining', month: 'this' },
      expected: `You spent ${rupees(food(thisMonth))} on Food & Dining this month.`,
    },
    {
      found: { intent: 'total_spent', category: 'Food & Dining', month: 'last' },
      expected: `You spent ${rupees(food(lastMonth))} on Food & Dining last month.`,
    },
    {
      found: { intent: 'total_spent', category: 'Transport', month: 'last' },
      expected: `You spent ${rupees(0)} on Transport last month.`,
    },
    {
      found: { intent: 'top_category', month: 'last' },
      expected: `Your top category last month is Food & Dining with ${rupees(food(lastMonth))}.`,
    },
    {
      found: { intent: 'compare_months' },
      expected: `This month you spent ${rupees(thisMonth.totalPaise)} and last month you spent ${rupees(lastMonth.totalPaise)}. That is ${rupees(Math.abs(thisMonth.totalPaise - lastMonth.totalPaise))} ${thisMonth.totalPaise < lastMonth.totalPaise ? 'less' : 'more'} this month.`,
    },
  ]
  await outsideAnswers(page, cases.map((c) => c.found))
  for (const item of cases) {
    const result = await ask(page, 'question')
    expect(result.status).toBe(200)
    expect(result.reply).toBe(item.expected)
  }
})

test('ST-011 c4: a change in transactions shows in the next chat answer', async ({ page }) => {
  await signIn(page)
  await seedExampleData(page)
  await outsideAnswers(page, [
    { intent: 'total_spent', month: 'this' },
    { intent: 'total_spent', month: 'this' },
  ])
  expect((await ask(page, 'How much did I spend this month?')).reply).toBe('You spent ₹1,000.00 this month.')
  await addExpense(page, '250.25', 'Groceries', day(0))
  const total = (await insights(page, monthRange(0))).totalPaise
  expect(total).toBe(125025)
  expect((await ask(page, 'How much did I spend this month?')).reply).toBe(`You spent ${rupees(total)} this month.`)
})

test('ST-011 c5: investment or tax advice gets the fixed refusal', async ({ page }) => {
  await signIn(page)
  await outsideAnswers(page, [{ intent: 'advice' }])
  const result = await ask(page, 'Which mutual fund should I buy?')
  expect(result.status).toBe(200)
  expect(result.reply).toBe(ADVICE)
})

test('ST-011 c5: the advice refusal shows on the Chat page', async ({ page }) => {
  await signIn(page)
  await outsideAnswers(page, [{ intent: 'advice' }])
  await page.goto('/chat')
  await page.getByLabel(/message/i).first().fill('Which mutual fund should I buy?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText(ADVICE)).toBeVisible()
})

test('ST-011 c6: something other than own spending gets the fixed reply', async ({ page }) => {
  await signIn(page)
  await outsideAnswers(page, [{ intent: 'other' }, { intent: 'weather_forecast' }])
  expect((await ask(page, 'What is the capital of France?')).reply).toBe(OUT_OF_SCOPE)
  expect((await ask(page, 'Will it rain tomorrow?')).reply).toBe(OUT_OF_SCOPE)
})

test('ST-011 c7: a fixed list of suggested questions is offered', async ({ page }) => {
  await signIn(page)
  const first = await page.request.get('/api/chat/suggestions')
  expect(first.status()).toBe(200)
  const list = (await first.json()) as string[]
  expect(list.length).toBeGreaterThanOrEqual(4)
  expect(list).toContain('How much did I spend on food this month?')
  expect(list).toContain("What's my top category?")
  expect(list).toContain('Compare this month with last month')
  const second = await page.request.get('/api/chat/suggestions')
  expect(await second.json()).toEqual(list)

  await page.goto('/chat')
  for (const question of list) {
    await expect(page.getByRole('button', { name: question })).toBeVisible()
  }
})

test('ST-011 c8: clicking a suggested question sends it and shows the answer', async ({ page }) => {
  await signIn(page)
  await seedExampleData(page)
  await outsideAnswers(page, [{ intent: 'total_spent', category: 'Food & Dining', month: 'this' }])
  await page.goto('/chat')
  await page.getByRole('button', { name: 'How much did I spend on food this month?' }).click()
  await expect(page.getByText('You spent ₹800.00 on Food & Dining this month.')).toBeVisible()
})
