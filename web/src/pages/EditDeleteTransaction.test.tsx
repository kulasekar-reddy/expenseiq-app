import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

interface Stored { id: string; type: string; amountPaise: number; categoryId: string; category: string; date: string; note: string }

const CATEGORIES = [
  { id: 'c1', name: 'Food & Dining', type: 'expense', icon: 'utensils', color: '#C2410C', isBuiltIn: true },
  { id: 'c3', name: 'Others', type: 'both', icon: 'tag', color: '#475569', isBuiltIn: true },
]

let stored: Stored[]
let refusal: { detail: string; field: string } | undefined
let patched: Record<string, string> | undefined
let deleteCalls: string[]

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

function patch(body: Record<string, string>): Response {
  patched = body
  if (refusal) return json(400, refusal)
  const row = stored[0]!
  Object.assign(row, { type: body.type, amountPaise: Math.round(Number(body.amount) * 100), categoryId: body.category, date: body.date, note: body.note })
  return json(200, {})
}

beforeEach(() => {
  stored = [{ id: 't1', type: 'expense', amountPaise: 50000, categoryId: 'c1', category: 'Food & Dining', date: '2026-12-16', note: '' }]
  refusal = undefined
  patched = undefined
  deleteCalls = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url === '/api/categories') return json(200, CATEGORIES)
    if (method === 'PATCH') return patch(JSON.parse(String(init?.body)))
    if (method === 'DELETE') {
      deleteCalls.push(url)
      stored = []
      return new Response(null, { status: 204 })
    }
    return json(200, stored)
  })
})
afterEach(() => vi.unstubAllGlobals())

function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

test('Edit opens the form filled with the type, amount, category, date and note', async () => {
  const user = userEvent.setup()
  stored[0]!.note = 'lunch'
  open('/transactions')
  await user.click(await screen.findByRole('link', { name: 'Edit' }))
  expect(await screen.findByLabelText('Amount (₹)')).toHaveValue('500.00')
  expect(screen.getByLabelText('Type')).toHaveValue('expense')
  await waitFor(() => expect(screen.getByLabelText('Category')).toHaveValue('c1'))
  expect(screen.getByLabelText('Date')).toHaveValue('2026-12-16')
  expect(screen.getByLabelText('Note (optional)')).toHaveValue('lunch')
})

test('changing the amount and note saves, shows the message and the new values', async () => {
  const user = userEvent.setup()
  open('/transactions/t1/edit')
  const amount = await screen.findByLabelText('Amount (₹)')
  await user.clear(amount)
  await user.type(amount, '450')
  await user.type(screen.getByLabelText('Note (optional)'), 'lunch with team')
  await user.click(screen.getByRole('button', { name: 'Save transaction' }))
  expect(await screen.findByText('Transaction saved.')).toBeInTheDocument()
  expect(screen.getByText('−₹450.00')).toBeInTheDocument()
  expect(screen.getByText('lunch with team')).toBeInTheDocument()
  expect(patched).toMatchObject({ amount: '450', note: 'lunch with team' })
})

test('a refused edit shows the same message beside the field and stays on the form', async () => {
  const user = userEvent.setup()
  refusal = { detail: "Date can't be in the future.", field: 'date' }
  open('/transactions/t1/edit')
  await screen.findByLabelText('Amount (₹)')
  await user.click(screen.getByRole('button', { name: 'Save transaction' }))
  expect(await screen.findByText("Date can't be in the future.")).toBeInTheDocument()
  expect(screen.getByLabelText('Date')).toHaveValue('2026-12-16')
  expect(screen.queryByText('Transaction saved.')).toBeNull()
})

test('editing a transaction that is not there says so', async () => {
  open('/transactions/gone/edit')
  expect(await screen.findByText('Transaction not found.')).toBeInTheDocument()
})

test('Delete opens the confirmation box and deletes nothing yet', async () => {
  const user = userEvent.setup()
  open('/transactions')
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Delete transaction' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  expect(deleteCalls).toEqual([])
})

test('Delete transaction removes it and shows the message', async () => {
  const user = userEvent.setup()
  open('/transactions')
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Delete transaction' }))
  expect(await screen.findByText('Transaction deleted.')).toBeInTheDocument()
  expect(deleteCalls).toEqual(['/api/transactions/t1'])
  expect(screen.queryByText('−₹500.00')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('Cancel closes the box and keeps the transaction', async () => {
  const user = userEvent.setup()
  open('/transactions')
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('−₹500.00')).toBeInTheDocument()
  expect(deleteCalls).toEqual([])
})

test('Escape closes the box and keeps the transaction', async () => {
  const user = userEvent.setup()
  open('/transactions')
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('−₹500.00')).toBeInTheDocument()
  expect(deleteCalls).toEqual([])
})

test('a failed delete shows the error and keeps the list', async () => {
  const user = userEvent.setup()
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (init?.method === 'DELETE') return json(404, { detail: 'Transaction not found.' })
    return json(200, stored)
  })
  open('/transactions')
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Delete transaction' }))
  expect(await screen.findByText('Transaction not found.')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).toBeNull()
})
