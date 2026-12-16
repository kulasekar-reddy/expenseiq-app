import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

const SUMMARY = {
  incomePaise: 8_000_000,
  expensePaise: 170_000,
  balancePaise: 7_830_000,
  hasTransactions: true,
  categories: [
    { categoryId: 'c3', category: 'Transport', categoryColor: '#1D4ED8', amountPaise: 120_000 },
    { categoryId: 'c1', category: 'Food & Dining', categoryColor: '#C2410C', amountPaise: 50_000 },
  ],
  recent: [1, 2, 3, 4, 5].map((n) => ({
    id: `t${n}`, type: 'expense', amountPaise: 10_000 * n, categoryId: 'c1', category: 'Food & Dining',
    categoryColor: '#C2410C', categoryIcon: 'utensils', date: '2026-12-10', note: `note ${n}`,
  })),
}

let homeAnswer: () => Promise<Response>

beforeEach(() => {
  homeAnswer = async () => json(200, SUMMARY)
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url === '/api/insights/home') return homeAnswer()
    return json(200, [])
  })
})
afterEach(() => vi.unstubAllGlobals())

function openHome() {
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
}

test('shows income, expenses and balance', async () => {
  openHome()
  expect(await screen.findByText('₹80,000.00')).toBeInTheDocument()
  expect(screen.getByText('₹1,700.00')).toBeInTheDocument()
  expect(screen.getByText('₹78,300.00')).toBeInTheDocument()
})

test('shows the chart as a table with each category name and amount', async () => {
  openHome()
  const table = await screen.findByRole('table', { name: 'Spending by category this month' })
  expect(within(table).getByRole('row', { name: /Transport ₹1,200\.00/ })).toBeInTheDocument()
  expect(within(table).getByRole('row', { name: /Food & Dining ₹500\.00/ })).toBeInTheDocument()
})

test('lists the latest transactions', async () => {
  openHome()
  expect(await screen.findByText(/note 5/)).toBeInTheDocument()
  expect(screen.getAllByText('Food & Dining').length).toBeGreaterThanOrEqual(5)
})

test('Add transaction opens the add form', async () => {
  openHome()
  await userEvent.click(await screen.findByRole('link', { name: 'Add transaction' }))
  expect(await screen.findByRole('heading', { name: /add transaction/i })).toBeInTheDocument()
})

test('shows the empty message when this month has no transactions', async () => {
  homeAnswer = async () => json(200, { ...SUMMARY, hasTransactions: false, recent: [], categories: [] })
  openHome()
  expect(await screen.findByText('No transactions this month yet. Add your first one.')).toBeInTheDocument()
})

test('shows loading while waiting', async () => {
  homeAnswer = () => new Promise<Response>(() => undefined)
  openHome()
  expect(await screen.findByText('Loading this month…')).toBeInTheDocument()
})

test('shows an error with Try again, and recovers', async () => {
  homeAnswer = async () => json(500, { detail: 'x' })
  openHome()
  expect(await screen.findByText("Couldn't load Home. Try again.")).toBeInTheDocument()
  homeAnswer = async () => json(200, SUMMARY)
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(screen.getByText('₹78,300.00')).toBeInTheDocument())
})
