import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from './api'

interface SessionValue {
  /** undefined while we ask the API, null when signed out. */
  username: string | null | undefined
  signIn: (username: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionValue | undefined>(undefined)

/** Why: one place knows who is signed in, so a refresh keeps the person signed in (R3). */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [username, setUsername] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    api<{ username: string }>('/auth/me')
      .then((me) => setUsername(me.username))
      .catch(() => setUsername(null))
  }, [])

  const signIn = useCallback(async (name: string, password: string) => {
    const me = await api<{ username: string }>('/auth/login', {
      method: 'POST',
      body: { username: name, password },
    })
    setUsername(me.username)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } finally {
      setUsername(null)
    }
  }, [])

  const value = useMemo(() => ({ username, signIn, signOut }), [username, signIn, signOut])
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession needs a SessionProvider')
  return value
}
