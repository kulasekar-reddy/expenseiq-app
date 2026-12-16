import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../App'

interface Row { id: string; name: string; type: string; icon: string; color: string; isBuiltIn: boolean }

const READY_MADE: Row[] = [
  ...['Food & Dining', 'Shopping', 'Transport', 'Entertainment', 'Bills & Utilities', 'Health', 'Travel',
    'Groceries', 'Subscriptions'].map((name, index) => ({
    id: `b${index}`, name, type: 'expense', icon: 'tag', color: '#1F7A6B', isBuiltIn: true,
  })),
  { id: 'b9', name: 'Salary', type: 'income', icon: 'wallet', color: '#1F7A6B', isBuiltIn: true },
  { id: 'b10', name: 'Other Income', type: 'income', icon: 'coins', color: '#1F7A6B', isBuiltIn: true },
  { id: 'b11', name: 'Others', type: 'both', icon: 'tag', color: '#475569', isBuiltIn: true },
]

let own: Row[]
let loadStatus: number
let holdLoad: boolean
let petCount: number
let calls: Array<{ url: string; method: string; body: unknown }>

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

beforeEach(() => {
  own = []
  loadStatus = 200
  holdLoad = false
  petCount = 12
  calls = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ url, method, body })
    if (url === '/api/auth/me') return json(200, { username: 'admin' })
    if (url === '/api/categories' && method === 'GET') {
      if (holdLoad) return new Promise<Response>(() => undefined)
      return loadStatus === 200 ? json(200, [...READY_MADE, ...own]) : json(500, { detail: 'x' })
    }
    if (url.endsWith('/impact')) return json(200, { transactionCount: petCount })
    if (method === 'DELETE') {
      own = own.filter((item) => !url.endsWith(item.id))
      return json(200, { movedCount: petCount })
    }
    return answerWrite(url, method, body as Record<string, string>)
  })
})
afterEach(() => vi.unstubAllGlobals())

function answerWrite(url: string, method: string, body: Record<string, string>): Response {
  const taken = (name: string, type?: string) =>
    [...READY_MADE, ...own].some((row) => row.name.toLowerCase() === name.toLowerCase() &&
      (row.type === 'both' || row.type === (type ?? row.type)))
  if (method === 'POST') {
    if (taken(body.name ?? '', body.type)) return json(409, { detail: 'A category with this name already exists.' })
    own.push({ id: `o${own.length}`, isBuiltIn: false, name: body.name ?? '', type: body.type ?? '', icon: body.icon ?? '', color: body.color ?? '' })
    return json(201, {})
  }
  const row = own.find((item) => url.endsWith(item.id))
  Object.assign(row ?? {}, body)
  return json(200, {})
}

function open() {
  render(<MemoryRouter initialEntries={['/categories']}><App /></MemoryRouter>)
}

/** The add form stays closed until the person asks for it. */
async function openAddForm() {
  await userEvent.click(await screen.findByRole('button', { name: 'Add category' }))
}

async function addPets(type = 'Expenses') {
  await openAddForm()
  await userEvent.type(await screen.findByLabelText('Name'), 'Pets')
  await userEvent.selectOptions(screen.getByLabelText('Used for'), type)
  await userEvent.selectOptions(screen.getByLabelText('Icon'), 'paw')
  await userEvent.selectOptions(screen.getByLabelText('Colour'), 'Purple')
  await userEvent.click(screen.getByRole('button', { name: 'Add category' }))
}

test('is reachable from the menu', async () => {
  open()
  expect(await screen.findByRole('link', { name: 'Categories' })).toHaveAttribute('href', '/categories')
})

test('lists every ready-made category and offers no Delete', async () => {
  open()
  const readyMade = within((await screen.findByRole('heading', { name: 'Ready-made' })).closest('section') as HTMLElement)
  for (const row of READY_MADE) expect(readyMade.getByText(row.name)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  expect(screen.queryByText(/delete/i, { selector: 'button' })).not.toBeInTheDocument()
})

test('shows "Loading categories…" while loading', async () => {
  holdLoad = true
  open()
  expect(await screen.findByText('Loading categories…')).toBeInTheDocument()
})

test('shows the empty message when there are no own categories', async () => {
  open()
  expect(await screen.findByText("You haven't added any categories yet.")).toBeInTheDocument()
})

test('shows an error with Try again when loading fails', async () => {
  loadStatus = 500
  open()
  expect(await screen.findByText("Couldn't load categories. Try again.")).toBeInTheDocument()
  loadStatus = 200
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('heading', { name: 'Ready-made' })).toBeInTheDocument()
})

