import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

const UNAVAILABLE = 'The AI is unavailable right now. You can still add transactions by hand.'
const TOO_FAST = "You're sending messages too fast. Wait a minute and try again."
const QUESTION = 'How much did I spend on food this month?'

let chats: { id: string; title: string }[]
let interpretation: { status: number; body: unknown }

function json(status: number, body: unknown, headers?: Record<string, string>): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
}

beforeEach(() => {
  chats = []
  interpretation = { status: 200, body: { reply: 'You spent ₹0.00 on Food & Dining this month.' } }
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url === '/api/chat/suggestions') return json(200, [])
    if (url === '/api/chat/chats') return json(200, chats)
    if (url === '/api/chat/chats/c1' && init?.method === 'DELETE') {
      chats = chats.filter((chat) => chat.id !== 'c1')
      return json(204, undefined)
    }
    if (url === '/api/chat/chats/c1') {
      return json(200, { id: 'c1', title: QUESTION, messages: [{ role: 'person', text: QUESTION }, { role: 'chat', text: 'You spent ₹10.00.' }] })
    }
    if (url === '/api/chat/interpret') return json(interpretation.status, interpretation.body, { 'X-Chat-Id': 'c1' })
    return json(200, [])
  })
})
afterEach(() => vi.unstubAllGlobals())

async function openChatPage() {
  render(<MemoryRouter initialEntries={['/chat']}><App /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Chat' })
}

test('with no past chats it says so', async () => {
  await openChatPage()
  expect(await screen.findByText('No past chats yet. Try a suggested question.')).toBeInTheDocument()
})

test('past chats are listed, and Open shows all their messages', async () => {
  chats = [{ id: 'c1', title: QUESTION }]
  await openChatPage()
  await userEvent.click(await screen.findByRole('button', { name: `Open chat: ${QUESTION}` }))
  expect(await screen.findByText('You spent ₹10.00.')).toBeInTheDocument()
  expect(screen.getAllByText(QUESTION).length).toBeGreaterThan(0)
})

test('Delete removes the chat from the list and its messages from view', async () => {
  chats = [{ id: 'c1', title: QUESTION }]
  await openChatPage()
  await userEvent.click(await screen.findByRole('button', { name: `Open chat: ${QUESTION}` }))
  await screen.findByText('You spent ₹10.00.')
  await userEvent.click(screen.getByRole('button', { name: `Delete chat: ${QUESTION}` }))
  await waitFor(() => expect(screen.queryByText('You spent ₹10.00.')).not.toBeInTheDocument())
  expect(screen.getByText('No past chats yet. Try a suggested question.')).toBeInTheDocument()
})

test('a sent message shows up in the list of past chats', async () => {
  await openChatPage()
  chats = [{ id: 'c1', title: QUESTION }]
  await userEvent.type(screen.getByLabelText('Message'), QUESTION)
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByRole('button', { name: `Open chat: ${QUESTION}` })).toBeInTheDocument()
})

test.each([
  [503, UNAVAILABLE],
  [429, TOO_FAST],
])('a %s answer shows its message', async (status, detail) => {
  interpretation = { status, body: { detail } }
  await openChatPage()
  await userEvent.type(screen.getByLabelText('Message'), 'I spent 500 on lunch')
  await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(detail)).toBeInTheDocument()
})
