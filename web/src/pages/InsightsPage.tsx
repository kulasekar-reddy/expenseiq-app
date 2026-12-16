import { useCallback, useEffect, useState } from 'react'
import { Button, Card, EmptyState, ErrorMessage, Field, PageHeader } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { DailyCard, MonthlyCard } from '@/components/TrendCards'
import { daysInRange, dayLabel, formatRupees, monthRange, todayInIndia } from '@/lib/money'
import type { TransactionRow } from './TransactionsPage'

interface CategoryBreakdown {
  categoryId: string
  category: string
  categoryColor: string
  amountPaise: number
  sharePercent: number
  count: number
  averagePaise: number
}

interface RangeBreakdown {
  from: string
  to: string
  totalPaise: number
  categories: CategoryBreakdown[]
}

interface DateRange {
  from: string
  to: string
}

const ORDER_MESSAGE = 'Pick a start date that is before the end date.'
const LENGTH_MESSAGE = 'Pick a range of 366 days or fewer.'
const MAX_RANGE_DAYS = 366
const MINIMUM_LOADING_MS = 150
const LOAD_MESSAGE = "Couldn't load insights. Try again."

/** Why: bars alone would rely on colour, so each bar sits above the same figures as text. */
function CategoryBars({ categories }: { categories: CategoryBreakdown[] }) {
  return (
    <div aria-hidden="true" className="mb-4 space-y-2">
      {categories.map((item) => (
        <div key={item.categoryId} className="h-4 rounded-control bg-background">
          <div className="h-4 rounded-control"
            style={{ width: `${Math.max(2, item.sharePercent)}%`, backgroundColor: item.categoryColor }} />
        </div>
      ))}
    </div>
  )
}

function CategoryTable({ categories, selectedId, onSelect }:
  { categories: CategoryBreakdown[]; selectedId?: string; onSelect: (item: CategoryBreakdown) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Spending by category for the selected dates</caption>
        <thead>
          <tr className="text-left text-muted">
            <th scope="col" className="py-1 font-medium">Category</th>
            <th scope="col" className="py-1 text-right font-medium">Total</th>
            <th scope="col" className="py-1 text-right font-medium">Share</th>
            <th scope="col" className="py-1 text-right font-medium">Transactions</th>
            <th scope="col" className="py-1 text-right font-medium">Average</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {categories.map((item) => (
            <tr key={item.categoryId} onClick={() => onSelect(item)}
              className={`cursor-pointer ${item.categoryId === selectedId ? 'bg-background' : ''}`}>
              <th scope="row" className="py-2 text-left font-normal">
                <button type="button" aria-pressed={item.categoryId === selectedId}
                  className="min-h-10 text-left font-medium text-primary underline">
                  {item.category}
                </button>
              </th>
              <td className="py-2 text-right">{formatRupees(item.amountPaise)}</td>
              <td className="py-2 text-right">{item.sharePercent}%</td>
              <td className="py-2 text-right">{item.count}</td>
              <td className="py-2 text-right">{formatRupees(item.averagePaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Why: the list behind a category reuses the transactions list, narrowed to expenses, the category and the range. */
function CategoryTransactions({ item, range }: { item: CategoryBreakdown; range: DateRange }) {
  const [rows, setRows] = useState<TransactionRow[] | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    setRows(undefined)
    setFailed(false)
    const query = `type=expense&categoryId=${encodeURIComponent(item.categoryId)}&from=${range.from}&to=${range.to}`
    api<TransactionRow[]>(`/transactions?${query}`)
      .then((result) => { if (current) setRows(result) })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [item.categoryId, range.from, range.to])

  const today = todayInIndia()
  return (
    <Card title={`${item.category} transactions`}>
      {failed && <ErrorMessage>Couldn't load transactions. Try again.</ErrorMessage>}
      {!failed && !rows && <p role="status">Loading transactions…</p>}
      {rows && (
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                <span className="font-medium">{dayLabel(row.date, today)}</span>
                {row.note && <span className="block text-sm text-muted">{row.note}</span>}
              </span>
              <span className="font-medium">−{formatRupees(row.amountPaise)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function Results({ data, range }: { data: RangeBreakdown; range: DateRange }) {
  const [selected, setSelected] = useState<CategoryBreakdown | undefined>(undefined)
  const chosen = data.categories.find((item) => item.categoryId === selected?.categoryId)
  return (
    <div className="space-y-4">
      <Card title="Spending by category">
        <p className="mb-4 text-sm text-muted">Total spending: <span className="font-medium text-text">{formatRupees(data.totalPaise)}</span></p>
        <CategoryBars categories={data.categories} />
        <CategoryTable categories={data.categories} selectedId={chosen?.categoryId} onSelect={setSelected} />
      </Card>
      {chosen && <CategoryTransactions item={chosen} range={range} />}
    </div>
  )
}

interface RangeFormProps {
  from: string
  to: string
  error?: string
  onFrom: (value: string) => void
  onTo: (value: string) => void
  onApply: () => void
}

function RangeForm({ from, to, error, onFrom, onTo, onApply }: RangeFormProps) {
  return (
    <form className="mb-6 space-y-3" onSubmit={(event) => { event.preventDefault(); onApply() }}>
      <div className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <Field label="Start date" type="date" value={from} onChange={(event) => onFrom(event.target.value)} />
        <Field label="End date" type="date" value={to} onChange={(event) => onTo(event.target.value)} />
        <Button type="submit">Apply</Button>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </form>
  )
}

export function InsightsPage() {
  const initial = monthRange(todayInIndia())
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [range, setRange] = useState<DateRange>(initial)
  const [rangeError, setRangeError] = useState<string | undefined>(undefined)
  const [data, setData] = useState<RangeBreakdown | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    setLoadFailed(false)
    setData(undefined)
    // Why: an instant answer would flash "Loading insights…" for a single frame; keep it readable.
    const minimumLoading = new Promise((resolve) => setTimeout(resolve, MINIMUM_LOADING_MS))
    api<RangeBreakdown>(`/insights/categories?from=${range.from}&to=${range.to}`)
      .then(async (result) => { await minimumLoading; if (current) setData(result) })
      .catch((error: unknown) => {
        if (!current) return
        if (error instanceof ApiError && error.status === 400) setRangeError(error.message)
        else setLoadFailed(true)
      })
    return () => { current = false }
  }, [range, attempt])

  /** Why: a start after the end is refused before asking the API, with the same sentence the API uses. */
  const apply = useCallback(() => {
    if (!from || !to || from > to) { setRangeError(ORDER_MESSAGE); return }
    if (daysInRange(from, to) > MAX_RANGE_DAYS) { setRangeError(LENGTH_MESSAGE); return }
    setRangeError(undefined)
    setRange({ from, to })
  }, [from, to])

  const form = <RangeForm from={from} to={to} error={rangeError} onFrom={setFrom} onTo={setTo} onApply={apply} />
  const header = <PageHeader title="Insights" />
  if (loadFailed) {
    return (
      <>
        {header}{form}
        <ErrorMessage>{LOAD_MESSAGE}</ErrorMessage>
        <Button className="mt-4" onClick={() => setAttempt((value) => value + 1)}>Try again</Button>
      </>
    )
  }
  let body = <p role="status">Loading insights…</p>
  if (data) {
    body = data.categories.length === 0
      ? <EmptyState title="No spending in this date range." />
      : <Results data={data} range={range} />
  }
  return (
    <>
      {header}{form}{rangeError && !data ? null : body}
      <div className="mt-4 space-y-4">
        <MonthlyCard />
        <DailyCard from={range.from} to={range.to} today={todayInIndia()} />
      </div>
    </>
  )
}
