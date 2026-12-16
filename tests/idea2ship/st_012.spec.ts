import { expect, test, day, travelTo, outsideAnswers } from '../support'
import type { Page } from '@playwright/test'

const FOOD_QUESTION = 'How much did I spend on food this month?'
const FOOD_ANSWER = 'You spent ₹0.00 on Food & Dining this month.'
const SECOND_QUESTION = 'How much did I spend this month?'
const UNAVAILABLE = 'The AI is unavailable right now. You can still add transactions by hand.'
const TOO_FAST = "You're sending messages too fast. Wait a minute and try again."
const EMPTY = 'No past chats yet. Try a suggested question.'

async function signIn(page: Page): Promise<void> {
  const response = await page.request.post('/api/auth/login', {
    data: { username: 'admin', password: 'admin' },
  })
  expect(response.ok()).toBeTruthy()
}

/** Sends one message through the API with a scripted AI answer; returns the chat id. */
async function ask(page: Page, message: string, answer: unknown, chatId?: string): Promise<string> {
  await outsideAnswers(page, [answer])
  const response = await page.request.post('/api/chat/interpret', {
    data: chatId ? { message, chatId } : { message },
  })
  expect(response.status()).toBe(200)
  return response.headers()['x-chat-id'] ?? ''
}

const foodAnswer = { intent: 'total_spent', category: 'Food & Dining', month: 'this' }
const totalAnswer = { intent: 'total_spent', month: 'this' }

async function sendTwenty(page: Page): Promise<void> {
  for (let count = 0; count < 20; count += 1) {
    await ask(page, `message ${count}`, { intent: 'other' })
  }
}

test('ST-012 c1: past chats are listed under the chat box, each with Open and Delete', async ({ page }) => {
  await signIn(page)
  await ask(page, FOOD_QUESTION, foodAnswer)
  await ask(page, SECOND_QUESTION, totalAnswer)
  await page.goto('/chat')
  await expect(page.getByText('Past chats')).toBeVisible()
  for (const title of [FOOD_QUESTION, SECOND_QUESTION]) {
    await expect(page.getByRole('button', { name: `Open chat: ${title}` })).toBeVisible()
    await expect(page.getByRole('button', { name: `Delete chat: ${title}` })).toBeVisible()
  }
})

test('ST-012 c2: Open shows the question and its answer', async ({ page }) => {
  await signIn(page)
  await ask(page, FOOD_QUESTION, foodAnswer)
  await page.goto('/')
  await page.goto('/chat')
  await page.getByRole('button', { name: `Open chat: ${FOOD_QUESTION}` }).click()
  await expect(page.getByText(FOOD_ANSWER)).toBeVisible()
  await expect(page.getByText(FOOD_QUESTION).first()).toBeVisible()
})

test('ST-012 c3: deleting a past chat removes it and its messages', async ({ page }) => {
  await signIn(page)
  await ask(page, FOOD_QUESTION, foodAnswer)
  const secondId = await ask(page, SECOND_QUESTION, totalAnswer)
  await page.goto('/chat')
  await page.getByRole('button', { name: `Delete chat: ${FOOD_QUESTION}` }).click()
  const dialog = page.getByRole('dialog')
  if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
    await dialog.getByRole('button', { name: /^Delete/ }).click()
  }
  await expect(page.getByRole('button', { name: `Open chat: ${FOOD_QUESTION}` })).toHaveCount(0)
  await expect(page.getByRole('button', { name: `Open chat: ${SECOND_QUESTION}` })).toBeVisible()
  const list = await (await page.request.get('/api/chat/chats')).json()
  expect(list).toEqual([{ id: secondId, title: SECOND_QUESTION }])
})

test('ST-012 c3: a deleted chat can no longer be fetched', async ({ page }) => {
  await signIn(page)
  const id = await ask(page, FOOD_QUESTION, foodAnswer)
  expect((await page.request.get(`/api/chat/chats/${id}`)).status()).toBe(200)
  expect((await page.request.delete(`/api/chat/chats/${id}`)).status()).toBe(204)
  expect((await page.request.get(`/api/chat/chats/${id}`)).status()).toBe(404)
})

