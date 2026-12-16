import { useNavigate } from 'react-router'
import { TransactionForm, type TransactionDraft } from '@/components/TransactionForm'
import { Card, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { todayInIndia } from '@/lib/money'

export function AddTransactionPage() {
  const navigate = useNavigate()
  const initial: TransactionDraft = { type: 'expense', amount: '', category: '', date: todayInIndia(), note: '' }

  async function save(draft: TransactionDraft) {
    await api('/transactions', { method: 'POST', body: draft })
    navigate('/transactions', { state: { notice: 'Transaction saved.' } })
  }

  return (
    <>
      <PageHeader title="Add transaction" />
      <Card><TransactionForm initial={initial} onSave={save} /></Card>
    </>
  )
}
