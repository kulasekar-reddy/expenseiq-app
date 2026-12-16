export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

/** Call the API: `await api<Thing[]>('/things')`, `await api('/things', { method: 'POST', body: thing })`. */
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: options.method ?? 'GET',
    headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const data = response.status === 204 ? undefined : await response.json().catch(() => undefined)
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | undefined)?.detail
    throw new ApiError(response.status, typeof detail === 'string' ? detail : 'Something went wrong. Try again.')
  }
  return data as T
}
