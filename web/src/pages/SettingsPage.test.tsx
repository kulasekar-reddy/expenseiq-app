import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

let calls: Array<{ url: string; method: string; body: unknown }>
let failing: boolean
let hold: boolean

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

beforeEach(() => {
  calls = []
  failing = false
  hold = false
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url.startsWith('/api/demo/')) {
      if (hold) return new Promise<Response>(() => undefined)
      return failing ? json(500, { detail: 'x' }) : json(200, { ok: true })
    }
    return json(200, [])
  })
})

afterEach(() => vi.unstubAllGlobals())

function open() {
  render(<MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>)
}

const demoCalls = () => calls.filter((call) => call.url.startsWith('/api/demo/'))

test('Settings is in the navigation', async () => {
  open()
  expect(await screen.findByRole('link', { name: 'Settings' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy()
})

test('Load sample data shows the success message', async () => {
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Load sample data' }))
  expect(await screen.findByText('Sample data added.')).toBeTruthy()
  expect(demoCalls()).toEqual([{ url: '/api/demo/sample', method: 'POST', body: undefined }])
})

test('the button reads Working… while loading', async () => {
  hold = true
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Load sample data' }))
  expect(await screen.findByRole('button', { name: 'Working…' })).toBeTruthy()
})

test('Clear all data opens a box and removes nothing yet; Cancel keeps everything', async () => {
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Clear all data' }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(demoCalls()).toEqual([])
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(demoCalls()).toEqual([])
})

test('confirming clears everything and shows the message', async () => {
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Clear all data' }))
  const box = screen.getByRole('dialog')
  await userEvent.click(box.querySelector('button.bg-danger') as HTMLElement)
  expect(await screen.findByText('All data cleared.')).toBeTruthy()
  expect(demoCalls()).toEqual([{ url: '/api/demo/clear', method: 'POST', body: { confirm: true } }])
})

test('a failing action shows the error message', async () => {
  failing = true
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Load sample data' }))
  expect(await screen.findByText("Couldn't do that. Try again.")).toBeTruthy()
})
