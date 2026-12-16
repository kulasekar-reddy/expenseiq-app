import request from 'supertest'
import { expect, test } from 'vitest'
import { app } from './setup.ts'

test('the API answers', async () => {
  const response = await request(app).get('/api/health')
  expect(response.body).toEqual({ status: 'ok' })
})

test('what does not exist or cannot be read gets a plain answer', async () => {
  expect((await request(app).get('/api/nothing')).status).toBe(404)
  const broken = await request(app).post('/api/test/clock').type('json').send('{oops')
  expect(broken.status).toBe(400)
  expect(broken.body.detail).toBe('The request could not be read.')
})
