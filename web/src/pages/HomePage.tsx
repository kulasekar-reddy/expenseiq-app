import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, EmptyState, ErrorMessage, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { iconSymbol } from '@/lib/categoryOptions'
import { dayLabel, formatRupees, formatSigned, todayInIndia } from '@/lib/money'
import type { TransactionRow } from './TransactionsPage'

interface CategorySpending {
  categoryId: string
  category: string
  categoryColor: string
  amountPaise: number
}

interface HomeSummary {
  incomePaise: number
  expensePaise: number
  balancePaise: number
  categories: CategorySpending[]
  recent: TransactionRow[]
  hasTransactions: boolean
}

function AddLink() {
  return (
    <Link to="/transactions/new"
      className="inline-flex min-h-12 items-center rounded-control bg-primary px-6 text-base font-medium text-on-primary hover:opacity-90">
      Add transaction
    </Link>
  )
}

function Total({ label, paise }: { label: string; paise: number }) {
  const text = paise < 0 ? `−${formatRupees(-paise)}` : formatRupees(paise)
  return (
    <div className="rounded-card border border-border bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{text}</p>
    </div>
  )
}

/** Why: bars alone would rely on colour, so the same figures also appear as a table with names and amounts. */
function SpendingChart({ categories }: { categories: CategorySpending[] }) {
  if (categories.length === 0) return <p className="text-sm text-muted">No spending this month.</p>
  const largest = Math.max(...categories.map((item) => item.amountPaise))
  return (
    <>
      <div aria-hidden="true" className="mb-4 space-y-2">
        {categories.map((item) => (
          <div key={item.categoryId} className="h-4 rounded-control bg-background">
            <div className="h-4 rounded-control"
              style={{ width: `${Math.max(2, (item.amountPaise / largest) * 100)}%`, backgroundColor: item.categoryColor }} />
          </div>
        ))}
      </div>
      <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Spending by category this month</caption>
        <thead>
          <tr className="text-left text-muted">
            <th scope="col" className="py-1 font-medium">Category</th>
            <th scope="col" className="py-1 text-right font-medium">Spent</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {categories.map((item) => (
            <tr key={item.categoryId}>
              <th scope="row" className="py-2 text-left font-normal">{item.category}</th>
              <td className="py-2 text-right">{formatRupees(item.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  )
}

function RecentList({ rows }: { rows: TransactionRow[] }) {
  const today = todayInIndia()
  return (
    <ul className="divide-y divide-border">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <span className="flex items-center gap-3">
            <span aria-hidden="true">{iconSymbol(row.categoryIcon)}</span>
            <span>
              <span className="font-medium">{row.category}</span>
              <span className="block text-sm text-muted">
                {dayLabel(row.date, today)}{row.note ? `, ${row.note}` : ''}
              </span>
            </span>
          </span>
          <span className={`font-medium ${row.type === 'income' ? 'text-primary' : 'text-text'}`}>
            {formatSigned(row.amountPaise, row.type)}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Summary({ summary }: { summary: HomeSummary }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Total label="Income" paise={summary.incomePaise} />
        <Total label="Expenses" paise={summary.expensePaise} />
        <Total label="Balance" paise={summary.balancePaise} />
      </div>
      <Card title="Spending by category"><SpendingChart categories={summary.categories} /></Card>
      <Card title="Latest transactions">
        <RecentList rows={summary.recent} />
        <Link to="/transactions" aria-label="See the full list" className="mt-3 inline-block text-sm font-medium text-primary underline">
          See all transactions
        </Link>
      </Card>
    </div>
  )
}

export function HomePage() {
  const [summary, setSummary] = useState<HomeSummary | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    setLoadFailed(false)
    api<HomeSummary>('/insights/home')
      .then((result) => { if (current) setSummary(result) })
      .catch(() => { if (current) setLoadFailed(true) })
    return () => { current = false }
  }, [attempt])
  const retry = useCallback(() => { setSummary(undefined); setAttempt((value) => value + 1) }, [])

  const header = <PageHeader title="Home" action={<AddLink />} />
  if (loadFailed) {
    return (
      <>
        {header}
        <ErrorMessage>Couldn't load Home. Try again.</ErrorMessage>
        <Button className="mt-4" onClick={retry}>Try again</Button>
      </>
    )
  }
  if (!summary) return <>{header}<p role="status">Loading this month…</p></>
  return (
    <>
      {header}
      {summary.hasTransactions
        ? <Summary summary={summary} />
        : <EmptyState title="No transactions this month yet. Add your first one." />}
    </>
  )
}
