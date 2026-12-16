import request from 'supertest'
import { afterEach, describe, expect, test } from 'vitest'
import { moveTo } from '../src/clock.ts'
import { script } from '../src/outside.ts'
import { app } from './setup.ts'

afterEach(() => {
  moveTo(null)
  script([])
})

const QUESTION = 'How much did I spend on food this month?'
const UNAVAILABLE = 'The AI is unavailable right now. You can still add transactions by hand.'
const TOO_FAST = "You're sending messages too fast. Wait a minute and try again."

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

async function ask(cookie: string, message: string, chatId?: string) {
  script([{ intent: 'total_spent', category: 'Food & Dining', month: 'this' }])
  return request(app).post('/api/chat/interpret').set('Cookie', cookie).send({ message, chatId })
}

describe('past chats (R39)', () => {
  test('no past chats at first', async () => {
    const cookie = await signIn()
    const response = await request(app).get('/api/chat/chats').set('Cookie', cookie)
    expect(response.body).toEqual([])
  })

  test('a chat is listed and can be reopened with its question and answer, even in a later request', async () => {
    const cookie = await signIn()
    const sent = await ask(cookie, QUESTION)
    const chatId = String(sent.headers['x-chat-id'])
    const list = await request(app).get('/api/chat/chats').set('Cookie', cookie)
    expect(list.body).toEqual([{ id: chatId, title: QUESTION.slice(0, 40) }])
    const opened = await request(app).get(`/api/chat/chats/${chatId}`).set('Cookie', cookie)
    expect(opened.body.messages).toEqual([
      { role: 'person', text: QUESTION },
      { role: 'chat', text: sent.body.reply },
    ])
  })

  test('a follow-up message joins the same chat', async () => {
    const cookie = await signIn()
    const chatId = String((await ask(cookie, QUESTION)).headers['x-chat-id'])
    await ask(cookie, 'And again?', chatId)
    const opened = await request(app).get(`/api/chat/chats/${chatId}`).set('Cookie', cookie)
    expect(opened.body.messages).toHaveLength(4)
  })

  test('with two chats, deleting the first leaves only the second', async () => {
    const cookie = await signIn()
    const first = String((await ask(cookie, 'First question')).headers['x-chat-id'])
    const second = String((await ask(cookie, 'Second question')).headers['x-chat-id'])
    const removed = await request(app).delete(`/api/chat/chats/${first}`).set('Cookie', cookie)
    expect(removed.status).toBe(204)
    const list = await request(app).get('/api/chat/chats').set('Cookie', cookie)
    expect(list.body.map((chat: { id: string }) => chat.id)).toEqual([second])
    const gone = await request(app).get(`/api/chat/chats/${first}`).set('Cookie', cookie)
    expect(gone.status).toBe(404)
  })

  test('a bad or unknown chat id is a 404', async () => {
    const cookie = await signIn()
    expect((await request(app).get('/api/chat/chats/nope').set('Cookie', cookie)).status).toBe(404)
    expect((await request(app).delete('/api/chat/chats/nope').set('Cookie', cookie)).status).toBe(404)
    expect((await ask(cookie, QUESTION, '0123456789abcdef01234567')).status).toBe(404)
  })

  test('chats need a signed-in session', async () => {
    expect((await request(app).get('/api/chat/chats')).status).toBe(401)
  })

  test('a proposed entry is kept as readable text', async () => {
    const cookie = await signIn()
    script([{ type: 'expense', amount: 500, category: 'Food & Dining', note: 'lunch' }])
    const sent = await request(app).post('/api/chat/interpret').set('Cookie', cookie).send({ message: 'I spent 500 on lunch' })
    const opened = await request(app).get(`/api/chat/chats/${String(sent.headers['x-chat-id'])}`).set('Cookie', cookie)
    expect(opened.body.messages[1].text).toContain('₹500.00 in Food & Dining')
  })
})

describe('the AI is unavailable (R40)', () => {
  test('the message is shown and nothing is saved, while other pages work', async () => {
    const cookie = await signIn()
    const response = await request(app).post('/api/chat/interpret').set('Cookie', cookie).send({ message: 'I spent 500 on lunch' })
    expect(response.status).toBe(503)
    expect(response.body.detail).toBe(UNAVAILABLE)
    const chats = await request(app).get('/api/chat/chats').set('Cookie', cookie)
    const transactions = await request(app).get('/api/transactions').set('Cookie', cookie)
    expect(chats.body).toEqual([])
    expect(transactions.body).toEqual([])
    expect((await request(app).get('/api/categories').set('Cookie', cookie)).status).toBe(200)
  })
})

describe('the message limit (R41)', () => {
  async function sendTwenty(cookie: string) {
    for (let sent = 0; sent < 20; sent += 1) expect((await ask(cookie, QUESTION)).status).toBe(200)
  }

  test('the 21st message within a minute is refused', async () => {
    const cookie = await signIn()
    await sendTwenty(cookie)
    const response = await ask(cookie, QUESTION)
    expect(response.status).toBe(429)
    expect(response.body.detail).toBe(TOO_FAST)
  })

  test('messages are accepted again once a minute has passed', async () => {
    const cookie = await signIn()
    await sendTwenty(cookie)
    expect((await ask(cookie, QUESTION)).status).toBe(429)
    moveTo('2999-01-01')
    expect((await ask(await signIn(), QUESTION)).status).toBe(200)
  })
})
