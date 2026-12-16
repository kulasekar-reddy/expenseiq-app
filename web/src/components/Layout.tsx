import { NavLink, Outlet, useNavigate } from 'react-router'
import { useSession } from '@/lib/session'
import { Button } from './ui'

// One entry per page a person can open from anywhere.
const links = [
  { to: '/', label: 'Home' },
  { to: '/transactions', label: 'Transactions' },
  { to: '/insights', label: 'Insights' },
  { to: '/chat', label: 'Chat' },
  { to: '/categories', label: 'Categories' },
  { to: '/settings', label: 'Settings' },
]

export function Layout() {
  const { signOut } = useSession()
  const navigate = useNavigate()

  /** Why: the person must always end on the login page, even if the API call fails. */
  async function logOut() {
    await signOut().catch(() => undefined)
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3">
          <span className="text-lg font-semibold">ExpenseIQ</span>
          <Button look="secondary" className="order-last ml-auto min-h-10" onClick={() => void logOut()}>
            Log out
          </Button>
          <nav aria-label="Main" className="flex flex-wrap gap-1">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  `rounded-control px-3 py-2 text-sm font-medium ${
                    isActive ? 'bg-primary text-on-primary underline underline-offset-4' : 'text-muted hover:text-text'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
