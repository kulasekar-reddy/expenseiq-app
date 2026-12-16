import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Button, Card, EmptyState, ErrorMessage, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { iconSymbol } from '@/lib/categoryOptions'
import { dayLabel, formatSigned, todayInIndia } from '@/lib/money'

export interface TransactionRow {
  id: string
  type: 'expense' | 'income'
  amountPaise: number
  category: string
  categoryColor: string
  categoryIcon: string
  date: string
  note: string
}

/** Why: the API answers newest day first, so grouping keeps that order. */
function groupByDay(rows: TransactionRow[]): Array<{ day: string; rows: TransactionRow[] }> {
  const groups: Array<{ day: string; rows: TransactionRow[] }> = []
  for (const row of rows) {
    const last = groups[groups.length - 1]
    if (last && last.day === row.date) last.rows.push(row)
    else groups.push({ day: row.date, rows: [row] })
  }
  return groups
}

function TransactionItem({ row }: { row: TransactionRow }) {
  const sign = row.type === 'income' ? 'text-primary' : 'text-text'
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <span className="flex items-center gap-3">
        <span aria-hidden="true">{iconSymbol(row.categoryIcon)}</span>
        <span>
          <span className="font-medium">{row.category}</span>
          {row.note && <span className="block text-sm text-muted">{row.note}</span>}
        </span>
      </span>
      <span className={`font-medium ${sign}`}>{formatSigned(row.amountPaise, row.type)}</span>
    </li>
  )
}

function TransactionList({ rows }: { rows: TransactionRow[] }) {
  const today = todayInIndia()
  return (
    <div className="space-y-4">
      {groupByDay(rows).map((group) => (
        <Card key={group.day}>
          <h2 className="mb-2 text-base font-semibold">{dayLabel(group.day, today)}</h2>
          <ul className="divide-y divide-border">
            {group.rows.map((row) => <TransactionItem key={row.id} row={row} />)}
          </ul>
        </Card>
      ))}
    </div>
  )
}

function AddLink() {
  return (
    <Link to="/transactions/new"
      className="inline-flex min-h-10 items-center rounded-control bg-primary px-4 text-sm font-medium text-on-primary hover:opacity-90">
      Add transaction
    </Link>
  )
}

export function TransactionsPage() {
  const [rows, setRows] = useState<TransactionRow[] | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const saved = (useLocation().state as { saved?: boolean } | null)?.saved === true

  const load = useCallback(async () => {
    setLoadFailed(false)
    try {
      setRows(await api<TransactionRow[]>('/transactions'))
    } catch {
      setLoadFailed(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const header = <PageHeader title="Transactions" action={<AddLink />} />
  if (loadFailed) {
    return (
      <>
        {header}
        <ErrorMessage>Couldn't load transactions. Try again.</ErrorMessage>
        <Button className="mt-4" onClick={() => void load()}>Try again</Button>
      </>
    )
  }
  if (!rows) return <>{header}<p role="status">Loading transactions…</p></>
  return (
    <>
      {header}
      {saved && (
        <p role="status" className="mb-4 rounded-control border border-border bg-surface p-3 text-sm">
          <strong>Saved</strong> <span>Transaction saved.</span>
        </p>
      )}
      {rows.length === 0
        ? <EmptyState title="No transactions yet. Add one or load sample data in Settings." />
        : <TransactionList rows={rows} />}
    </>
  )
}
