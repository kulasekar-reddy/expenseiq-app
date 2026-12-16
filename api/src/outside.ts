// Settings a person fills in, and calls to services outside this app (mail, payments, AI, maps...).
// This is the only place that reads settings or leaves this computer.
//
//   const key = setting('MAIL_API_KEY')              // '' when the person left it empty
//   const answer = await call('POST', 'https://api.example.com/v1/send',
//     { body: {...}, headers: { Authorization: `Bearer ${key}` } })
//
// Every setting and every address must be listed in needs.json at the top of the repository.
// `call` throws `Unavailable` when there is no good answer: show a clear message, and keep the rest
// of the app working. It returns `unknown`: check every field you use.
import { readFileSync } from 'node:fs'

interface Needs {
  settings: { name: string; secret?: boolean; default?: string }[]
  hosts: { host: string }[]
}

export const needs: Needs = JSON.parse(
  readFileSync(new URL('../../needs.json', import.meta.url), 'utf8'),
)
const TIMEOUT_MS = 45_000
const testing = process.env.TEST_MODE === '1'
// In tests no real service is called: the test says what they answer, in order.
let scripted: unknown[] = []

export class Unavailable extends Error {}

/** For tests only: what `call` returns next, in order. When the answers run out, the service is
 * unavailable. */
export function script(answers: unknown[]): void {
  scripted = [...answers]
}

/** A setting from needs.json. In tests, one without a default has a made-up value. */
export function setting(name: string): string {
  const row = needs.settings.find((s) => s.name === name)
  if (!row) throw new Error(`${name} is not listed in needs.json`)
  if (testing) return row.default || 'test-value'
  return process.env[name] || row.default || ''
}

/** Call a service and return its JSON answer (or its text, when it isn't JSON). */
export async function call(
  method: string,
  url: string,
  options: { body?: unknown; headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<unknown> {
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:' || !needs.hosts.some((h) => h.host === hostname)) {
    throw new Error(`${hostname} is not listed in needs.json, or not https`)
  }
  if (testing) {
    if (scripted.length === 0) throw new Unavailable('no answer was set for this test')
    return scripted.shift()
  }
  let text: string
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'app/1.0', ...options.headers },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
    })
    if (!response.ok) throw new Unavailable(`${hostname} answered with error ${response.status}`)
    text = await response.text()
  } catch (error) {
    if (error instanceof Unavailable) throw error
    throw new Unavailable(`${hostname} did not answer`, { cause: error })
  }
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}
