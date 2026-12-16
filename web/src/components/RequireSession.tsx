import { Navigate, Outlet } from 'react-router'
import { useSession } from '@/lib/session'

/** Why: every page behind it is shown only to a signed-in person (R5). */
export function RequireSession() {
  const { username } = useSession()
  if (username === undefined) return <p role="status" className="p-8 text-muted">Loading…</p>
  if (username === null) return <Navigate to="/login" replace />
  return <Outlet />
}