test('adding Pets shows it with "Category saved."', async () => {
  open()
  await addPets()
  expect(await screen.findByText('Category saved.')).toBeInTheDocument()
  expect(calls.find((call) => call.method === 'POST')?.body).toEqual(
    { name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF' })
  const mine = within((await screen.findByRole('heading', { name: 'Your categories' })).closest('section') as HTMLElement)
  expect(mine.getByText('Pets')).toBeInTheDocument()
})

test('an empty name is refused with "Enter a name." and nothing is sent', async () => {
  open()
  await openAddForm()
  await userEvent.type(await screen.findByLabelText('Name'), '   ')
  await userEvent.click(screen.getByRole('button', { name: 'Add category' }))
  expect(screen.getByText('Enter a name.')).toBeInTheDocument()
  expect(calls.some((call) => call.method === 'POST')).toBe(false)
})

test('a duplicate name shows the API message and adds no second one', async () => {
  own.push({ id: 'o0', name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF', isBuiltIn: false })
  open()
  await openAddForm()
  await userEvent.type(await screen.findByLabelText('Name'), 'pets')
  await userEvent.click(screen.getByRole('button', { name: 'Add category' }))
  expect(await screen.findByText('A category with this name already exists.')).toBeInTheDocument()
  expect(own).toHaveLength(1)
})

test('an income category named Pets is saved beside the expense one', async () => {
  own.push({ id: 'o0', name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF', isBuiltIn: false })
  open()
  await addPets('Income')
  expect(await screen.findByText('Category saved.')).toBeInTheDocument()
  expect(own.map((row) => row.type)).toEqual(['expense', 'income'])
})

function addOwnPets() {
  own.push({ id: 'o0', name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF', isBuiltIn: false })
}

test('Delete opens a box with the real count and deletes nothing yet', async () => {
  addOwnPets()
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Pets' }))
  const box = within(await screen.findByRole('dialog'))
  expect(box.getByText('12 transactions will move to Others.')).toBeInTheDocument()
  expect(box.getByRole('button', { name: 'Delete category' })).toBeInTheDocument()
  expect(box.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
})

test('Delete category removes Pets and says 12 transactions moved to Others', async () => {
  addOwnPets()
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Pets' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Delete category' }))
  expect(await screen.findByText('Category deleted. 12 transactions moved to Others.')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.queryByText('Pets')).not.toBeInTheDocument()
})

test('a category with 0 transactions says 0 will move and can be deleted', async () => {
  petCount = 0
  addOwnPets()
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Pets' }))
  expect(await screen.findByText('0 transactions will move to Others.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Delete category' }))
  expect(await screen.findByText('Category deleted. 0 transactions moved to Others.')).toBeInTheDocument()
})

test('Cancel and Escape close the box and keep the category', async () => {
  addOwnPets()
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Delete Pets' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Delete Pets' }))
  await screen.findByRole('dialog')
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByText('Pets')).toBeInTheDocument()
  expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
})

test('editing name, icon and colour shows the new values and "Category saved."', async () => {
  own.push({ id: 'o0', name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF', isBuiltIn: false })
  open()
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Pets' }))
  const name = screen.getByLabelText('Name')
  await userEvent.clear(name)
  await userEvent.type(name, 'Pet care')
  await userEvent.selectOptions(screen.getByLabelText('Icon'), 'heart')
  await userEvent.selectOptions(screen.getByLabelText('Colour'), 'Red')
  await userEvent.click(screen.getByRole('button', { name: 'Save category' }))
  expect(await screen.findByText('Category saved.')).toBeInTheDocument()
  expect(await screen.findByText('Pet care')).toBeInTheDocument()
  expect(own[0]).toMatchObject({ name: 'Pet care', icon: 'heart', color: '#B91C1C' })
})
