import { randomBytes, scryptSync } from 'node:crypto'
import request from 'supertest'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { User } from '../src/auth/model.ts'
import { Chat } from '../src/chat/model.ts'
import { createApp } from '../src/app.ts'
import { moveTo } from '../src/clock.ts'
import { app } from './setup.ts'

afterEach(() => {
  moveTo(null)
  vi.restoreAllMocks()
})

const lunch = { type: 'expense', amount: '500', category: 'Food & Dining', date: '2026-12-16', note: 'secret lunch note' }

const pets = { name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF' }

async function signInAs(username: string, password: string): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username, password })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

async function createSecondUser(): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const passwordHash = scryptSync('other-pass', salt, 64).toString('hex')
  await User.create({ username: 'second', passwordHash, salt })
  return signInAs('second', 'other-pass')
}

async function seedFirstUser(): Promise<{ cookie: string; transactionId: string }> {
  moveTo('2026-12-16')
  const cookie = await signInAs('admin', 'admin')
  const created = await request(app).post('/api/transactions').set('Cookie', cookie).send(lunch)
  return { cookie, transactionId: String(created.body.id) }
}

describe('each person sees only their own data (R57)', () => {
  test("another user's transaction is missing from the list and PATCH answers 404", async () => {
    const { transactionId } = await seedFirstUser()
    const second = await createSecondUser()
    const list = await request(app).get('/api/transactions').set('Cookie', second)
    expect(list.body).toEqual([])
    const patch = await request(app).patch(`/api/transactions/${transactionId}`).set('Cookie', second).send({ amount: '1' })
    expect(patch.status).toBe(404)
    const del = await request(app).delete(`/api/transactions/${transactionId}`).set('Cookie', second)
    expect(del.status).toBe(404)
  })

  test("another user's custom category and chat answer 404 and are not listed", async () => {
    const { cookie } = await seedFirstUser()
    const category = await request(app).post('/api/categories').set('Cookie', cookie).send(pets)
    expect(category.status).toBe(201)
    const second = await createSecondUser()
    const categories = await request(app).get('/api/categories').set('Cookie', second)
    expect(categories.body.map((item: { name: string }) => item.name)).not.toContain('Pets')
    const patch = await request(app).patch(`/api/categories/${category.body.id}`).set('Cookie', second).send({ name: 'Mine' })
    expect(patch.status).toBe(404)
    const chat = await Chat.create({ ownerId: 'someone-else', title: 'Old chat', messages: [], updatedAt: new Date() })
    const foreign = await request(app).get(`/api/chat/chats/${chat.id}`).set('Cookie', second)
    expect(foreign.status).toBe(404)
    expect((await request(app).delete(`/api/chat/chats/${chat.id}`).set('Cookie', second)).status).toBe(404)
    expect((await request(app).get('/api/chat/chats').set('Cookie', second)).body).toEqual([])
  })
})

describe('data is kept across a restart (R53)', () => {
  test('a new copy of the app still shows the expense and the custom category', async () => {
    const { cookie } = await seedFirstUser()
    await request(app).post('/api/categories').set('Cookie', cookie).send(pets)
    const owner = await User.findOne({ username: 'admin' }).lean()
    await Chat.create({ ownerId: String(owner?._id), title: 'Kept chat', messages: [], updatedAt: new Date() })
    const restarted = await createApp()
    const chats = await request(restarted).get('/api/chat/chats').set('Cookie', cookie)
    expect(chats.body).toHaveLength(1)
    const list = await request(restarted).get('/api/transactions').set('Cookie', cookie)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).toMatchObject({ amountPaise: 50000, category: 'Food & Dining' })
    const categories = await request(restarted).get('/api/categories').set('Cookie', cookie)
    expect(categories.body.map((item: { name: string }) => item.name)).toContain('Pets')
  })
})

describe('personal data stays out of logs (R56)', () => {
  test('the log has method, path and status but never notes or query text', async () => {
    const lines: string[] = []
    for (const method of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((...parts: unknown[]) => void lines.push(parts.join(' ')))
    }
    const { cookie } = await seedFirstUser()
    await request(app).get('/api/transactions?search=hidden-search-text').set('Cookie', cookie)
    await request(app).post('/api/auth/login').send({ username: 'admin', password: 'wrong-password-text' })
    const logged = lines.join('\n')
    expect(logged).toContain('GET /api/transactions 200')
    for (const secret of ['secret lunch note', 'hidden-search-text', 'wrong-password-text']) {
      expect(logged).not.toContain(secret)
    }
  })
})
