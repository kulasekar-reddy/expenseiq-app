import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { TransactionForm, type TransactionDraft } from '@/components/TransactionForm'
import { Card, ErrorMessage, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'
import type { TransactionRow } from './TransactionsPage'

type Loaded = { state: 'loading' } | { state: 'missing' } | { state: 'failed' } | { state: 'ready'; draft: TransactionDraft }

/** Why: the form must open filled with what is stored, in the units the form uses (rupees text and a category id). */
function draftOf(row: TransactionRow): TransactionDraft {
  return {
    type: row.type,
    amount: (row.amountPaise / 100).toFixed(2),
    category: row.categoryId,
    date: row.date,
    note: row.note,
  }
}

export function EditTransactionPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })

  useEffect(() => {
    let current = true
    api<TransactionRow[]>('/transactions')
      .then((rows) => {
        const row = rows.find((item) => item.id === id)
        if (current) setLoaded(row ? { state: 'ready', draft: draftOf(row) } : { state: 'missing' })
      })
      .catch(() => { if (current) setLoaded({ state: 'failed' }) })
    return () => { current = false }
  }, [id])

  async function save(draft: TransactionDraft) {
    await api(`/transactions/${encodeURIComponent(id)}`, { method: 'PATCH', body: draft })
    navigate('/transactions', { state: { notice: 'Transaction saved.' } })
  }

  return (
    <>
      <PageHeader title="Edit transaction" />
      {loaded.state === 'loading' && <p role="status">Loading transaction…</p>}
      {loaded.state === 'missing' && <ErrorMessage>Transaction not found.</ErrorMessage>}
      {loaded.state === 'failed' && <ErrorMessage>Couldn't load the transaction. Try again.</ErrorMessage>}
      {loaded.state === 'ready' && <Card><TransactionForm initial={loaded.draft} onSave={save} /></Card>}
    </>
  )
}
