import request from 'supertest'
import { describe, expect, test } from 'vitest'
import { app } from './setup.ts'

interface Item {
  id: string
  name: string
  type: string
  icon: string
  color: string
  isBuiltIn: boolean
}

async function signIn(): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin' })
  return String(response.headers['set-cookie']?.[0]).split(';')[0] ?? ''
}

async function list(cookie: string): Promise<Item[]> {
  return (await request(app).get('/api/categories').set('Cookie', cookie)).body as Item[]
}

function add(cookie: string, body: Record<string, unknown>) {
  return request(app).post('/api/categories').set('Cookie', cookie).send(body)
}

const pets = { name: 'Pets', type: 'expense', icon: 'paw', color: '#8A4FFF' }

describe('ready-made categories', () => {
  test('lists the nine expense categories', async () => {
    const items = await list(await signIn())
    const names = items.filter((item) => item.type === 'expense').map((item) => item.name)
    expect(names).toEqual([
      'Food & Dining', 'Shopping', 'Transport', 'Entertainment', 'Bills & Utilities',
      'Health', 'Travel', 'Groceries', 'Subscriptions',
    ])
  })

  test('lists Salary, Other Income and Others (both types)', async () => {
    const items = await list(await signIn())
    expect(items.filter((item) => item.type === 'income').map((item) => item.name)).toEqual(['Salary', 'Other Income'])
    expect(items.filter((item) => item.type === 'both').map((item) => item.name)).toEqual(['Others'])
    expect(items.every((item) => item.isBuiltIn)).toBe(true)
  })

  test('deleting one is refused with 403', async () => {
    const cookie = await signIn()
    const salary = (await list(cookie)).find((item) => item.name === 'Salary')
    const response = await request(app).delete(`/api/categories/${salary?.id}`).set('Cookie', cookie)
    expect(response.status).toBe(403)
  })

  test('editing one is refused with 403', async () => {
    const cookie = await signIn()
    const food = (await list(cookie)).find((item) => item.name === 'Food & Dining')
    const response = await request(app)
      .patch(`/api/categories/${food?.id}`).set('Cookie', cookie).send({ name: 'Eating' })
    expect(response.status).toBe(403)
    expect((await list(cookie)).some((item) => item.name === 'Food & Dining')).toBe(true)
  })

  test('the routes need a session', async () => {
    expect((await request(app).get('/api/categories')).status).toBe(401)
    expect((await request(app).post('/api/categories').send(pets)).status).toBe(401)
  })
})

describe('adding', () => {
  test('Pets with an icon and colour is saved and listed', async () => {
    const cookie = await signIn()
    const response = await add(cookie, pets)
    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({ name: 'Pets', icon: 'paw', color: '#8A4FFF', type: 'expense', isBuiltIn: false })
    expect((await list(cookie)).filter((item) => item.name === 'Pets')).toHaveLength(1)
  })

  test.each([[''], ['   ']])('the name %j is refused with "Enter a name."', async (name) => {
    const response = await add(await signIn(), { ...pets, name })
    expect(response.status).toBe(400)
    expect(response.body).toEqual({ detail: 'Enter a name.' })
  })

  test('a missing name is refused with "Enter a name."', async () => {
    const response = await add(await signIn(), { type: 'expense', icon: 'paw', color: '#8A4FFF' })
    expect(response.body).toEqual({ detail: 'Enter a name.' })
  })

  test.each([['pets'], ['PETS '], ['Pets']])('the same-type name %j is a duplicate', async (name) => {
    const cookie = await signIn()
    await add(cookie, pets)
    const response = await add(cookie, { ...pets, name })
    expect(response.status).toBe(409)
    expect(response.body).toEqual({ detail: 'A category with this name already exists.' })
    expect((await list(cookie)).filter((item) => item.name.toLowerCase() === 'pets')).toHaveLength(1)
  })

  test('an income category named Pets is allowed beside the expense one', async () => {
    const cookie = await signIn()
    await add(cookie, pets)
    const response = await add(cookie, { ...pets, type: 'income' })
    expect(response.status).toBe(201)
  })

  test.each([['Others', 'expense'], ['others', 'income'], ['food & dining', 'expense']])(
    'the ready-made name %s is a duplicate for %s', async (name, type) => {
      const response = await add(await signIn(), { ...pets, name, type })
      expect(response.status).toBe(409)
    })

  test('a ready-made expense name may be used for income', async () => {
    expect((await add(await signIn(), { ...pets, name: 'Health', type: 'income' })).status).toBe(201)
  })

  test.each([
    [{ icon: 'not-an-icon' }],
    [{ color: 'purple' }],
    [{ color: '#12345' }],
    [{ type: 'both' }],
  ])('bad details %j are refused', async (bad) => {
    const response = await add(await signIn(), { ...pets, ...bad })
    expect(response.status).toBe(400)
  })

  test('another person never sees it, and it counts only for its owner', async () => {
    const cookie = await signIn()
    const created = (await add(cookie, pets)).body as Item
    const { Category } = await import('../src/categories/model.ts')
    await Category.updateOne({ _id: created.id }, { ownerId: 'someone-else' })
    expect((await list(cookie)).some((item) => item.name === 'Pets')).toBe(false)
    const response = await request(app)
      .patch(`/api/categories/${created.id}`).set('Cookie', cookie).send({ name: 'Mine' })
    expect(response.status).toBe(404)
  })
})

