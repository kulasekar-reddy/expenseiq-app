import request from 'supertest'
import { afterEach, describe, expect, test } from 'vitest'
import { moveTo } from '../src/clock.ts'
import { script } from '../src/outside.ts'
import { app } from './setup.ts'

afterEach(() => {
  moveTo(null)
  script([])
})

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

async function loadSamples(cookie: string) {
  return request(app).post('/api/demo/sample').set('Cookie', cookie)
}

async function clear(cookie: string, body: unknown) {
  return request(app).post('/api/demo/clear').set('Cookie', cookie).send(body as object)
}

async function transactionsOf(cookie: string) {
  return (await request(app).get('/api/transactions').set('Cookie', cookie)).body as Array<{ amountPaise: number; type: string; date: string }>
}

async function monthlySpendingOf(cookie: string) {
  return (await request(app).get('/api/insights/monthly').set('Cookie', cookie)).body as Array<{ amountPaise: number }>
}

async function addPetsAndChat(cookie: string): Promise<void> {
  await request(app).post('/api/categories').set('Cookie', cookie).send({ name: 'Pets', type: 'expense', icon: 'tag', color: '#1F7A6B' })
  script([{ intent: 'total_spent', category: 'Food & Dining', month: 'this' }])
  await request(app).post('/api/chat/interpret').set('Cookie', cookie).send({ message: 'How much on pets?' })
}

describe('load sample data (R51)', () => {
  test('requires a session', async () => {
    expect((await request(app).post('/api/demo/sample')).status).toBe(401)
    expect((await request(app).post('/api/demo/clear').send({ confirm: true })).status).toBe(401)
  })

  test('adds sample transactions that show on transactions and insights, never in the future', async () => {
    moveTo('2026-12-15')
    const cookie = await signIn()
    expect((await transactionsOf(cookie)).length).toBe(0)
    expect((await loadSamples(cookie)).status).toBe(200)
    const rows = await transactionsOf(cookie)
    expect(rows.length).toBeGreaterThan(5)
    expect(rows.every((row) => row.date <= '2026-12-15')).toBe(true)
    expect(rows.some((row) => row.date.startsWith('2026-12'))).toBe(true)
    const months = await monthlySpendingOf(cookie)
    expect(months.filter((item) => item.amountPaise > 0).length).toBeGreaterThan(1)
  })

  test('loading twice leaves the same transactions and totals', async () => {
    moveTo('2026-12-15')
    const cookie = await signIn()
    await loadSamples(cookie)
    const first = await transactionsOf(cookie)
    const firstMonths = await monthlySpendingOf(cookie)
    await loadSamples(cookie)
    expect(await transactionsOf(cookie)).toHaveLength(first.length)
    expect(await monthlySpendingOf(cookie)).toEqual(firstMonths)
  })

  test('loading twice keeps the very same rows, so Home answers the same', async () => {
    moveTo('2026-12-15')
    const cookie = await signIn()
    await loadSamples(cookie)
    const first = await request(app).get('/api/insights/home').set('Cookie', cookie)
    await loadSamples(cookie)
    const second = await request(app).get('/api/insights/home').set('Cookie', cookie)
    expect(second.body).toEqual(first.body)
  })

  test('a transaction the person added stays when samples are loaded again', async () => {
    moveTo('2026-12-15')
    const cookie = await signIn()
    await request(app).post('/api/transactions').set('Cookie', cookie)
      .send({ type: 'expense', amount: '10', category: 'Shopping', date: '2026-12-01', note: 'mine' })
    await loadSamples(cookie)
    const before = (await transactionsOf(cookie)).length
    await loadSamples(cookie)
    expect(await transactionsOf(cookie)).toHaveLength(before)
    expect((await transactionsOf(cookie)).some((row) => row.amountPaise === 1000)).toBe(true)
  })
})

describe('clear all data (R52)', () => {
  test('without confirmation it answers 400 and removes nothing', async () => {
    moveTo('2026-12-15')
    const cookie = await signIn()
    await loadSamples(cookie)
    const before = (await transactionsOf(cookie)).length
    for (const body of [{}, { confirm: false }, { confirm: 'yes' }]) {
      expect((await clear(cookie, body)).status).toBe(400)
    }
    expect(await transactionsOf(cookie)).toHaveLength(before)
  })

  test('with confirmation it removes transactions, own categories and chats but keeps ready-made categories', async () => {
    moveTo('2026-12-15')
    const cookie = await signIn()
    await loadSamples(cookie)
    await addPetsAndChat(cookie)
    expect((await request(app).get('/api/chat/chats').set('Cookie', cookie)).body.length).toBe(1)
    expect((await clear(cookie, { confirm: true })).status).toBe(200)
    expect(await transactionsOf(cookie)).toEqual([])
    expect((await request(app).get('/api/chat/chats').set('Cookie', cookie)).body).toEqual([])
    const names = (await request(app).get('/api/categories').set('Cookie', cookie)).body.map((item: { name: string }) => item.name)
    expect(names).not.toContain('Pets')
    expect(names).toEqual(expect.arrayContaining(['Food & Dining', 'Salary', 'Others']))
    expect(names).toHaveLength(12)
  })
})
