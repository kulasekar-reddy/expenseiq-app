import request from 'supertest'
import { afterEach, describe, expect, test } from 'vitest'
import { moveTo } from '../src/clock.ts'
import { app } from './setup.ts'

afterEach(() => moveTo(null))

const lunch = { type: 'expense', amount: '500', category: 'Food & Dining', date: '2026-12-16', note: '' }
const missingId = '64b7f0f0f0f0f0f0f0f0f0f0'

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

async function seedOne(): Promise<{ cookie: string; id: string }> {
  moveTo('2026-12-16')
  const cookie = await signIn()
  const created = await request(app).post('/api/transactions').set('Cookie', cookie).send(lunch)
  return { cookie, id: String(created.body.id) }
}

function edit(cookie: string, id: string, body: Record<string, unknown>) {
  return request(app).patch(`/api/transactions/${id}`).set('Cookie', cookie).send(body)
}

function listOf(cookie: string) {
  return request(app).get('/api/transactions').set('Cookie', cookie)
}

describe('editing and deleting (R15, R16)', () => {
  test('changing amount and note keeps the other fields', async () => {
    const { cookie, id } = await seedOne()
    const response = await edit(cookie, id, { amount: '450', note: 'lunch with team' })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ amount: '450.00', note: 'lunch with team', category: 'Food & Dining', date: '2026-12-16' })
    const list = (await listOf(cookie)).body
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ amountPaise: 45000, note: 'lunch with team' })
  })

  test('a future date is refused and the old date is kept', async () => {
    const { cookie, id } = await seedOne()
    const response = await edit(cookie, id, { date: '2026-12-30' })
    expect(response.status).toBe(400)
    expect(response.body).toEqual({ detail: "Date can't be in the future.", field: 'date' })
    expect((await listOf(cookie)).body[0].date).toBe('2026-12-16')
  })

  test('a bad amount or a category that does not fit the new type is refused', async () => {
    const { cookie, id } = await seedOne()
    expect((await edit(cookie, id, { amount: '0' })).body.detail).toBe('Amount must be more than zero.')
    const misfit = await edit(cookie, id, { type: 'income' })
    expect(misfit.body).toEqual({ detail: 'Pick a category that fits this type.', field: 'category' })
    expect((await listOf(cookie)).body[0].amount).toBe('500.00')
  })

  test('editing or deleting a missing or malformed id answers 404', async () => {
    const cookie = await signIn()
    expect((await edit(cookie, missingId, { amount: '5' })).status).toBe(404)
    expect((await edit(cookie, 'nope', { amount: '5' })).status).toBe(404)
    expect((await request(app).delete(`/api/transactions/${missingId}`).set('Cookie', cookie)).status).toBe(404)
  })

  test('delete removes the transaction and a second delete answers 404', async () => {
    const { cookie, id } = await seedOne()
    const first = await request(app).delete(`/api/transactions/${id}`).set('Cookie', cookie)
    expect(first.status).toBe(204)
    expect((await listOf(cookie)).body).toEqual([])
    expect((await request(app).delete(`/api/transactions/${id}`).set('Cookie', cookie)).status).toBe(404)
  })

  test('the routes need a session', async () => {
    expect((await request(app).patch(`/api/transactions/${missingId}`).send({})).status).toBe(401)
    expect((await request(app).delete(`/api/transactions/${missingId}`)).status).toBe(401)
  })
})
