import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

const FOOD_ID = 'c1'
const BREAKDOWN = {
  from: '2026-12-01',
  to: '2026-12-31',
  totalPaise: 100_000,
  categories: [
    { categoryId: FOOD_ID, category: 'Food & Dining', categoryColor: '#C2410C', amountPaise: 80_000, sharePercent: 80, count: 2, averagePaise: 40_000 },
    { categoryId: 'c2', category: 'Transport', categoryColor: '#1D4ED8', amountPaise: 20_000, sharePercent: 20, count: 1, averagePaise: 20_000 },
  ],
}
const FOOD_ROWS = [50_000, 30_000].map((amountPaise, index) => ({
  id: `t${index}`, type: 'expense', amountPaise, categoryId: FOOD_ID, category: 'Food & Dining',
  categoryColor: '#C2410C', categoryIcon: 'utensils', date: '2026-12-10', note: `meal ${index}`,
}))

const CATEGORY_TABLE = { name: 'Spending by category for the selected dates' }

let urls: string[]
let breakdownAnswer: (url: string) => Promise<Response>

beforeEach(() => {
  urls = []
  breakdownAnswer = async () => json(200, BREAKDOWN)
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url.startsWith('/api/insights/categories')) return breakdownAnswer(url)
    if (url.startsWith('/api/transactions?')) return json(200, FOOD_ROWS)
    return json(200, [])
  })
})
afterEach(() => vi.unstubAllGlobals())

function openInsights() {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T06:00:00Z') })
  render(<MemoryRouter initialEntries={['/insights']}><App /></MemoryRouter>)
  vi.useRealTimers()
}

test('is reachable from the navigation', async () => {
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
  await userEvent.click(await screen.findByRole('link', { name: 'Insights' }))
  expect(await screen.findByRole('heading', { name: 'Insights' })).toBeInTheDocument()
})

test('shows Loading insights… first, then opens on the current month', async () => {
  openInsights()
  expect(await screen.findByText('Loading insights…')).toBeInTheDocument()
  await screen.findByRole('table', CATEGORY_TABLE)
  expect(screen.getByLabelText('Start date')).toHaveValue('2026-12-01')
  expect(screen.getByLabelText('End date')).toHaveValue('2026-12-31')
  expect(urls).toContain('/api/insights/categories?from=2026-12-01&to=2026-12-31')
})

test('shows total, share, count and average as bars and as a table', async () => {
  openInsights()
  const row = (await screen.findByRole('button', { name: 'Food & Dining' })).closest('tr') as HTMLElement
  expect(within(row).getByText('₹800.00')).toBeInTheDocument()
  expect(within(row).getByText('80%')).toBeInTheDocument()
  expect(within(row).getByText('2')).toBeInTheDocument()
  expect(within(row).getByText('₹400.00')).toBeInTheDocument()
  const transport = screen.getByRole('button', { name: 'Transport' }).closest('tr') as HTMLElement
  expect(within(transport).getAllByText('₹200.00')).toHaveLength(2)
  expect(within(transport).getByText('20%')).toBeInTheDocument()
})

test('applies a typed range', async () => {
  openInsights()
  await screen.findByRole('table', CATEGORY_TABLE)
  const start = screen.getByLabelText('Start date')
  const end = screen.getByLabelText('End date')
  await userEvent.clear(start)
  await userEvent.type(start, '2026-11-01')
  await userEvent.clear(end)
  await userEvent.type(end, '2026-11-30')
  await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
  await waitFor(() => expect(urls).toContain('/api/insights/categories?from=2026-11-01&to=2026-11-30'))
})

test('lists the transactions behind a clicked category below the table', async () => {
  openInsights()
  await userEvent.click(await screen.findByRole('button', { name: 'Food & Dining' }))
  expect(await screen.findByText('meal 0')).toBeInTheDocument()
  expect(screen.getByText('−₹500.00')).toBeInTheDocument()
  expect(screen.getByText('−₹300.00')).toBeInTheDocument()
  expect(urls).toContain(`/api/transactions?type=expense&categoryId=${FOOD_ID}&from=2026-12-01&to=2026-12-31`)
})

test('refuses a start date after the end date', async () => {
  openInsights()
  await screen.findByRole('table', CATEGORY_TABLE)
  const start = screen.getByLabelText('Start date')
  const end = screen.getByLabelText('End date')
  await userEvent.clear(start)
  await userEvent.type(start, '2026-12-20')
  await userEvent.clear(end)
  await userEvent.type(end, '2026-12-10')
  await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
  expect(await screen.findByText('Pick a start date that is before the end date.')).toBeInTheDocument()
  expect(urls.filter((url) => url.startsWith('/api/insights/categories'))).toHaveLength(1)
})

test('says so when the range has no spending', async () => {
  breakdownAnswer = async () => json(200, { ...BREAKDOWN, totalPaise: 0, categories: [] })
  openInsights()
  expect(await screen.findByText('No spending in this date range.')).toBeInTheDocument()
})

test('says so when insights cannot be loaded, and Try again loads them', async () => {
  breakdownAnswer = async () => json(500, {})
  openInsights()
  expect(await screen.findByText("Couldn't load insights. Try again.")).toBeInTheDocument()
  breakdownAnswer = async () => json(200, BREAKDOWN)
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('table', CATEGORY_TABLE)).toBeInTheDocument()
})
