import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

const CATEGORIES = [
  { id: 'c1', name: 'Food & Dining', type: 'expense' },
  { id: 'c3', name: 'Others', type: 'both' },
]
const LUNCH = { type: 'expense', amount: '500.00', categoryId: 'c1', category: 'Food & Dining', date: '2026-12-16', note: 'lunch' }

const SUGGESTIONS = ['How much did I spend on food this month?', "What's my top category?"]
const sentMessages: string[] = []

let interpretation: { status: number; body: unknown }
let posted: Array<Record<string, string>>
let refusal: { detail: string; field: string } | undefined
let release: (() => void) | undefined

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

beforeEach(() => {
  interpretation = { status: 200, body: { entry: LUNCH } }
  posted = []
  sentMessages.length = 0
  refusal = undefined
  release = undefined
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url === '/api/categories') return json(200, CATEGORIES)
    if (url === '/api/chat/suggestions') return json(200, SUGGESTIONS)
    if (url === '/api/chat/interpret') {
      sentMessages.push((JSON.parse(String(init?.body)) as { message: string }).message)
      await new Promise<void>((resolve) => { release = resolve; if (!hold) resolve() })
      return json(interpretation.status, interpretation.body)
    }
    if (url === '/api/transactions' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, string>
      posted.push(body)
      if (refusal) return json(400, refusal)
      const category = CATEGORIES.find((item) => item.id === body.category)
      return json(201, { amountPaise: Math.round(Number(body.amount) * 100), category: category?.name })
    }
    return json(200, [])
  })
})
afterEach(() => { vi.unstubAllGlobals(); hold = false })

let hold = false

async function sendMessage(text: string) {
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={['/chat']}><App /></MemoryRouter>)
  await user.type(await screen.findByLabelText('Message'), text)
  await user.click(screen.getByRole('button', { name: 'Send' }))
  return user
}

test('Chat is in the menu and shows the AI notice', async () => {
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
  expect(await screen.findByRole('link', { name: 'Chat' })).toHaveAttribute('href', '/chat')
  await userEvent.click(screen.getByRole('link', { name: 'Chat' }))
  expect(await screen.findByText('Messages are sent to an AI service. Avoid personal details.')).toBeInTheDocument()
})

test('a sentence shows a card with the understood values and Save, Edit, Cancel; nothing is stored', async () => {
  await sendMessage('I spent 500 on lunch')
  expect(await screen.findByText('₹500.00')).toBeInTheDocument()
  expect(screen.getByText('Food & Dining')).toBeInTheDocument()
  expect(screen.getByText('2026-12-16')).toBeInTheDocument()
  expect(screen.getByText('lunch')).toBeInTheDocument()
  for (const name of ['Save', 'Edit', 'Cancel']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
  expect(posted).toHaveLength(0)
})

test('Thinking… shows while chat works on the message', async () => {
  hold = true
  await sendMessage('I spent 500 on lunch')
  expect(await screen.findByText('Thinking…')).toBeInTheDocument()
  release?.()
  await screen.findByRole('button', { name: 'Save' })
  expect(screen.queryByText('Thinking…')).not.toBeInTheDocument()
})

test('Save stores once, even on a double click, and shows the saved line', async () => {
  const user = await sendMessage('I spent 500 on lunch')
  await user.dblClick(await screen.findByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved: ₹500.00 in Food & Dining.')).toBeInTheDocument()
  expect(posted).toEqual([{ type: 'expense', amount: '500.00', category: 'c1', date: '2026-12-16', note: 'lunch' }])
  expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
})

test('Cancel discards the card and stores nothing', async () => {
  const user = await sendMessage('I spent 500 on lunch')
  await user.click(await screen.findByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  expect(posted).toHaveLength(0)
})

test('Edit turns the card into fields and the changed values are saved', async () => {
  const user = await sendMessage('I spent 500 on lunch')
  await user.click(await screen.findByRole('button', { name: 'Edit' }))
  for (const label of ['Type', 'Amount (₹)', 'Category', 'Date', 'Note (optional)']) {
    expect(screen.getByLabelText(label)).toBeInTheDocument()
  }
  await user.clear(screen.getByLabelText('Amount (₹)'))
  await user.type(screen.getByLabelText('Amount (₹)'), '450')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved: ₹450.00 in Food & Dining.')).toBeInTheDocument()
  expect(posted[0]).toMatchObject({ amount: '450' })
})

test('an edited value that breaks a rule is refused with the add form message, and can be fixed', async () => {
  refusal = { detail: 'Amount must be more than zero.', field: 'amount' }
  const user = await sendMessage('I spent 500 on lunch')
  await user.click(await screen.findByRole('button', { name: 'Edit' }))
  await user.clear(screen.getByLabelText('Amount (₹)'))
  await user.type(screen.getByLabelText('Amount (₹)'), '0')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Amount must be more than zero.')).toBeInTheDocument()
  expect(screen.queryByText(/^Saved:/)).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled())
})

test('a missing amount shows the question and no card', async () => {
  interpretation = { status: 200, body: { reply: 'How much was it?' } }
  await sendMessage('I spent money on lunch')
  expect(await screen.findByText('How much was it?')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
})

test('Others is proposed when no category fits and can be changed in Edit', async () => {
  interpretation = { status: 200, body: { entry: { ...LUNCH, amount: '250.00', categoryId: 'c3', category: 'Others', note: 'haircut' } } }
  const user = await sendMessage('Paid 250 for a haircut')
  expect(await screen.findByText('Others')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  await user.selectOptions(await screen.findByLabelText('Category'), 'c1')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Saved: ₹250.00 in Food & Dining.')).toBeInTheDocument()
})

test('the suggested questions are shown on the Chat page', async () => {
  render(<MemoryRouter initialEntries={['/chat']}><App /></MemoryRouter>)
  for (const question of SUGGESTIONS) expect(await screen.findByRole('button', { name: question })).toBeInTheDocument()
})

test('clicking a suggested question sends it and shows the answer', async () => {
  interpretation = { status: 200, body: { reply: 'You spent ₹800.00 on Food & Dining this month.' } }
  render(<MemoryRouter initialEntries={['/chat']}><App /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('button', { name: SUGGESTIONS[0] }))
  expect(await screen.findByText('You spent ₹800.00 on Food & Dining this month.')).toBeInTheDocument()
  expect(sentMessages).toEqual([SUGGESTIONS[0]])
})

test('when the AI is unavailable the page says so', async () => {
  interpretation = { status: 503, body: { detail: 'The AI is unavailable right now. You can still add transactions by hand.' } }
  await sendMessage('I spent 500 on lunch')
  expect(await screen.findByText('The AI is unavailable right now. You can still add transactions by hand.')).toBeInTheDocument()
})
