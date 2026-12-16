import { expect, test, outsideAnswers, day } from '../support'
import type { Page } from '@playwright/test'

// ST-014: phone use, accessibility, kept data and privacy.
// Assumption: the browser tests cannot stop and start the servers, so "restart" (c1) is checked as
// "everything is read back from storage after the session is gone and a new sign-in". The demo has
// one user, so "another user's data" (c7) is checked with ids that no signed-in user owns, which
// the API must answer exactly as it answers for another user's record: 404.

const SIGNED_IN_PAGES = [
  { name: 'Home', path: '/' },
  { name: 'Transactions', path: '/transactions' },
  { name: 'Add transaction', path: '/transactions/new' },
  { name: 'Insights', path: '/insights' },
  { name: 'Chat', path: '/chat' },
  { name: 'Categories', path: '/categories' },
  { name: 'Settings', path: '/settings' },
]
const ALL_PAGES = [{ name: 'Login', path: '/login' }, ...SIGNED_IN_PAGES]
const MISSING_ID = '64b7f0f0f0f0f0f0f0f0f0f0'

async function signIn(page: Page): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password').fill('admin')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
}

async function seedData(page: Page): Promise<void> {
  const expense = await page.request.post('/api/transactions', {
    data: { type: 'expense', amount: '500', category: 'Food & Dining', date: day(0), note: 'Lunch' },
  })
  expect(expense.status()).toBe(201)
  const income = await page.request.post('/api/transactions', {
    data: { type: 'income', amount: '1000', category: 'Salary', date: day(0), note: 'Pay' },
  })
  expect(income.status()).toBe(201)
  const category = await page.request.post('/api/categories', {
    data: { name: 'Pets', type: 'expense', icon: 'paw', color: '#1F7A6B' },
  })
  expect(category.status()).toBe(201)
}

async function openPage(page: Page, path: string): Promise<void> {
  if (path === '/login') {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
    return
  }
  await signIn(page)
  await seedData(page)
  await page.goto(path)
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  await page.waitForLoadState('networkidle')
}

async function seedChat(page: Page): Promise<string> {
  await outsideAnswers(page, [
    { intent: 'add_entry', type: 'expense', amount: 500, category: 'Food & Dining', date: day(0), note: 'lunch' },
  ])
  const reply = await page.request.post('/api/chat/interpret', { data: { message: 'I spent 500 on lunch' } })
  expect(reply.status()).toBe(200)
  const id = reply.headers()['x-chat-id']
  expect(id).toBeTruthy()
  return id as string
}

test('ST-014 c1: transactions, custom categories and past chats are still there after the session is gone and the user signs in again', async ({ page }) => {
  await signIn(page)
  await seedData(page)
  const chatId = await seedChat(page)

  const logout = await page.request.post('/api/auth/logout')
  expect(logout.status()).toBe(204)
  expect((await page.request.get('/api/transactions')).status()).toBe(401)

  await signIn(page)
  await page.goto('/transactions')
  await expect(page.getByText('Lunch').first()).toBeVisible()
  await expect(page.getByText('500.00').first()).toBeVisible()
  await page.goto('/categories')
  await expect(page.getByText('Pets').first()).toBeVisible()
  await page.goto('/chat')
  await expect(page.getByText('I spent 500 on lunch').first()).toBeVisible()

  const chats = await (await page.request.get('/api/chat/chats')).json()
  expect(chats.map((chat: { id: string }) => chat.id)).toContain(chatId)
})

