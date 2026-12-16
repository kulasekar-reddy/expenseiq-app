import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Button, Card, EmptyState, ErrorMessage, Field, PageHeader } from '@/components/ui'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { api, ApiError } from '@/lib/api'
import { iconSymbol } from '@/lib/categoryOptions'
import { dayLabel, formatSigned, todayInIndia } from '@/lib/money'

export interface TransactionRow {
  id: string
  type: 'expense' | 'income'
  amountPaise: number
  categoryId: string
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

function TransactionItem({ row, onDelete }: { row: TransactionRow; onDelete: (row: TransactionRow) => void }) {
  const sign = row.type === 'income' ? 'text-primary' : 'text-text'
  const summaryId = `transaction-${row.id}`
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span id={summaryId} className="flex items-center gap-3">
        <span aria-hidden="true">{iconSymbol(row.categoryIcon)}</span>
        <span>
          <span className="font-medium">{row.category}</span>
          {row.note && <span className="block text-sm text-muted">{row.note}</span>}
        </span>
      </span>
      <span className="flex items-center gap-3">
        <span className={`font-medium ${sign}`}>{formatSigned(row.amountPaise, row.type)}</span>
        <Link to={`/transactions/${row.id}/edit`} aria-describedby={summaryId}
          className="inline-flex min-h-10 items-center rounded-control border border-border bg-surface px-4 text-sm font-medium hover:bg-background">
          Edit
        </Link>
        <Button look="secondary" aria-describedby={summaryId} onClick={() => onDelete(row)}>Delete</Button>
      </span>
    </li>
  )
}

function TransactionList({ rows, onDelete }: { rows: TransactionRow[]; onDelete: (row: TransactionRow) => void }) {
  const today = todayInIndia()
  return (
    <div className="space-y-4">
      {groupByDay(rows).map((group) => (
        <Card key={group.day}>
          <h2 className="mb-2 text-base font-semibold">{dayLabel(group.day, today)}</h2>
          <ul className="divide-y divide-border">
            {group.rows.map((row) => <TransactionItem key={row.id} row={row} onDelete={onDelete} />)}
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

type TypeFilter = 'all' | 'expense' | 'income'

const FILTER_CHOICES: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expenses' },
  { value: 'income', label: 'Income' },
]

/** Why: the search text goes in the query string, and the API ignores a missing type, so "All" sends none. */
function listPath(search: string, type: TypeFilter): string {
  const params = new URLSearchParams()
  if (search.trim()) params.set('search', search.trim())
  if (type !== 'all') params.set('type', type)
  const text = params.toString()
  return text ? `/transactions?${text}` : '/transactions'
}

interface FilterBarProps {
  search: string
  type: TypeFilter
  onSearch: (search: string) => void
  onType: (type: TypeFilter) => void
}

function FilterBar({ search, type, onSearch, onType }: FilterBarProps) {
  return (
    <div className="mb-4 space-y-3">
      <Field label="Search by note or category" type="search" value={search}
        onChange={(event) => onSearch(event.target.value)} />
      <div role="group" aria-label="Filter by type" className="flex flex-wrap gap-2">
        {FILTER_CHOICES.map((choice) => {
          const current = choice.value === type
          return (
            <Button key={choice.value} look="secondary" aria-pressed={current}
              className={current ? 'bg-accent! text-text! font-semibold' : ''}
              onClick={() => onType(choice.value)}>
              {choice.label}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

export function TransactionsPage() {
  const [rows, setRows] = useState<TransactionRow[] | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [search, setSearch] = useState('')
  const [type, setType] = useState<TypeFilter>('all')
  const [attempt, setAttempt] = useState(0)
  const arrivedNotice = (useLocation().state as { notice?: string } | null)?.notice
  const [deletedNotice, setDeletedNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<TransactionRow | undefined>(undefined)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const notice = deletedNotice || arrivedNotice
  const filtering = search.trim() !== '' || type !== 'all'

  useEffect(() => {
    let current = true
    setLoadFailed(false)
    api<TransactionRow[]>(listPath(search, type))
      .then((result) => { if (current) setRows(result) })
      .catch(() => { if (current) setLoadFailed(true) })
    return () => { current = false }
  }, [search, type, attempt])
  const load = useCallback(() => setAttempt((value) => value + 1), [])
  const closeDialog = useCallback(() => setPendingDelete(undefined), [])

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    setDeleteError('')
    try {
      await api(`/transactions/${encodeURIComponent(pendingDelete.id)}`, { method: 'DELETE' })
      setDeletedNotice('Transaction deleted.')
      load()
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : "Couldn't delete the transaction. Try again.")
    }
    setDeleting(false)
    setPendingDelete(undefined)
  }

  const header = <PageHeader title="Transactions" action={<AddLink />} />
  if (loadFailed) {
    return (
      <>
        {header}
        <ErrorMessage>Couldn't load transactions. Try again.</ErrorMessage>
        <Button className="mt-4" onClick={load}>Try again</Button>
      </>
    )
  }
  if (!rows) return <>{header}<p role="status">Loading transactions…</p></>
  return (
    <>
      {header}
      {notice && !deleteError && (
        <p role="status" className="mb-4 rounded-control border border-border bg-surface p-3 text-sm">{notice}</p>
      )}
      {deleteError && <div className="mb-4"><ErrorMessage>{deleteError}</ErrorMessage></div>}
      {(rows.length > 0 || filtering) && (
        <FilterBar search={search} type={type} onSearch={setSearch} onType={setType} />
      )}
      {rows.length > 0 && <TransactionList rows={rows} onDelete={setPendingDelete} />}
      {pendingDelete && (
        <ConfirmDialog title="Delete transaction?" actionLabel="Delete transaction" busy={deleting}
          message={`${pendingDelete.category}, ${formatSigned(pendingDelete.amountPaise, pendingDelete.type)}. This can't be undone.`}
          onConfirm={() => void confirmDelete()} onCancel={closeDialog} />
      )}
      {rows.length === 0 && filtering && <EmptyState title="Nothing matches your search." />}
      {rows.length === 0 && !filtering && (
        <EmptyState title="No transactions yet. Add one or load sample data in Settings." />
      )}
    </>
  )
}
