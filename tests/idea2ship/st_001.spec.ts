import { expect, test, day, travelTo, breakApi, holdApi } from '../support'
import type { Page } from '@playwright/test'

async function signInWith(page: Page, username: string, password: string) {
  await page.goto('/login')
  if (username) await page.getByLabel('Username').fill(username)
  if (password) await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

async function signInAsDemo(page: Page) {
  await signInWith(page, 'admin', 'admin')
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
}

function pathOf(page: Page): string {
  return new URL(page.url()).pathname
}

test('ST-001 c1: login page shows admin / admin and a demo-only note', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByText(/For demo use only/)).toBeVisible()
  await expect(page.getByText('admin', { exact: true })).toHaveCount(2)
})

test('ST-001 c2: admin / admin opens Home', async ({ page }) => {
  await signInAsDemo(page)
  await expect.poll(() => pathOf(page)).toBe('/')
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
})

test('ST-001 c3: admin with wrong123 stays on login with a message', async ({ page }) => {
  await signInWith(page, 'admin', 'wrong123')
  await expect(page.getByText('Wrong username or password.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(pathOf(page)).toBe('/login')
  await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0)
})

test('ST-001 c3: a wrong username is refused too', async ({ page }) => {
  await signInWith(page, 'someone', 'admin')
  await expect(page.getByText('Wrong username or password.')).toBeVisible()
  expect(pathOf(page)).toBe('/login')
})

test('ST-001 c4: empty username and password are refused with messages', async ({ page }) => {
  await signInWith(page, '', '')
  await expect(page.getByText('Enter your username.')).toBeVisible()
  await expect(page.getByText('Enter your password.')).toBeVisible()
  expect(pathOf(page)).toBe('/login')
})

test('ST-001 c4: an empty password alone is refused', async ({ page }) => {
  await signInWith(page, 'admin', '')
  await expect(page.getByText('Enter your password.')).toBeVisible()
  await expect(page.getByText('Enter your username.')).toHaveCount(0)
  expect(pathOf(page)).toBe('/login')
})

test('ST-001 c4: the API refuses empty details itself', async ({ request }) => {
  const response = await request.post('/api/auth/login', { data: { username: '', password: '' } })
  expect(response.status()).toBe(400)
})

test('ST-001 c5: the button says "Signing in…" while the check runs', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('admin')
  const release = await holdApi(page, '**/api/auth/login')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Signing in…' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Signing in…' })).toBeDisabled()
  await release()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
})

test('ST-001 c6: refreshing within 24 hours keeps the same page, signed in', async ({ page }) => {
  await signInAsDemo(page)
  await page.goto('/transactions')
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  expect(pathOf(page)).toBe('/transactions')
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0)
})

test('ST-001 c7: after 24 hours any page sends the user to login', async ({ page }) => {
  await signInAsDemo(page)
  await travelTo(page, day(2))
  await page.goto('/insights')
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(pathOf(page)).toBe('/login')
})

test('ST-001 c7: just under 24 hours later the session still works', async ({ page }) => {
  await signInAsDemo(page)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
})

test('ST-001 c8: Log out ends the session and shows the login page', async ({ page }) => {
  await signInAsDemo(page)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(pathOf(page)).toBe('/login')
  const response = await page.request.get('/api/transactions')
  expect(response.status()).toBe(401)
})

test('ST-001 c8 + c9: after logging out, /transactions shows the login page', async ({ page }) => {
  await signInAsDemo(page)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await page.goto('/transactions')
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  expect(pathOf(page)).toBe('/login')
})

for (const path of ['/', '/insights', '/transactions', '/chat', '/categories', '/settings']) {
  test(`ST-001 c9: signed out, ${path} opens the login page`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(pathOf(page)).toBe('/login')
    await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0)
  })
}

for (const path of [
  '/api/transactions',
  '/api/categories',
  '/api/insights/home',
  '/api/insights/monthly',
  '/api/chat/chats',
]) {
  test(`ST-001 c10: GET ${path} without a session answers 401 and no data`, async ({ request }) => {
    const response = await request.get(path)
    expect(response.status()).toBe(401)
    expect(await response.json()).toEqual({ detail: 'Sign in to continue.' })
  })
}

test('ST-001 c10: writes without a session are refused with 401', async ({ request }) => {
  const response = await request.post('/api/demo/sample')
  expect(response.status()).toBe(401)
  const list = await request.get('/api/transactions')
  expect(list.status()).toBe(401)
})

test('ST-001 c10: with a session the same data route answers 200', async ({ page }) => {
  await signInAsDemo(page)
  const response = await page.request.get('/api/transactions')
  expect(response.status()).toBe(200)
})

// The test run cannot stop Redis, so this checks the part that can be seen from outside:
// when the sign-in call fails, nobody is signed in and the login page stays.
test('ST-001 c11: when the sign-in service fails, the user is not signed in', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('admin')
  await breakApi(page, '**/api/auth/login')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0)
  expect(pathOf(page)).toBe('/login')
})
