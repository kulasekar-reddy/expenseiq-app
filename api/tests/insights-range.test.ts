import request from 'supertest'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { moveTo } from '../src/clock.ts'
import { app } from './setup.ts'

beforeEach(() => moveTo('2026-12-16'))
afterEach(() => moveTo(null))

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

function add(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/transactions').set('Cookie', cookie).send(body)
}

interface Breakdown {
  from: string
  to: string
  totalPaise: number
  categories: Array<{
    categoryId: string
    category: string
    amountPaise: number
    sharePercent: number
    count: number
    averagePaise: number
  }>
}

async function breakdown(cookie: string, query = ''): Promise<Breakdown> {
  const response = await request(app).get(`/api/insights/categories${query}`).set('Cookie', cookie)
  expect(response.status).toBe(200)
  return response.body as Breakdown
}

const food = { type: 'expense', amount: '500', category: 'Food & Dining', date: '2026-12-10', note: 'lunch' }

async function seedExample(): Promise<string> {
  const cookie = await signIn()
  await add(cookie, food)
  await add(cookie, { ...food, amount: '300', note: 'dinner' })
  await add(cookie, { ...food, amount: '200', category: 'Transport', note: '' })
  await add(cookie, { type: 'income', amount: '80000', category: 'Salary', date: '2026-12-01', note: '' })
  return cookie
}

describe('Spending by category for a date range (R22, R23, R26, R27)', () => {
  test('requires a session', async () => {
    expect((await request(app).get('/api/insights/categories')).status).toBe(401)
  })

  test('defaults to the current month and shows total, share, count and average', async () => {
    const result = await breakdown(await seedExample())
    expect(result.from).toBe('2026-12-01')
    expect(result.to).toBe('2026-12-31')
    expect(result.totalPaise).toBe(100_000)
    expect(result.categories.map((item) => [item.category, item.amountPaise, item.sharePercent, item.count, item.averagePaise]))
      .toEqual([
        ['Food & Dining', 80_000, 80, 2, 40_000],
        ['Transport', 20_000, 20, 1, 20_000],
      ])
  })

  test('uses the range that was asked for and counts expenses only', async () => {
    const cookie = await seedExample()
    await add(cookie, { ...food, amount: '900', date: '2026-11-30' })
    const november = await breakdown(cookie, '?from=2026-11-01&to=2026-11-30')
    expect(november.categories.map((item) => [item.category, item.amountPaise])).toEqual([['Food & Dining', 90_000]])
  })

  test('has no categories when the range has no spending', async () => {
    const result = await breakdown(await seedExample(), '?from=2026-11-01&to=2026-11-30')
    expect(result.categories).toEqual([])
    expect(result.totalPaise).toBe(0)
  })

  test('rounds the share to a whole percent and the average to the nearest paisa', async () => {
    const cookie = await signIn()
    await add(cookie, { ...food, amount: '0.01' })
    await add(cookie, { ...food, amount: '0.01', note: '' })
    await add(cookie, { ...food, amount: '0.01', category: 'Transport' })
    const result = await breakdown(cookie)
    expect(result.categories.map((item) => [item.sharePercent, item.averagePaise])).toEqual([[67, 1], [33, 1]])
  })

  test('shows new, edited and deleted transactions straight away', async () => {
    const cookie = await seedExample()
    expect((await breakdown(cookie)).totalPaise).toBe(100_000)
    const created = await add(cookie, { ...food, amount: '100' })
    expect((await breakdown(cookie)).totalPaise).toBe(110_000)
    await request(app).patch(`/api/transactions/${created.body.id}`).set('Cookie', cookie).send({ amount: '150' })
    expect((await breakdown(cookie)).totalPaise).toBe(115_000)
    await request(app).delete(`/api/transactions/${created.body.id}`).set('Cookie', cookie)
    expect((await breakdown(cookie)).totalPaise).toBe(100_000)
  })

  test('refuses a start date after the end date with 400', async () => {
    const response = await request(app)
      .get('/api/insights/categories?from=2026-12-20&to=2026-12-10').set('Cookie', await signIn())
    expect(response.status).toBe(400)
    expect(response.body.detail).toBe('Pick a start date that is before the end date.')
  })

  test('refuses dates that are not real days with 400', async () => {
    const cookie = await signIn()
    for (const query of ['?from=nonsense', '?to=2026-02-31', '?from=2026-12-01&to=']) {
      expect((await request(app).get(`/api/insights/categories${query}`).set('Cookie', cookie)).status).toBe(400)
    }
  })
})

describe('Transactions behind a category (R23)', () => {
  test('lists only expenses of that category inside the range', async () => {
    const cookie = await seedExample()
    await add(cookie, { ...food, amount: '900', date: '2026-11-30' })
    const { categories } = await breakdown(cookie)
    const foodId = categories.find((item) => item.category === 'Food & Dining')?.categoryId ?? ''
    const response = await request(app)
      .get(`/api/transactions?type=expense&categoryId=${foodId}&from=2026-12-01&to=2026-12-31`)
      .set('Cookie', cookie)
    expect(response.status).toBe(200)
    expect((response.body as Array<{ amountPaise: number }>).map((row) => row.amountPaise).sort()).toEqual([30_000, 50_000])
  })

  test('refuses a badly formed date in the list query', async () => {
    const response = await request(app).get('/api/transactions?from=soon').set('Cookie', await signIn())
    expect(response.status).toBe(400)
  })
})
