import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, ErrorMessage, Field, SelectField } from '@/components/ui'
import { api, ApiError } from '@/lib/api'

export type TransactionType = 'expense' | 'income'

export interface Category {
  id: string
  name: string
  type: TransactionType | 'both'
}

export interface TransactionDraft {
  type: TransactionType
  amount: string
  category: string
  date: string
  note: string
}

export type FieldErrors = Partial<Record<keyof TransactionDraft, string>>

/** Why: expenses offer expense categories and Others; income offers income categories and Others. */
export function categoriesFor(categories: Category[], type: TransactionType): Category[] {
  return categories.filter((category) => category.type === type || category.type === 'both')
}

/** Why: a refusal that names a field is shown beside it; anything else is shown above the buttons. */
export function explainFailure(error: unknown): { fields: FieldErrors; general: string } {
  if (error instanceof ApiError && error.field) {
    return { fields: { [error.field]: error.message }, general: '' }
  }
  const general = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
  return { fields: {}, general }
}

interface TransactionFormProps {
  initial: TransactionDraft
  /** Sends the draft to the API; a refusal is thrown and shown on the form. */
  onSave: (draft: TransactionDraft) => Promise<void>
}

/** Why: adding and editing show the same fields and refusals, so one form serves both pages. */
export function TransactionForm({ initial, onSave }: TransactionFormProps) {
  const navigate = useNavigate()
  const [categories, setCategories] = useState<Category[]>([])
  const [draft, setDraft] = useState<TransactionDraft>(initial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [general, setGeneral] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api<Category[]>('/categories').then(setCategories).catch(() => setGeneral("Couldn't load categories. Try again."))
  }, [])

  function change<K extends keyof TransactionDraft>(key: K, value: TransactionDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setErrors({})
    setGeneral('')
    setSaving(true)
    try {
      await onSave(draft)
    } catch (error) {
      const failure = explainFailure(error)
      setErrors(failure.fields)
      setGeneral(failure.general)
      setSaving(false)
    }
  }

  return (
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
  )
}
