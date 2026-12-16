import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const MONTHLY = MONTHS.map((month, index) => ({ month, amountPaise: [100_000, 0, 0, 0, 250_000, 170_000][index] }))
const DAILY = [
  { date: '2026-12-14', amountPaise: 50_000 },
  { date: '2026-12-15', amountPaise: 0 },
  { date: '2026-12-16', amountPaise: 30_000 },
]

let urls: string[]
let monthlyAnswer: () => Response
let dailyAnswer: (url: string) => Response

beforeEach(() => {
  urls = []
  monthlyAnswer = () => json(200, MONTHLY)
  dailyAnswer = () => json(200, DAILY)
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url.startsWith('/api/insights/monthly')) return monthlyAnswer()
    if (url.startsWith('/api/insights/daily')) return dailyAnswer(url)
    if (url.startsWith('/api/insights/categories')) {
      return json(200, { from: '2026-12-01', to: '2026-12-31', totalPaise: 0, categories: [] })
    }
    return json(200, [])
  })
})
afterEach(() => vi.unstubAllGlobals())

function openInsights() {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T06:00:00Z') })
  render(<MemoryRouter initialEntries={['/insights']}><App /></MemoryRouter>)
  vi.useRealTimers()
}

async function applyRange(from: string, to: string) {
  const start = screen.getByLabelText('Start date')
  const end = screen.getByLabelText('End date')
  await userEvent.clear(start)
  await userEvent.type(start, from)
  await userEvent.clear(end)
  await userEvent.type(end, to)
  await userEvent.click(screen.getByRole('button', { name: 'Apply' }))
}

function figures(table: HTMLElement): string[] {
  return within(table).getAllByRole('row').slice(1).map((row) => row.textContent ?? '')
}

test('shows the six months oldest first as a table with zero for quiet months', async () => {
  openInsights()
  const table = await screen.findByRole('table', { name: 'Spending for each of the last six months' })
  expect(figures(table)).toEqual([
    'July 2026₹1,000.00', 'August 2026₹0.00', 'September 2026₹0.00', 'October 2026₹0.00',
    'November 2026₹2,500.00', 'December 2026₹1,700.00',
  ])
})

test('shows each day of the range, with zero for a day without spending', async () => {
  openInsights()
  const table = await screen.findByRole('table', { name: 'Spending for each day in the selected dates' })
  expect(figures(table)).toEqual(['14 Dec 2026₹500.00', 'Yesterday₹0.00', 'Today₹300.00'])
  expect(urls).toContain('/api/insights/daily?from=2026-12-01&to=2026-12-31')
})

test('a new range reloads the daily view only, and leaves the six months alone', async () => {
  openInsights()
  await screen.findByRole('table', { name: 'Spending for each of the last six months' })
  await applyRange('2026-12-14', '2026-12-16')
  await waitFor(() => expect(urls).toContain('/api/insights/daily?from=2026-12-14&to=2026-12-16'))
  expect(urls.filter((url) => url.startsWith('/api/insights/monthly'))).toHaveLength(1)
})

test('refuses a range longer than 366 days with a clear message and does not ask the API', async () => {
  openInsights()
  await screen.findByRole('table', { name: 'Spending for each of the last six months' })
  await applyRange('2025-01-01', '2026-01-02')
  expect(await screen.findByText('Pick a range of 366 days or fewer.')).toBeInTheDocument()
  expect(urls.filter((url) => url.startsWith('/api/insights/daily'))).toHaveLength(1)
})

test('shows the API message when it refuses the range', async () => {
  dailyAnswer = () => json(400, { detail:'Pick a range of 366 days or fewer.' })
  openInsights()
  expect(await screen.findByText('Pick a range of 366 days or fewer.')).toBeInTheDocument()
})

test('says so when the trend cannot be loaded', async () => {
  monthlyAnswer = () => json(500, {})
  dailyAnswer = () => json(500, {})
  openInsights()
  expect(await screen.findByText("Couldn't load monthly spending. Try again.")).toBeInTheDocument()
  expect(await screen.findByText("Couldn't load daily spending. Try again.")).toBeInTheDocument()
})

test('says so when there is nothing to show', async () => {
  dailyAnswer = () => json(200, [])
  openInsights()
  expect(await screen.findByText('No spending to show.')).toBeInTheDocument()
})
