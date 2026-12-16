import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'
import { addDays, formatRupees, formatSigned, todayInIndia } from '../lib/money'

interface Saved { type: string; amountPaise: number; category: string; date: string; note: string; id: string }

const CATEGORIES = [
  { id: 'c1', name: 'Food & Dining', type: 'expense', icon: 'utensils', color: '#C2410C', isBuiltIn: true },
  { id: 'c2', name: 'Salary', type: 'income', icon: 'wallet', color: '#1F7A6B', isBuiltIn: true },
  { id: 'c3', name: 'Others', type: 'both', icon: 'tag', color: '#475569', isBuiltIn: true },
]

let stored: Saved[]
let listStatus: number
let holdList: boolean
let refusal: { detail: string; field: string } | undefined
let posted: unknown

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

beforeEach(() => {
  stored = []
  listStatus = 200
  holdList = false
  refusal = undefined
  posted = undefined
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url === '/api/categories') return json(200, CATEGORIES)
    if (method === 'POST') return post(JSON.parse(String(init?.body)))
    if (holdList) return new Promise<Response>(() => undefined)
    return listStatus === 200 ? json(200, filtered(url)) : json(500, { detail: 'x' })
  })
})
afterEach(() => vi.unstubAllGlobals())

/** Behaves like the API: narrows the stored rows by the search and type in the query string. */
function filtered(url: string): Saved[] {
  const params = new URLSearchParams(url.split('?')[1] ?? '')
  const search = (params.get('search') ?? '').toLowerCase()
  const type = params.get('type')
  return stored.filter((row) =>
    (!type || row.type === type) &&
    (!search || row.note.toLowerCase().includes(search) || row.category.toLowerCase().includes(search)))
}

function post(body: { type: string; amount: string; category: string; date: string; note: string }): Response {
  posted = body
  if (refusal) return json(400, refusal)
  const name = CATEGORIES.find((item) => item.id === body.category)?.name ?? ''
  stored.push({ id: 't1', type: body.type, amountPaise: Number(body.amount) * 100, category: name, date: body.date, note: body.note })
  return json(201, {})
}

function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

test('the add form starts as Expense, today in India, cursor in Amount', async () => {
  open('/transactions/new')
  expect(await screen.findByLabelText('Type')).toHaveValue('expense')
  expect(screen.getByLabelText('Date')).toHaveValue(todayInIndia())
  expect(screen.getByLabelText('Amount (₹)')).toHaveFocus()
})

test('categories follow the type and reset when the type changes', async () => {
  const user = userEvent.setup()
  open('/transactions/new')
  await screen.findByRole('option', { name: 'Food & Dining' })
  expect(screen.queryByRole('option', { name: 'Salary' })).toBeNull()
  expect(screen.getByRole('option', { name: 'Others' })).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Category'), 'c1')
  await user.selectOptions(screen.getByLabelText('Type'), 'income')
  expect(screen.getByLabelText('Category')).toHaveValue('')
  expect(screen.getByRole('option', { name: 'Salary' })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: 'Food & Dining' })).toBeNull()
})

test('saving opens Transactions with the message and the entry under Today', async () => {
  const user = userEvent.setup()
  open('/transactions/new')
  await screen.findByRole('option', { name: 'Food & Dining' })
  await user.type(screen.getByLabelText('Amount (₹)'), '500')
  await user.selectOptions(screen.getByLabelText('Category'), 'c1')
  await user.click(screen.getByRole('button', { name: 'Save transaction' }))
  expect(await screen.findByText('Transaction saved.')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  expect(screen.getByText('−₹500.00')).toBeInTheDocument()
})

test('the button says Saving… while the form is saved', async () => {
  const user = userEvent.setup()
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url === '/api/categories') return json(200, CATEGORIES)
    if (init?.method === 'POST') return new Promise<Response>(() => undefined)
    return json(200, [])
  })
  open('/transactions/new')
  await screen.findByRole('option', { name: 'Food & Dining' })
  await user.click(screen.getByRole('button', { name: 'Save transaction' }))
  expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
})

test.each([
  ['amount', 'Amount must be more than zero.'],
  ['amount', 'Amount can have at most two decimal places.'],
  ['date', "Date can't be in the future."],
  ['category', 'Pick a category that fits this type.'],
])('the %s refusal "%s" shows beside its field', async (field, detail) => {
  const user = userEvent.setup()
  refusal = { detail, field }
  open('/transactions/new')
  await screen.findByRole('option', { name: 'Food & Dining' })
  await user.click(screen.getByRole('button', { name: 'Save transaction' }))
  expect(await screen.findByText(detail)).toBeInTheDocument()
  expect(posted).toBeDefined()
  expect(screen.getByRole('button', { name: 'Save transaction' })).toBeEnabled()
})

