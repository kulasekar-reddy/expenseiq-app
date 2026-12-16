import request from 'supertest'
import { afterEach, describe, expect, test } from 'vitest'
import { moveTo } from '../src/clock.ts'
import { day } from './days.ts'
import { app } from './setup.ts'

afterEach(() => moveTo(null))

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

function add(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/transactions').set('Cookie', cookie).send(body)
}

const lunch = { type: 'expense', amount: '500', category: 'Food & Dining', date: day(0), note: '' }

describe('adding', () => {
  test('a valid expense is saved and listed (R11)', async () => {
    const cookie = await signIn()
    const response = await add(cookie, { ...lunch, note: 'Lunch' })
    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({ amount: '500.00', amountPaise: 50000, category: 'Food & Dining', note: 'Lunch' })
    const list = await request(app).get('/api/transactions').set('Cookie', cookie)
    expect(list.body).toHaveLength(1)
  })

  test('income with Others, a number amount and paise is saved', async () => {
    const response = await add(await signIn(), { ...lunch, type: 'income', amount: 10.5, category: 'Others' })
    expect(response.body).toMatchObject({ amount: '10.50', amountPaise: 1050, type: 'income' })
  })

  test('the list is newest day first', async () => {
    const cookie = await signIn()
    await add(cookie, { ...lunch, type: 'income', amount: '125000', category: 'Salary', date: day(-1) })
    await add(cookie, lunch)
    const list = (await request(app).get('/api/transactions').set('Cookie', cookie)).body as Array<{ date: string }>
    expect(list.map((item) => item.date)).toEqual([day(0), day(-1)])
  })

  test.each([['0'], ['-5'], ['0.00']])('amount %s is refused (R12)', async (amount) => {
    const response = await add(await signIn(), { ...lunch, amount })
    expect(response.status).toBe(400)
    expect(response.body).toEqual({ detail: 'Amount must be more than zero.', field: 'amount' })
  })

  test('more than two decimals is refused', async () => {
    const response = await add(await signIn(), { ...lunch, amount: '10.505' })
    expect(response.body).toEqual({ detail: 'Amount can have at most two decimal places.', field: 'amount' })
  })

  test('a non-number amount is refused', async () => {
    const response = await add(await signIn(), { ...lunch, amount: 'abc' })
    expect(response.status).toBe(400)
    expect(response.body.field).toBe('amount')
  })

  test('a future date is refused (R13)', async () => {
    moveTo('2026-12-16')
    const response = await add(await signIn(), { ...lunch, date: '2026-12-17' })
    expect(response.body).toEqual({ detail: "Date can't be in the future.", field: 'date' })
  })

  test.each([['2026-02-30'], ['soon']])('the date %s is refused', async (date) => {
    const response = await add(await signIn(), { ...lunch, date })
    expect(response.status).toBe(400)
    expect(response.body.field).toBe('date')
  })

  test('income with an expense category is refused and nothing is saved (R14)', async () => {
    const cookie = await signIn()
    const response = await add(cookie, { ...lunch, type: 'income' })
    expect(response.status).toBe(400)
    expect(response.body).toEqual({ detail: 'Pick a category that fits this type.', field: 'category' })
    expect((await request(app).get('/api/transactions').set('Cookie', cookie)).body).toEqual([])
  })

  test.each([[{ type: 'transfer' }], [{ category: '' }], [{ note: 'x'.repeat(201) }]])(
    'bad input %j is refused', async (bad) => {
      const response = await add(await signIn(), { ...lunch, ...bad })
      expect(response.status).toBe(400)
      expect(response.body.field).toBeTruthy()
    })

  test('the routes need a session', async () => {
    expect((await request(app).get('/api/transactions')).status).toBe(401)
    expect((await request(app).post('/api/transactions').send(lunch)).status).toBe(401)
  })
})
