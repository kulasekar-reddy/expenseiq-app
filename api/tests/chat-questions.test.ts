import request from 'supertest'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { moveTo } from '../src/clock.ts'
import { script } from '../src/outside.ts'
import { app } from './setup.ts'

beforeEach(() => moveTo('2026-12-16'))
afterEach(() => {
  moveTo(null)
  script([])
})

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

async function add(cookie: string, type: string, amount: string, category: string, date: string) {
  await request(app).post('/api/transactions').set('Cookie', cookie).send({ type, amount, category, date, note: '' })
}

async function seed(): Promise<string> {
  const cookie = await signIn()
  await add(cookie, 'expense', '500', 'Food & Dining', '2026-12-05')
  await add(cookie, 'expense', '300', 'Food & Dining', '2026-12-10')
  await add(cookie, 'expense', '200', 'Transport', '2026-12-11')
  await add(cookie, 'income', '5000', 'Salary', '2026-12-01')
  await add(cookie, 'expense', '2500', 'Shopping', '2026-11-20')
  return cookie
}

async function ask(cookie: string, message: string, intent: Record<string, unknown>): Promise<string> {
  script([intent])
  const response = await request(app).post('/api/chat/interpret').set('Cookie', cookie).send({ message })
  expect(response.status).toBe(200)
  return response.body.reply as string
}

async function insightsTotal(cookie: string, from: string, to: string) {
  const response = await request(app).get('/api/insights/categories').query({ from, to }).set('Cookie', cookie)
  return response.body as { totalPaise: number; categories: Array<{ category: string; amountPaise: number }> }
}

describe('asking about my spending (R35, R36)', () => {
  test('food this month is ₹800.00 and matches Insights', async () => {
    const cookie = await seed()
    const reply = await ask(cookie, 'How much did I spend on food this month?', { intent: 'total_spent', category: 'Food & Dining', month: 'this' })
    expect(reply).toBe('You spent ₹800.00 on Food & Dining this month.')
    const insights = await insightsTotal(cookie, '2026-12-01', '2026-12-31')
    expect(insights.categories.find((item) => item.category === 'Food & Dining')?.amountPaise).toBe(80_000)
  })

  test('the top category is Food & Dining with ₹800.00', async () => {
    const reply = await ask(await seed(), "What's my top category?", { intent: 'top_category' })
    expect(reply).toBe('Your top category this month is Food & Dining with ₹800.00.')
  })

  test('compare gives both months and the difference', async () => {
    const cookie = await signIn()
    await add(cookie, 'expense', '2500', 'Shopping', '2026-11-20')
    await add(cookie, 'expense', '1000', 'Food & Dining', '2026-12-05')
    const reply = await ask(cookie, 'Compare this month with last month', { intent: 'compare_months' })
    expect(reply).toBe('This month you spent ₹1,000.00 and last month you spent ₹2,500.00. That is ₹1,500.00 less this month.')
  })

  test('compare says more, or no difference', async () => {
    const cookie = await signIn()
    await add(cookie, 'expense', '100', 'Food & Dining', '2026-12-05')
    expect(await ask(cookie, 'compare', { intent: 'compare_months' })).toContain('₹100.00 more this month.')
    await add(cookie, 'expense', '100', 'Food & Dining', '2026-11-05')
    expect(await ask(cookie, 'compare', { intent: 'compare_months' })).toContain('There is no difference.')
  })

  test('twenty answers match Insights for the same dates', async () => {
    const cookie = await seed()
    const december = await insightsTotal(cookie, '2026-12-01', '2026-12-31')
    const november = await insightsTotal(cookie, '2026-11-01', '2026-11-30')
    for (let round = 0; round < 10; round++) {
      expect(await ask(cookie, 'spent', { intent: 'total_spent', month: 'this' })).toBe('You spent ₹1,000.00 this month.')
      expect(await ask(cookie, 'spent last', { intent: 'total_spent', month: 'last' })).toBe('You spent ₹2,500.00 last month.')
    }
    expect(december.totalPaise).toBe(100_000)
    expect(november.totalPaise).toBe(250_000)
  })

  test('spending on a category with nothing, and an unknown category, are handled', async () => {
    const cookie = await seed()
    expect(await ask(cookie, 'x', { intent: 'total_spent', category: 'Health', month: 'this' })).toBe('You spent ₹0.00 on Health this month.')
    expect(await ask(cookie, 'x', { intent: 'total_spent', category: 'Nonsense' })).toBe('You spent ₹1,000.00 this month.')
  })

  test('income, balance and an empty month', async () => {
    const cookie = await seed()
    expect(await ask(cookie, 'x', { intent: 'total_income' })).toBe('Your income this month is ₹5,000.00.')
    expect(await ask(cookie, 'x', { intent: 'balance' })).toBe('Your balance this month is ₹4,000.00.')
    expect(await ask(cookie, 'x', { intent: 'balance', month: 'last' })).toBe('Your balance last month is −₹2,500.00.')
    expect(await ask(cookie, 'x', { intent: 'top_category', month: 'last' })).toContain('Shopping with ₹2,500.00')
    moveTo('2027-03-10')
    expect(await ask(await signIn(), 'x', { intent: 'top_category' })).toBe('You have no spending this month.')
  })

  test('last month works across a year change', async () => {
    const cookie = await signIn()
    await add(cookie, 'expense', '70', 'Food & Dining', '2025-12-31')
    moveTo('2026-01-15')
    expect(await ask(await signIn(), 'x', { intent: 'total_spent', month: 'last' })).toBe('You spent ₹70.00 last month.')
  })
})

describe('what chat will not answer (R37)', () => {
  test('investment or tax advice is declined', async () => {
    const reply = await ask(await signIn(), 'Which mutual fund should I buy?', { intent: 'advice' })
    expect(reply).toBe("I don't give investment or tax advice.")
  })

  test.each([{ intent: 'other' }, { intent: 'weather' }, { intent: 7 }])('something else (%j) gets the fixed reply', async (intent) => {
    expect(await ask(await signIn(), 'What is the weather?', intent)).toBe('I can only help with your own income and spending.')
  })
})

describe('suggested questions (R38)', () => {
  test('a fixed list is returned, and a signed-out person is refused', async () => {
    const response = await request(app).get('/api/chat/suggestions').set('Cookie', await signIn())
    expect(response.status).toBe(200)
    expect(response.body).toContain('How much did I spend on food this month?')
    expect(response.body).toContain("What's my top category?")
    expect(response.body).toContain('Compare this month with last month')
    expect((await request(app).get('/api/chat/suggestions')).status).toBe(401)
  })
})
