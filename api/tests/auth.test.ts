import request from 'supertest'
import { describe, expect, test } from 'vitest'
import { closeCache, connectCache } from '../src/cache.ts'
import { day } from './days.ts'
import { app } from './setup.ts'

/** Sign in as the demo user and return the session cookie to send back. */
async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  expect(response.status).toBe(200)
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

describe('login', () => {
  test('admin / admin signs in and sets an httpOnly cookie', async () => {
    const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ username: 'admin' })
    const cookie = String(response.headers['set-cookie']?.[0])
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/Max-Age=86400/)
  })

  test('the password is stored only as a salted hash', async () => {
    await signIn()
    const { User } = await import('../src/auth/model.ts')
    const user = await User.findOne({ username: 'admin' }).lean()
    expect(user?.passwordHash).not.toContain('admin')
    expect(user?.salt).toBeTruthy()
  })

  test.each([
    ['admin', 'wrong123'],
    ['someone', 'admin'],
  ])('%s / %s is refused', async (username, password) => {
    const response = await request(app).post('/api/auth/login').send({ username, password })
    expect(response.status).toBe(401)
    expect(response.body).toEqual({ detail: 'Wrong username or password.' })
    expect(response.headers['set-cookie']).toBeUndefined()
  })

  test.each([
    [{ username: '', password: 'admin' }, 'Enter your username.'],
    [{ username: 'admin', password: '' }, 'Enter your password.'],
    [{}, 'Enter your username.'],
  ])('empty details %j are refused', async (body, message) => {
    const response = await request(app).post('/api/auth/login').send(body)
    expect(response.status).toBe(400)
    expect(response.body).toEqual({ detail: message })
  })

  test('says so when Redis is not running', async () => {
    await closeCache()
    try {
      const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
      expect(response.status).toBe(503)
      expect(response.body).toEqual({ detail: "Sign-in needs Redis, which isn't running." })
    } finally {
      await connectCache()
    }
  })
})

describe('session', () => {
  test('a signed-in user stays signed in', async () => {
    const cookie = await signIn()
    const response = await request(app).get('/api/auth/me').set('Cookie', cookie)
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ username: 'admin' })
  })

  test('it ends after 24 hours', async () => {
    const cookie = await signIn()
    await request(app).post('/api/test/clock').send({ day: day(2) })
    const response = await request(app).get('/api/auth/me').set('Cookie', cookie)
    expect(response.status).toBe(401)
  })

  test('log out ends the session', async () => {
    const cookie = await signIn()
    const out = await request(app).post('/api/auth/logout').set('Cookie', cookie)
    expect(out.status).toBe(204)
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401)
  })

  test('a request for data without a session gets 401 and no data', async () => {
    const response = await request(app).get('/api/auth/me')
    expect(response.status).toBe(401)
    expect(response.body).toEqual({ detail: 'Sign in to continue.' })
  })

  test('logging out without a session gets 401', async () => {
    expect((await request(app).post('/api/auth/logout')).status).toBe(401)
  })

  test('a made-up cookie is refused', async () => {
    const response = await request(app).get('/api/auth/me').set('Cookie', 'expenseiq_session=abc')
    expect(response.status).toBe(401)
  })

  test('the health check stays open', async () => {
    expect((await request(app).get('/api/health')).status).toBe(200)
  })
})