for (const { name, path } of ALL_PAGES) {
  test(`ST-014 c2: ${name} page has no sideways scrolling at 360 px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 })
    await openPage(page, path)
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      bodyScrollWidth: document.body.scrollWidth,
    }))
    expect(overflow.innerWidth).toBe(360)
    expect(overflow.scrollWidth).toBeLessThanOrEqual(360)
    expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(360)
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('a, button, input, select, textarea, th, td')]
        .map((element) => ({ text: (element.textContent ?? '').trim().slice(0, 30), box: element.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && (box.left < -1 || box.right > 361))
        .map(({ text }) => text),
    )
    expect(outside).toEqual([])
  })
}

for (const { name, path } of ALL_PAGES) {
  test(`ST-014 c3: ${name} page text meets WCAG AA contrast`, async ({ page }) => {
    await openPage(page, path)
    const failures = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      type Colour = { r: number; g: number; b: number; a: number }
      const toColour = (css: string): Colour => {
        context.clearRect(0, 0, 1, 1)
        context.fillStyle = '#000'
        context.fillStyle = css
        context.fillRect(0, 0, 1, 1)
        const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data
        return { r, g, b, a: a / 255 }
      }
      const over = (top: Colour, below: Colour): Colour => ({
        r: top.r * top.a + below.r * (1 - top.a),
        g: top.g * top.a + below.g * (1 - top.a),
        b: top.b * top.a + below.b * (1 - top.a),
        a: 1,
      })
      const luminance = (c: Colour): number => {
        const part = (v: number) => {
          const s = v / 255
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
        }
        return 0.2126 * part(c.r) + 0.7152 * part(c.g) + 0.0722 * part(c.b)
      }
      const backgroundOf = (element: Element): Colour => {
        const layers: Colour[] = []
        for (let node: Element | null = element; node; node = node.parentElement) {
          const colour = toColour(getComputedStyle(node).backgroundColor)
          if (colour.a > 0) layers.push(colour)
          if (colour.a >= 1) break
        }
        let result: Colour = { r: 255, g: 255, b: 255, a: 1 }
        for (const layer of layers.reverse()) result = over(layer, result)
        return result
      }
      const found: string[] = []
      for (const element of document.body.querySelectorAll('*')) {
        const hasText = [...element.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '')
        if (!hasText) continue
        const style = getComputedStyle(element)
        const box = element.getBoundingClientRect()
        if (box.width === 0 || box.height === 0 || style.visibility === 'hidden' || style.display === 'none') continue
        if ((element as HTMLButtonElement).disabled) continue
        const background = backgroundOf(element)
        const text = over(toColour(style.color), background)
        const l1 = luminance(text)
        const l2 = luminance(background)
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        const size = parseFloat(style.fontSize)
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
        if (ratio < (large ? 3 : 4.5)) {
          found.push(`${(element.textContent ?? '').trim().slice(0, 30)} (${ratio.toFixed(2)}:1)`)
        }
      }
      return found
    })
    expect(failures).toEqual([])
  })
}

for (const { name, path } of ALL_PAGES) {
  test(`ST-014 c4: ${name} page shows a visible outline on every focused link, button and field`, async ({ page }) => {
    await openPage(page, path)
    const missing: string[] = []
    let focusedCount = 0
    for (let step = 0; step < 40; step++) {
      await page.keyboard.press('Tab')
      const state = await page.evaluate(() => {
        const element = document.activeElement
        if (!element || element === document.body) return undefined
        const style = getComputedStyle(element)
        return {
          label: `${element.tagName.toLowerCase()} ${(element.textContent ?? '').trim().slice(0, 30)}`,
          outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
          shadow: style.boxShadow !== 'none',
        }
      })
      if (!state) continue
      focusedCount++
      if (!state.outline && !state.shadow) missing.push(state.label)
    }
    expect(focusedCount).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })
}

for (const { name, path } of ALL_PAGES) {
  test(`ST-014 c5: every field on the ${name} page has a clear label above it`, async ({ page }) => {
    await openPage(page, path)
    const problems = await page.evaluate(() => {
      const bad: string[] = []
      const fields = document.querySelectorAll<HTMLInputElement>('input, select, textarea')
      for (const field of fields) {
        if (['hidden', 'submit', 'button', 'checkbox', 'radio'].includes(field.type)) continue
        const box = field.getBoundingClientRect()
        if (box.width === 0 || box.height === 0) continue
        const label = field.labels?.[0]
        const text = (label?.textContent ?? '').trim()
        if (!label || text === '') {
          bad.push(`${field.type} without label`)
          continue
        }
        const labelBox = label.getBoundingClientRect()
        if (labelBox.bottom > box.top + 2) bad.push(`"${text}" is not above its field`)
      }
      return bad
    })
    expect(problems).toEqual([])
  })
}

test('ST-014 c6: the current menu item is underlined and announced as current, on every page', async ({ page }) => {
  await signIn(page)
  const menu = SIGNED_IN_PAGES.filter((item) => item.name !== 'Add transaction')
  for (const { name, path } of menu) {
    await page.goto(path)
    const current = page.getByRole('link', { name, exact: true })
    await expect(current).toHaveAttribute('aria-current', 'page')
    const decoration = await current.evaluate((element) => getComputedStyle(element).textDecorationLine)
    expect(decoration).toContain('underline')
    for (const other of menu.filter((item) => item.name !== name)) {
      await expect(page.getByRole('link', { name: other.name, exact: true })).not.toHaveAttribute('aria-current', 'page')
    }
  }
})

test('ST-014 c6: expenses show a "−" sign and income a "+" sign in the transaction list', async ({ page }) => {
  await signIn(page)
  await seedData(page)
  await page.goto('/transactions')
  const expenseRow = page.locator('li, tr').filter({ hasText: 'Lunch' }).first()
  const incomeRow = page.locator('li, tr').filter({ hasText: 'Pay' }).first()
  await expect(expenseRow).toContainText('−')
  await expect(expenseRow).not.toContainText('+')
  await expect(incomeRow).toContainText('+')
  await expect(incomeRow).not.toContainText('−')
})

test('ST-014 c7: asking for a record that is not the signed-in user\'s answers 404 and shows no data', async ({ page }) => {
  await signIn(page)
  await seedData(page)
  const attempts = [
    page.request.patch(`/api/transactions/${MISSING_ID}`, { data: { note: 'changed' } }),
    page.request.delete(`/api/transactions/${MISSING_ID}`),
    page.request.patch('/api/transactions/not-an-id', { data: { note: 'changed' } }),
    page.request.patch(`/api/categories/${MISSING_ID}`, { data: { name: 'Changed' } }),
    page.request.get(`/api/categories/${MISSING_ID}/impact`),
    page.request.delete(`/api/categories/${MISSING_ID}`),
    page.request.get(`/api/chat/chats/${MISSING_ID}`),
    page.request.delete(`/api/chat/chats/${MISSING_ID}`),
    page.request.get('/api/chat/chats/not-an-id'),
  ]
  for (const response of await Promise.all(attempts)) {
    expect(response.status()).toBe(404)
    const body = await response.json()
    expect(typeof body.detail).toBe('string')
    expect(Object.keys(body).filter((key) => key !== 'detail' && key !== 'field')).toEqual([])
  }
})

test('ST-014 c7: without signing in the API shows no data at all', async ({ request }) => {
  for (const path of ['/api/transactions', '/api/categories', '/api/chat/chats']) {
    const response = await request.get(path)
    expect(response.status()).toBe(401)
  }
})

test('ST-014 c8: API answers list only the signed-in user\'s own data and never reveal owner ids', async ({ page }) => {
  await signIn(page)
  await seedData(page)
  const chatId = await seedChat(page)

  const transactionsResponse = await page.request.get('/api/transactions')
  expect(transactionsResponse.status()).toBe(200)
  const transactions = await transactionsResponse.json()
  expect(transactions).toHaveLength(2)
  expect(transactions.map((row: { note: string }) => row.note).sort()).toEqual(['Lunch', 'Pay'])

  const categories = await (await page.request.get('/api/categories')).json()
  const custom = categories.filter((row: { isBuiltIn: boolean }) => !row.isBuiltIn)
  expect(custom.map((row: { name: string }) => row.name)).toEqual(['Pets'])

  const chats = await (await page.request.get('/api/chat/chats')).json()
  expect(chats.map((row: { id: string }) => row.id)).toEqual([chatId])

  const everything = JSON.stringify([transactions, categories, chats])
  expect(everything).not.toContain('ownerId')
})

test('ST-014 c8: the pages show only the signed-in user\'s own transactions and categories', async ({ page }) => {
  await signIn(page)
  await seedData(page)
  await page.goto('/transactions')
  await expect(page.getByText('Lunch').first()).toBeVisible()
  await expect(page.getByText('Pay').first()).toBeVisible()
  await page.goto('/categories')
  await expect(page.getByText('Pets').first()).toBeVisible()
})