test('ST-012 c4: leaving Chat and coming back still lists the kept chats', async ({ page }) => {
  await signIn(page)
  await ask(page, FOOD_QUESTION, foodAnswer)
  await page.goto('/chat')
  await expect(page.getByRole('button', { name: `Open chat: ${FOOD_QUESTION}` })).toBeVisible()
  await page.goto('/transactions')
  await page.goto('/chat')
  await expect(page.getByRole('button', { name: `Open chat: ${FOOD_QUESTION}` })).toBeVisible()
})

test('ST-012 c5: with no past chats the empty message is shown', async ({ page }) => {
  await signIn(page)
  await page.goto('/chat')
  await expect(page.getByText(EMPTY)).toBeVisible()
})

test('ST-012 c6: when the AI is unavailable chat says so and saves nothing', async ({ page }) => {
  await signIn(page)
  await page.goto('/chat')
  await page.getByRole('textbox').first().fill('I spent 500 on lunch')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText(UNAVAILABLE)).toBeVisible()
  expect(await (await page.request.get('/api/chat/chats')).json()).toEqual([])
  expect(await (await page.request.get('/api/transactions')).json()).toEqual([])
})

test('ST-012 c6: the API answers 503 with the plain sentence when the AI is down', async ({ page }) => {
  await signIn(page)
  const response = await page.request.post('/api/chat/interpret', { data: { message: 'I spent 500 on lunch' } })
  expect(response.status()).toBe(503)
  expect((await response.json()).detail).toBe(UNAVAILABLE)
})

test('ST-012 c6: an AI answer that is not usable counts as unavailable', async ({ page }) => {
  await signIn(page)
  await outsideAnswers(page, ['this is not json'])
  const response = await page.request.post('/api/chat/interpret', { data: { message: 'I spent 500 on lunch' } })
  expect(response.status()).toBe(503)
  expect((await response.json()).detail).toBe(UNAVAILABLE)
  expect(await (await page.request.get('/api/chat/chats')).json()).toEqual([])
})

test('ST-012 c7: while the AI is unavailable the other pages keep working', async ({ page }) => {
  await signIn(page)
  const response = await page.request.post('/api/chat/interpret', { data: { message: 'I spent 500 on lunch' } })
  expect(response.status()).toBe(503)
  for (const path of ['/api/categories', '/api/transactions', '/api/insights/home', '/api/insights/categories', '/api/insights/monthly']) {
    expect((await page.request.get(path)).status(), path).toBe(200)
  }
  expect((await page.request.post('/api/demo/sample')).status()).toBe(200)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  await page.getByRole('link', { name: 'Transactions' }).click()
  await expect(page.getByRole('heading', { name: 'Transactions' }).first()).toBeVisible()
})

test('ST-012 c8: the 21st message within a minute is refused', async ({ page }) => {
  await signIn(page)
  await sendTwenty(page)
  await outsideAnswers(page, [{ intent: 'other' }])
  const response = await page.request.post('/api/chat/interpret', { data: { message: 'one more' } })
  expect(response.status()).toBe(429)
  expect((await response.json()).detail).toBe(TOO_FAST)
})

test('ST-012 c8: the page shows the too-fast message on the 21st message', async ({ page }) => {
  await signIn(page)
  await sendTwenty(page)
  await page.goto('/chat')
  await page.getByRole('textbox').first().fill('one more')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText(TOO_FAST)).toBeVisible()
})

test('ST-012 c8: the 20th message is still accepted', async ({ page }) => {
  await signIn(page)
  await sendTwenty(page)
  const list = await (await page.request.get('/api/chat/chats')).json()
  expect(list).toHaveLength(20)
})

test('ST-012 c9: after a minute has passed messages are accepted again', async ({ page }) => {
  await signIn(page)
  await sendTwenty(page)
  await outsideAnswers(page, [{ intent: 'other' }])
  expect((await page.request.post('/api/chat/interpret', { data: { message: 'one more' } })).status()).toBe(429)
  await travelTo(page, day(1))
  await signIn(page)
  await outsideAnswers(page, [{ intent: 'other' }])
  const response = await page.request.post('/api/chat/interpret', { data: { message: 'after a minute' } })
  expect(response.status()).toBe(200)
})
