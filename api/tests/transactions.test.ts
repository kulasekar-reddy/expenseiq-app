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

describe('searching and filtering (R17, R18)', () => {
  async function seed(): Promise<string> {
    const cookie = await signIn()
    await add(cookie, { ...lunch, note: 'lunch' })
    await add(cookie, { ...lunch, amount: '300', category: 'Transport', note: 'auto to office' })
    await add(cookie, { ...lunch, type: 'income', amount: '80000', category: 'Salary', note: '' })
    return cookie
  }

  function list(cookie: string, query: string) {
    return request(app).get(`/api/transactions${query}`).set('Cookie', cookie)
  }

  function amounts(response: { body: Array<{ amount: string }> }): string[] {
    return response.body.map((item) => item.amount).sort()
  }

  test('search matches category name ignoring case', async () => {
    const response = await list(await seed(), '?search=food')
    expect(amounts(response)).toEqual(['500.00'])
    expect(response.body[0].category).toBe('Food & Dining')
  })

  test('search matches the note ignoring case', async () => {
    expect(amounts(await list(await seed(), '?search=OFFICE'))).toEqual(['300.00'])
  })

  test('the type filter shows all, only expenses or only income', async () => {
    const cookie = await seed()
    expect(await list(cookie, '')).toHaveProperty('body.length', 3)
    expect(amounts(await list(cookie, '?type=expense'))).toEqual(['300.00', '500.00'])
    expect(amounts(await list(cookie, '?type=income'))).toEqual(['80000.00'])
  })

  test('search and type must both match', async () => {
    const cookie = await seed()
    expect((await list(cookie, '?search=office&type=income')).body).toEqual([])
    expect(amounts(await list(cookie, '?search=office&type=expense'))).toEqual(['300.00'])
  })

  test('a blank search shows everything and an empty result is an empty list', async () => {
    const cookie = await seed()
    expect((await list(cookie, '?search=%20')).body).toHaveLength(3)
    expect((await list(cookie, '?search=zzz')).body).toEqual([])
  })

  test('bad queries are refused', async () => {
    const cookie = await seed()
    const badType = await list(cookie, '?type=transfer')
    expect(badType.status).toBe(400)
    expect(badType.body.field).toBe('type')
    expect((await list(cookie, `?search=${'x'.repeat(101)}`)).status).toBe(400)
  })
})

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