describe('editing', () => {
  test('name, icon and colour change', async () => {
    const cookie = await signIn()
    const created = (await add(cookie, pets)).body as Item
    const response = await request(app)
      .patch(`/api/categories/${created.id}`).set('Cookie', cookie)
      .send({ name: 'Pet care', icon: 'heart', color: '#112233' })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ name: 'Pet care', icon: 'heart', color: '#112233', type: 'expense' })
    expect((await list(cookie)).some((item) => item.name === 'Pet care')).toBe(true)
  })

  test('keeping its own name while changing the colour is allowed', async () => {
    const cookie = await signIn()
    const created = (await add(cookie, pets)).body as Item
    const response = await request(app)
      .patch(`/api/categories/${created.id}`).set('Cookie', cookie).send({ name: 'pets', color: '#112233' })
    expect(response.status).toBe(200)
  })

  test('an empty name and a duplicate name are refused', async () => {
    const cookie = await signIn()
    const created = (await add(cookie, pets)).body as Item
    await add(cookie, { ...pets, name: 'Gifts' })
    const patch = (body: object) =>
      request(app).patch(`/api/categories/${created.id}`).set('Cookie', cookie).send(body)
    expect((await patch({ name: '  ' })).body).toEqual({ detail: 'Enter a name.' })
    const duplicate = await patch({ name: 'gifts' })
    expect(duplicate.status).toBe(409)
    expect(duplicate.body).toEqual({ detail: 'A category with this name already exists.' })
  })

  test.each([['not-an-id'], ['64b7f0f0f0f0f0f0f0f0f0f0']])('an unknown id %s gives 404', async (id) => {
    const response = await request(app).patch(`/api/categories/${id}`).set('Cookie', await signIn()).send({})
    expect(response.status).toBe(404)
  })

})

async function addPetTransactions(cookie: string, categoryId: string, count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    const response = await request(app).post('/api/transactions').set('Cookie', cookie)
      .send({ type: 'expense', amount: '10', category: categoryId, date: '2020-01-01', note: `n${index}` })
    expect(response.status).toBe(201)
  }
}

describe('deleting', () => {
  test('impact counts the transactions that will move (12 for Pets, 0 when empty)', async () => {
    const cookie = await signIn()
    const created = (await add(cookie, pets)).body as Item
    const impact = () => request(app).get(`/api/categories/${created.id}/impact`).set('Cookie', cookie)
    expect((await impact()).body).toEqual({ transactionCount: 0 })
    await addPetTransactions(cookie, created.id, 12)
    expect((await impact()).body).toEqual({ transactionCount: 12 })
  })

  test('removes the category and moves its 12 transactions to Others', async () => {
    const cookie = await signIn()
    const created = (await add(cookie, pets)).body as Item
    await addPetTransactions(cookie, created.id, 12)
    const response = await request(app).delete(`/api/categories/${created.id}`).set('Cookie', cookie)
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ movedCount: 12 })
    const items = await list(cookie)
    expect(items.some((item) => item.name === 'Pets')).toBe(false)
    const rows = (await request(app).get('/api/transactions').set('Cookie', cookie)).body as Array<{ category: string }>
    expect(rows).toHaveLength(12)
    expect(rows.every((row) => row.category === 'Others')).toBe(true)
  })

  test('a category with no transactions is deleted and moves 0', async () => {
    const cookie = await signIn()
    const created = (await add(cookie, pets)).body as Item
    const response = await request(app).delete(`/api/categories/${created.id}`).set('Cookie', cookie)
    expect(response.body).toEqual({ movedCount: 0 })
    expect((await list(cookie)).some((item) => item.name === 'Pets')).toBe(false)
  })

  test('a ready-made category is refused with 403 for impact and delete, and nothing changes', async () => {
    const cookie = await signIn()
    const food = (await list(cookie)).find((item) => item.name === 'Food & Dining')
    expect((await request(app).get(`/api/categories/${food?.id}/impact`).set('Cookie', cookie)).status).toBe(403)
    expect((await request(app).delete(`/api/categories/${food?.id}`).set('Cookie', cookie)).status).toBe(403)
    expect((await list(cookie)).some((item) => item.name === 'Food & Dining')).toBe(true)
  })

  test('an unknown id gives 404', async () => {
    const response = await request(app).delete('/api/categories/not-an-id').set('Cookie', await signIn())
    expect(response.status).toBe(404)
  })
})
