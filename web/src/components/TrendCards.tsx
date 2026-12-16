import { useEffect, useState } from 'react'
import { Card, EmptyState, ErrorMessage } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { dayLabel, formatRupees, monthLabel } from '@/lib/money'

interface TrendPoint {
  key: string
  label: string
  amountPaise: number
}

type Loaded = { points: TrendPoint[] } | { error: string } | undefined

/** Why: both trend cards load the same way, so loading, failure and cleanup live in one place. */
function useTrend<Row>(path: string, toPoints: (rows: Row[]) => TrendPoint[], failure: string): Loaded {
  const [state, setState] = useState<Loaded>(undefined)
  useEffect(() => {
    let current = true
    setState(undefined)
    api<Row[]>(path)
      .then((rows) => { if (current) setState({ points: toPoints(rows) }) })
      .catch((error: unknown) => {
        if (!current) return
        setState({ error: error instanceof ApiError && error.status === 400 ? error.message : failure })
      })
    return () => { current = false }
    // toPoints and failure are constants per card, so the path alone decides when to reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path])
  return state
}

/** Why: bars alone would rely on height and colour, so the same figures follow as a table. */
function TrendBars({ points, caption, firstHeading }: { points: TrendPoint[]; caption: string; firstHeading: string }) {
  const highest = Math.max(1, ...points.map((point) => point.amountPaise))
  return (
    <div className="space-y-4">
      <div aria-hidden="true" className="flex h-32 items-end gap-px">
        {points.map((point) => (
          <div key={point.key} className="flex h-full flex-1 items-end">
            <div className="w-full rounded-t-control bg-primary"
              style={{ height: `${point.amountPaise === 0 ? 0 : Math.max(2, (point.amountPaise / highest) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="text-left text-muted">
              <th scope="col" className="py-1 font-medium">{firstHeading}</th>
              <th scope="col" className="py-1 text-right font-medium">Spending</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {points.map((point) => (
              <tr key={point.key}>
                <th scope="row" className="py-2 text-left font-normal">{point.label}</th>
                <td className="py-2 text-right">{formatRupees(point.amountPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

interface TrendCardProps {
  title: string
  state: Loaded
  loadingText: string
  caption: string
  firstHeading: string
}

function TrendCard({ title, state, loadingText, caption, firstHeading }: TrendCardProps) {
  let body = <p role="status">{loadingText}</p>
  if (state && 'error' in state) body = <ErrorMessage>{state.error}</ErrorMessage>
  else if (state && state.points.length === 0) body = <EmptyState title="No spending to show." />
  else if (state) body = <TrendBars points={state.points} caption={caption} firstHeading={firstHeading} />
  return <Card title={title}>{body}</Card>
}

const monthPoints = (rows: Array<{ month: string; amountPaise: number }>): TrendPoint[] =>
  rows.map((row) => ({ key: row.month, label: monthLabel(row.month), amountPaise: row.amountPaise }))

/** Why: the six months do not depend on the chosen dates, so this card loads once and ignores the range. */
export function MonthlyCard() {
  const state = useTrend('/insights/monthly', monthPoints, "Couldn't load monthly spending. Try again.")
  return (
    <TrendCard title="Spending by month (last six months)" state={state} loadingText="Loading monthly spending…"
      caption="Spending for each of the last six months" firstHeading="Month" />
  )
}

/** Why: the daily view follows the applied range, so it reloads whenever that range changes. */
export function DailyCard({ from, to, today }: { from: string; to: string; today: string }) {
  const toPoints = (rows: Array<{ date: string; amountPaise: number }>): TrendPoint[] =>
    rows.map((row) => ({ key: row.date, label: dayLabel(row.date, today), amountPaise: row.amountPaise }))
  const state = useTrend(`/insights/daily?from=${from}&to=${to}`, toPoints,
    "Couldn't load daily spending. Try again.")
  return (
    <TrendCard title="Daily spending" state={state} loadingText="Loading daily spending…"
      caption="Spending for each day in the selected dates" firstHeading="Day" />
  )
}
