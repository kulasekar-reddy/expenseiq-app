import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'

type Reply = { status: number; body?: unknown }
let signedIn = false
let loginReply: Reply | undefined
let release: (() => void) | undefined

function reply({ status, body }: Reply): Response {
  return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status })
}

beforeEach(() => {
  signedIn = false
  loginReply = undefined
  release = undefined
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/me') {
      return reply(signedIn ? { status: 200, body: { username: 'admin' } } : { status: 401, body: { detail: 'x' } })
    }
    if (url === '/api/auth/login') {
      if (release === undefined) await Promise.resolve()
      else await new Promise<void>((resolve) => (release = resolve))
      if (loginReply?.status === 200) signedIn = true
      return reply(loginReply ?? { status: 401, body: { detail: 'Wrong username or password.' } })
    }
    if (url === '/api/auth/logout') {
      signedIn = false
      return reply({ status: 204 })
    }
    return reply({ status: 404 })
  })
})
afterEach(() => vi.unstubAllGlobals())

function open(path: string) {
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
}

test('login page shows the demo details and a demo-only note', async () => {
  open('/login')
  expect(await screen.findByText(/For demo use only/)).toBeInTheDocument()
  expect(screen.getAllByText('admin')).toHaveLength(2)
})

test.each(['/', '/insights', '/transactions'])('signed out, %s opens the login page', async (path) => {
  open(path)
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()
})

test('admin / admin opens Home', async () => {
  loginReply = { status: 200, body: { username: 'admin' } }
  open('/login')
  await userEvent.type(await screen.findByLabelText('Username'), 'admin')
  await userEvent.type(screen.getByLabelText('Password'), 'admin')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
})

test('wrong details stay on the login page with a message', async () => {
  open('/login')
  await userEvent.type(await screen.findByLabelText('Username'), 'admin')
  await userEvent.type(screen.getByLabelText('Password'), 'wrong123')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText('Wrong username or password.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
})

test('empty fields are refused with a message', async () => {
  open('/login')
  await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
  expect(screen.getByText('Enter your username.')).toBeInTheDocument()
  expect(screen.getByText('Enter your password.')).toBeInTheDocument()
})

test('the button says "Signing in…" while the check runs', async () => {
  loginReply = { status: 200, body: { username: 'admin' } }
  release = () => undefined
  open('/login')
  await userEvent.type(await screen.findByLabelText('Username'), 'admin')
  await userEvent.type(screen.getByLabelText('Password'), 'admin')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('button', { name: 'Signing in…' })).toBeDisabled()
  release?.()
  await screen.findByRole('button', { name: 'Log out' })
})

test('the sign-in service being down is shown', async () => {
  loginReply = { status: 503, body: { detail: "Sign-in needs Redis, which isn't running." } }
  open('/login')
  await userEvent.type(await screen.findByLabelText('Username'), 'admin')
  await userEvent.type(screen.getByLabelText('Password'), 'admin')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText("Sign-in needs Redis, which isn't running.")).toBeInTheDocument()
})

test('a signed-in person stays on the page after a refresh', async () => {
  signedIn = true
  open('/')
  expect(await screen.findByRole('button', { name: 'Log out' })).toBeInTheDocument()
})

test('the current menu item is underlined and announced as current', async () => {
  signedIn = true
  open('/')
  const link = await screen.findByRole('link', { name: 'Home' })
  expect(link).toHaveClass('underline')
  expect(link).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('link', { name: 'Chat' })).not.toHaveAttribute('aria-current')
})

test('Log out returns to the login page, and pages stay closed', async () => {
  signedIn = true
  open('/')
  await userEvent.click(await screen.findByRole('button', { name: 'Log out' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument())
})
