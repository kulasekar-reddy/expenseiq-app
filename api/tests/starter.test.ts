// What every feature relies on: the databases, the clock and outside services.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import { describe, expect, test } from 'vitest'
import { count, forget, read, save } from '../src/cache.ts'
import { isoDay, moveTo, today } from '../src/clock.ts'
import { call, needs, script, setting, Unavailable } from '../src/outside.ts'

const SRC = fileURLToPath(new URL('../src', import.meta.url))

function filesWith(pattern: RegExp, except: string[]): string[] {
  return readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !except.includes(f))
    .filter((f) => pattern.test(readFileSync(join(SRC, f), 'utf8')))
}

describe('databases', () => {
  for (const turn of ['first', 'second']) {
    test(`each test starts with empty ones (${turn})`, async () => {
      const things = mongoose.connection.collection('things')
      expect(await things.countDocuments()).toBe(0)
      expect(await read('thing')).toBeUndefined()
      await things.insertOne({ turn })
      await save('thing', { turn }, 60)
      expect(await read('thing')).toEqual({ turn })
    })
  }

  test('saved values can be forgotten by group, and uses counted', async () => {
    await save('totals:may', 1, 60)
    await save('other', 2, 60)
    await forget('totals:')
    expect([await read('totals:may'), await read('other')]).toEqual([undefined, 2])
    expect([await count('chat', 60), await count('chat', 60)]).toEqual([1, 2])
  })

  test('only db.ts and cache.ts connect', () => {
    expect(filesWith(/mongoose\.connect\(|createClient\(/, ['db.ts', 'cache.ts'])).toEqual([])
  })
})

describe('clock', () => {
  test('it can be moved and put back', () => {
    moveTo('2030-01-31')
    expect(today()).toBe('2030-01-31')
    moveTo(null)
    expect(today()).toBe(isoDay(new Date()))
  })

  test('the app asks only its own clock', () => {
    // Anything else can't be tested for a date that has passed: use clock.ts. Mongoose's own
    // timestamps use the real clock too.
    expect(filesWith(/new Date\(\)|Date\.now\(|timestamps: true/, ['clock.ts'])).toEqual([])
  })
})

describe('outside services', () => {
  test('a test says what they answer', async () => {
    needs.hosts.push({ host: 'api.example.com' })
    script([{ sent: true }])
    expect(await call('POST', 'https://api.example.com/send')).toEqual({ sent: true })
    await expect(call('POST', 'https://api.example.com/send')).rejects.toThrow(Unavailable)
    needs.hosts.pop()
  })

  test('what is not listed in needs.json is refused', async () => {
    expect(() => setting('NOT_LISTED')).toThrow(/needs\.json/)
    await expect(call('GET', 'https://not-listed.example.com')).rejects.toThrow(/needs\.json/)
  })

  test('only outside.ts reads settings or calls services', () => {
    // Otherwise the person is never asked for it, and it can't be tested.
    const own = ['outside.ts', 'app.ts', 'db.ts', 'cache.ts']
    expect(filesWith(/process\.env|\bfetch\(|from '(axios|got|node:https?)'/, own)).toEqual([])
  })
})
