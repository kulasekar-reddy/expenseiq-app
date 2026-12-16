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

function add(cookie: string, date: string, amount: string, type = 'expense') {
  const category = type === 'income' ? 'Salary' : 'Food & Dining'
  return request(app).post('/api/transactions').set('Cookie', cookie).send({ type, amount, category, date, note: '' })
}

async function monthly(cookie: string): Promise<Array<{ month: string; amountPaise: number }>> {
  const response = await request(app).get('/api/insights/monthly').set('Cookie', cookie)
  expect(response.status).toBe(200)
  return response.body as Array<{ month: string; amountPaise: number }>
}

function daily(cookie: string, from: string, to: string) {
  return request(app).get(`/api/insights/daily?from=${from}&to=${to}`).set('Cookie', cookie)
}

describe('Monthly spending and daily trend (R24, R25, R27)', () => {
  test('requires a session', async () => {
    expect((await request(app).get('/api/insights/monthly')).status).toBe(401)
    expect((await request(app).get('/api/insights/daily')).status).toBe(401)
  })

  test('lists the last six months oldest first, with zero for quiet months', async () => {
    const cookie = await signIn()
    await add(cookie, '2026-07-10', '1000')
    await add(cookie, '2026-11-05', '2500')
    await add(cookie, '2026-12-01', '1700')
    await add(cookie, '2026-06-30', '999')
    const months = await monthly(cookie)
    expect(months.map((item) => item.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    expect(months.map((item) => item.amountPaise)).toEqual([100000, 0, 0, 0, 250000, 170000])
  })

  test('the six months cross a year end', async () => {
    moveTo('2026-02-10')
    const months = await monthly(await signIn())
    expect(months.map((item) => item.month)).toEqual(['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02'])
  })

  test('daily view shows each day in the range with zero for empty days', async () => {
    const cookie = await signIn()
    await add(cookie, '2026-12-14', '500')
    await add(cookie, '2026-12-16', '300')
    const response = await daily(cookie, '2026-12-14', '2026-12-16')
    expect(response.body).toEqual([
      { date: '2026-12-14', amountPaise: 50000 },
      { date: '2026-12-15', amountPaise: 0 },
      { date: '2026-12-16', amountPaise: 30000 },
    ])
  })

  test('income does not count in the daily view', async () => {
    const cookie = await signIn()
    await add(cookie, '2026-12-15', '80000', 'income')
    const response = await daily(cookie, '2026-12-15', '2026-12-15')
    expect(response.body).toEqual([{ date: '2026-12-15', amountPaise: 0 }])
  })

  test('a range of 366 days is allowed and 367 days is refused with a clear message', async () => {
    const cookie = await signIn()
    const allowed = await daily(cookie, '2026-01-01', '2026-12-31')
    expect(allowed.status).toBe(200)
    expect(allowed.body).toHaveLength(365)
    expect((await daily(cookie, '2024-01-01', '2024-12-31')).body).toHaveLength(366)
    const refused = await daily(cookie, '2024-01-01', '2025-01-01')
    expect(refused.status).toBe(400)
    expect(JSON.stringify(refused.body)).toContain('366 days')
  })

  test('a bad or reversed range is refused', async () => {
    const cookie = await signIn()
    expect((await daily(cookie, '2026-12-16', '2026-12-14')).status).toBe(400)
    expect((await daily(cookie, 'nonsense', '2026-12-14')).status).toBe(400)
  })

  test('figures are correct straight after adding, editing and deleting', async () => {
    const cookie = await signIn()
    const created = await add(cookie, '2026-12-16', '300')
    expect((await monthly(cookie))[5]?.amountPaise).toBe(30000)
    await request(app).patch(`/api/transactions/${created.body.id}`).set('Cookie', cookie)
      .send({ type: 'expense', amount: '400', category: 'Food & Dining', date: '2026-12-16', note: '' })
    expect((await daily(cookie, '2026-12-16', '2026-12-16')).body[0].amountPaise).toBe(40000)
    await request(app).delete(`/api/transactions/${created.body.id}`).set('Cookie', cookie)
    expect((await monthly(cookie))[5]?.amountPaise).toBe(0)
    expect((await daily(cookie, '2026-12-16', '2026-12-16')).body[0].amountPaise).toBe(0)
  })
})
