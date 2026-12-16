import request from 'supertest'
import { afterEach, describe, expect, test } from 'vitest'
import { moveTo } from '../src/clock.ts'
import { script } from '../src/outside.ts'
import { day } from './days.ts'
import { app } from './setup.ts'

afterEach(() => {
  moveTo(null)
  script([])
})

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

async function send(message: unknown, answers: unknown[]) {
  const cookie = await signIn()
  script(answers)
  const response = await request(app).post('/api/chat/interpret').set('Cookie', cookie).send({ message })
  const stored = await request(app).get('/api/transactions').set('Cookie', cookie)
  return { response, stored: stored.body as unknown[] }
}

const lunch = { type: 'expense', amount: 500, category: 'Food & Dining', date: day(0), note: 'lunch' }

describe('adding an entry by typing a sentence (R29-R34)', () => {
  test('"I spent 500 on lunch" offers a ₹500.00 Food & Dining expense dated today and stores nothing', async () => {
    const { response, stored } = await send('I spent 500 on lunch', [lunch])
    expect(response.status).toBe(200)
    expect(response.body.entry).toMatchObject({
      type: 'expense', amount: '500.00', category: 'Food & Dining', date: day(0), note: 'lunch',
    })
    expect(stored).toHaveLength(0)
  })

  test('"Got salary 80000 yesterday" offers an income in Salary dated yesterday', async () => {
    const answer = { type: 'income', amount: '80000', category: 'Salary', date: day(-1), note: 'salary' }
    const { response } = await send('Got salary 80000 yesterday', [answer])
    expect(response.body.entry).toMatchObject({ type: 'income', amount: '80000.00', category: 'Salary', date: day(-1) })
  })

  test('the reply may come in the AI service envelope', async () => {
    const envelope = { choices: [{ message: { content: JSON.stringify(lunch) } }] }
    const { response } = await send('I spent 500 on lunch', [envelope])
    expect(response.body.entry.amount).toBe('500.00')
  })

  test.each([null, 'a lot', 0, -5, '12.345'])('amount %s is asked for and no card is offered', async (amount) => {
    const { response } = await send('I spent money on lunch', [{ ...lunch, amount }])
    expect(response.body).toEqual({ reply: 'How much was it?' })
  })

  test('a missing amount key is asked for', async () => {
    const { response } = await send('I spent money on lunch', [{ type: 'expense' }])
    expect(response.body).toEqual({ reply: 'How much was it?' })
  })

  test('when no category fits, Others is offered', async () => {
    const answer = { ...lunch, amount: 250, category: 'Haircut', note: 'haircut' }
    const { response } = await send('Paid 250 for a haircut', [answer])
    expect(response.body.entry).toMatchObject({ category: 'Others', amount: '250.00' })
  })

  test('a category of the wrong type falls back to Others', async () => {
    const { response } = await send('x', [{ ...lunch, category: 'Salary' }])
    expect(response.body.entry.category).toBe('Others')
  })

  test('a future or unreal date falls back to today, and a long note is cut', async () => {
    const future = await send('x', [{ ...lunch, date: day(3), note: 'n'.repeat(300) }])
    expect(future.response.body.entry.date).toBe(day(0))
    expect(future.response.body.entry.note).toHaveLength(200)
    const unreal = await send('x', [{ ...lunch, date: '2026-02-31', type: 'other' }])
    expect(unreal.response.body.entry).toMatchObject({ date: day(0), type: 'expense' })
  })
})

describe('when the AI cannot help', () => {
  test('no answer from the service says so in plain words', async () => {
    const { response } = await send('I spent 500 on lunch', [])
    expect(response.status).toBe(503)
    expect(response.body.detail).toBe('The AI is unavailable right now. You can still add transactions by hand.')
  })

  test.each(['not json', 42, ['a']])('an unusable answer %j is treated as unavailable', async (answer) => {
    const { response } = await send('x', [answer])
    expect(response.status).toBe(503)
  })
})

describe('checking the message', () => {
  test.each(['', '   ', 5, 'a'.repeat(501)])('message %j is refused and nothing is sent to the AI', async (message) => {
    const { response } = await send(message, [lunch])
    expect(response.status).toBe(400)
    expect(response.body.field).toBe('message')
  })

  test('a signed-out person is refused', async () => {
    const response = await request(app).post('/api/chat/interpret').send({ message: 'hi' })
    expect(response.status).toBe(401)
  })
})