test('a refusal without a field is shown above the buttons', async () => {
  const user = userEvent.setup()
  refusal = { detail: 'Something odd.', field: '' }
  open('/transactions/new')
  await screen.findByRole('option', { name: 'Food & Dining' })
  await user.click(screen.getByRole('button', { name: 'Save transaction' }))
  expect(await screen.findByText('Something odd.')).toBeInTheDocument()
})

test('days are grouped Today, Yesterday, then by date, newest first, with signs', async () => {
  const today = todayInIndia()
  stored = [
    { id: 'a', type: 'expense', amountPaise: 50000, category: 'Food & Dining', date: today, note: '' },
    { id: 'b', type: 'income', amountPaise: 12500000, category: 'Salary', date: addDays(today, -1), note: 'Pay' },
    { id: 'c', type: 'expense', amountPaise: 1050, category: 'Others', date: '2020-01-05', note: '' },
  ]
  open('/transactions')
  await screen.findByText('Pay')
  const headings = screen.getAllByRole('heading', { level: 2 }).map((item) => item.textContent)
  expect(headings).toEqual(['Today', 'Yesterday', '5 Jan 2020'])
  expect(screen.getByText('−₹500.00')).toBeInTheDocument()
  expect(screen.getByText('+₹1,25,000.00')).toBeInTheDocument()
  expect(screen.getByText('−₹10.50')).toBeInTheDocument()
})

function seedThree(): void {
  const today = todayInIndia()
  stored = [
    { id: 'a', type: 'expense', amountPaise: 50000, category: 'Food & Dining', date: today, note: 'lunch' },
    { id: 'b', type: 'expense', amountPaise: 30000, category: 'Transport', date: today, note: 'auto to office' },
    { id: 'c', type: 'income', amountPaise: 8000000, category: 'Salary', date: addDays(today, -1), note: '' },
  ]
}

test('typing in the search box shows only matching entries, keeping grouping and format', async () => {
  const user = userEvent.setup()
  seedThree()
  open('/transactions')
  await user.type(await screen.findByLabelText('Search by note or category'), 'FOOD')
  await waitFor(() => expect(screen.queryByText('−₹300.00')).toBeNull())
  expect(screen.getByText('−₹500.00')).toBeInTheDocument()
  expect(screen.queryByText('+₹80,000.00')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
})

test('search and Income together can match nothing', async () => {
  const user = userEvent.setup()
  seedThree()
  open('/transactions')
  await user.type(await screen.findByLabelText('Search by note or category'), 'office')
  await user.click(screen.getByRole('button', { name: 'Income' }))
  expect(await screen.findByText('Nothing matches your search.')).toBeInTheDocument()
})

test('Expenses with a cleared search shows both expenses and no salary; the filter is marked', async () => {
  const user = userEvent.setup()
  seedThree()
  open('/transactions')
  await user.type(await screen.findByLabelText('Search by note or category'), 'zzz')
  await screen.findByText('Nothing matches your search.')
  await user.click(screen.getByRole('button', { name: 'Expenses' }))
  await user.clear(screen.getByLabelText('Search by note or category'))
  expect(await screen.findByText('−₹300.00')).toBeInTheDocument()
  expect(screen.getByText('−₹500.00')).toBeInTheDocument()
  expect(screen.queryByText('+₹80,000.00')).toBeNull()
  expect(screen.getByRole('button', { name: 'Expenses' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(screen.getByRole('button', { name: 'All' }))
  expect(await screen.findByText('+₹80,000.00')).toBeInTheDocument()
})

test('shows the empty, loading and error states', async () => {
  open('/transactions')
  expect(await screen.findByText('No transactions yet. Add one or load sample data in Settings.')).toBeInTheDocument()
})

test('shows Loading transactions…', async () => {
  holdList = true
  open('/transactions')
  expect(await screen.findByText('Loading transactions…')).toBeInTheDocument()
})

test('shows the load error', async () => {
  listStatus = 500
  open('/transactions')
  expect(await screen.findByText("Couldn't load transactions. Try again.")).toBeInTheDocument()
})

test('Transactions is in the navigation and Add transaction opens the form', async () => {
  const user = userEvent.setup()
  open('/')
  await user.click(await screen.findByRole('link', { name: 'Transactions' }))
  await user.click(await screen.findByRole('link', { name: 'Add transaction' }))
  expect(await screen.findByLabelText('Amount (₹)')).toBeInTheDocument()
})

test('rupee formatting uses Indian grouping', () => {
  expect(formatRupees(12500000)).toBe('₹1,25,000.00')
  expect(formatSigned(50, 'income')).toBe('+₹0.50')
})
