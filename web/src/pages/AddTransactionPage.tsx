import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, Card, ErrorMessage, Field, PageHeader, SelectField } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { todayInIndia } from '@/lib/money'

type TransactionType = 'expense' | 'income'

interface Category {
  id: string
  name: string
  type: TransactionType | 'both'
}

interface Draft {
  type: TransactionType
  amount: string
  category: string
  date: string
  note: string
}

type FieldErrors = Partial<Record<keyof Draft, string>>

/** Why: expenses offer expense categories and Others; income offers income categories and Others. */
function categoriesFor(categories: Category[], type: TransactionType): Category[] {
  return categories.filter((category) => category.type === type || category.type === 'both')
}

/** Why: a refusal that names a field is shown beside it; anything else is shown above the buttons. */
function explainFailure(error: unknown): { fields: FieldErrors; general: string } {
  if (error instanceof ApiError && error.field) {
    return { fields: { [error.field]: error.message }, general: '' }
  }
  const general = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
  return { fields: {}, general }
}

export function AddTransactionPage() {
  const navigate = useNavigate()
  const [categories, setCategories] = useState<Category[]>([])
  const [draft, setDraft] = useState<Draft>(
    () => ({ type: 'expense', amount: '', category: '', date: todayInIndia(), note: '' }),
  )
  const [errors, setErrors] = useState<FieldErrors>({})
  const [general, setGeneral] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api<Category[]>('/categories').then(setCategories).catch(() => setGeneral("Couldn't load categories. Try again."))
  }, [])

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setErrors({})
    setGeneral('')
    setSaving(true)
    try {
      await api('/transactions', { method: 'POST', body: draft })
      navigate('/transactions', { state: { saved: true } })
    } catch (error) {
      const failure = explainFailure(error)
      setErrors(failure.fields)
      setGeneral(failure.general)
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title="Add transaction" />
      <Card>
        <form noValidate onSubmit={(event) => void submit(event)} className="max-w-md space-y-4">
          <SelectField label="Type" value={draft.type}
            onChange={(event) => setDraft((current) => ({ ...current, type: event.target.value as TransactionType, category: '' }))}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </SelectField>
          <Field autoFocus label="Amount (₹)" inputMode="decimal" value={draft.amount} error={errors.amount}
            onChange={(event) => change('amount', event.target.value)} />
          <SelectField label="Category" value={draft.category} error={errors.category}
            onChange={(event) => change('category', event.target.value)}>
            <option value="">Choose a category</option>
            {categoriesFor(categories, draft.type).map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </SelectField>
          <Field label="Date" type="date" value={draft.date} error={errors.date}
            onChange={(event) => change('date', event.target.value)} />
          <Field label="Note (optional)" value={draft.note} error={errors.note} maxLength={200}
            onChange={(event) => change('note', event.target.value)} />
          {general && <ErrorMessage>{general}</ErrorMessage>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" className="w-full sm:w-auto" disabled={saving}>
              {saving ? 'Saving…' : 'Save transaction'}
            </Button>
            <Button look="secondary" className="w-full sm:w-auto" onClick={() => navigate(-1)}>Cancel</Button>
          </div>
        </form>
      </Card>
    </>
  )
}
