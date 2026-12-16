import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { Button, ErrorMessage, Field } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { useSession } from '@/lib/session'

/** Why: the same words as the API, so an empty field never needs a round trip to explain. */
function emptyFieldMessages(username: string, password: string): { username?: string; password?: string } {
  return {
    username: username.trim() ? undefined : 'Enter your username.',
    password: password ? undefined : 'Enter your password.',
  }
}

export function LoginPage() {
  const { username: signedIn, signIn } = useSession()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({})
  const [failure, setFailure] = useState('')
  const [checking, setChecking] = useState(false)

  if (signedIn) return <Navigate to="/" replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFailure('')
    const problems = emptyFieldMessages(username, password)
    setFieldErrors(problems)
    if (problems.username || problems.password) return
    setChecking(true)
    try {
      await signIn(username.trim(), password)
      navigate('/', { replace: true })
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : 'Something went wrong. Try again.')
    } finally {
      setChecking(false)
    }
  }

  return (
    <main className="mx-auto max-w-sm px-4 py-8">
      <h1 className="text-2xl font-semibold">ExpenseIQ</h1>
      <p className="mt-1 text-muted">Track income and expenses in rupees.</p>
      <p className="mt-4 rounded-control border border-border bg-surface p-3 text-sm">
        <strong>Note:</strong> Demo sign-in: username <strong>admin</strong>, password{' '}
        <strong>admin</strong>. For demo use only.
      </p>
      <form noValidate onSubmit={submit} className="mt-4 space-y-4 rounded-card border border-border bg-surface p-5">
        <Field label="Username" autoComplete="username" value={username}
          error={fieldErrors.username} onChange={(e) => setUsername(e.target.value)} />
        <Field label="Password" type="password" autoComplete="current-password" value={password}
          error={fieldErrors.password} onChange={(e) => setPassword(e.target.value)} />
        {failure && <ErrorMessage>{failure}</ErrorMessage>}
        <Button type="submit" className="w-full" disabled={checking}>
          {checking ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </main>
  )
}
