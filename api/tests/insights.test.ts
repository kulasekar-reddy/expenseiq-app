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

async function home(cookie: string) {
  const response = await request(app).get('/api/insights/home').set('Cookie', cookie)
  expect(response.status).toBe(200)
  return response.body as {
    incomePaise: number
    expensePaise: number
    balancePaise: number
    hasTransactions: boolean
    categories: Array<{ category: string; amountPaise: number }>
    recent: Array<{ id: string; category: string; date: string }>
  }
}

const food = { type: 'expense', amount: '500', category: 'Food & Dining', date: '2026-12-10', note: '' }

async function seedExample(): Promise<string> {
  const cookie = await signIn()
  await add(cookie, { type: 'income', amount: '80000', category: 'Salary', date: '2026-12-01', note: '' })
  await add(cookie, food)
  await add(cookie, { ...food, amount: '1200', category: 'Transport' })
  await add(cookie, { ...food, amount: '900', date: '2026-11-30' })
  return cookie
}

describe('Home figures (R6-R10)', () => {
  test('requires a session', async () => {
    expect((await request(app).get('/api/insights/home')).status).toBe(401)
  })

  test('shows income, expenses and balance for this month only', async () => {
    const summary = await home(await seedExample())
    expect(summary.incomePaise).toBe(8_000_000)
    expect(summary.expensePaise).toBe(170_000)
    expect(summary.balancePaise).toBe(7_830_000)
  })

  test('lists this month spending by category, largest first', async () => {
    const summary = await home(await seedExample())
    expect(summary.categories.map((item) => [item.category, item.amountPaise])).toEqual([
      ['Transport', 120_000],
      ['Food & Dining', 50_000],
    ])
  })

  test('is empty when this month has no transactions', async () => {
    const cookie = await signIn()
    await add(cookie, { ...food, date: '2026-11-30' })
    const summary = await home(cookie)
    expect(summary.hasTransactions).toBe(false)
    expect(summary.recent).toEqual([])
  })

  test('lists only the five most recent of seven transactions, newest first', async () => {
    const cookie = await signIn()
    for (let dayOfMonth = 1; dayOfMonth <= 7; dayOfMonth += 1) {
      await add(cookie, { ...food, date: `2026-12-0${dayOfMonth}` })
    }
    const summary = await home(cookie)
    expect(summary.recent.map((item) => item.date)).toEqual([
      '2026-12-07', '2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03',
    ])
  })

  test('adding a transaction updates totals and chart at once', async () => {
    const cookie = await seedExample()
    await home(cookie)
    await add(cookie, { ...food, amount: '300', date: '2026-12-16' })
    const summary = await home(cookie)
    expect(summary.expensePaise).toBe(200_000)
    expect(summary.categories).toContainEqual({ categoryId: expect.any(String), category: 'Food & Dining', categoryColor: expect.any(String), amountPaise: 80_000 })
  })

  test('editing and deleting a transaction update Home at once', async () => {
    const cookie = await signIn()
    const created = await add(cookie, food)
    await home(cookie)
    await request(app).patch(`/api/transactions/${created.body.id}`).set('Cookie', cookie).send({ amount: '700' })
    expect((await home(cookie)).expensePaise).toBe(70_000)
    await request(app).delete(`/api/transactions/${created.body.id}`).set('Cookie', cookie)
    expect((await home(cookie)).hasTransactions).toBe(false)
  })

  test('adding and renaming a category show up at once', async () => {
    const cookie = await signIn()
    const pets = await request(app).post('/api/categories').set('Cookie', cookie)
      .send({ name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF' })
    await add(cookie, { ...food, category: 'Pets' })
    expect((await home(cookie)).categories[0]?.category).toBe('Pets')
    await request(app).patch(`/api/categories/${pets.body.id}`).set('Cookie', cookie).send({ name: 'Animals' })
    expect((await home(cookie)).categories[0]?.category).toBe('Animals')
  })

  test('deleting a category moves its spending to Others', async () => {
    const cookie = await signIn()
    const pets = await request(app).post('/api/categories').set('Cookie', cookie)
      .send({ name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF' })
    await add(cookie, { ...food, amount: '6000', category: 'Pets' })
    expect((await home(cookie)).categories.map((item) => item.category)).toEqual(['Pets'])
    await request(app).delete(`/api/categories/${pets.body.id}`).set('Cookie', cookie)
    const summary = await home(cookie)
    expect(summary.categories.map((item) => [item.category, item.amountPaise])).toEqual([['Others', 600_000]])
  })
})
