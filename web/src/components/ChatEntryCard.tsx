import { useEffect, useRef, useState } from 'react'
import { categoriesFor, explainFailure, type Category, type FieldErrors, type TransactionDraft } from '@/components/TransactionForm'
import { Button, ErrorMessage, Field, SelectField } from '@/components/ui'
import { api } from '@/lib/api'
import { formatRupees } from '@/lib/money'

/** An entry chat understood, as the API proposes it. `categoryId` is what the form's category list uses. */
export interface ProposedEntry {
  type: 'expense' | 'income'
  amount: string
  categoryId: string
  category: string
  date: string
  note: string
}

interface SavedTransaction {
  amountPaise: number
  category: string
}

interface ChatEntryCardProps {
  entry: ProposedEntry
  /** Called when the person cancels, so chat can drop the card. */
  onDiscard: () => void
}

/** Why: amounts come as rupees text, and the card shows them like everywhere else (₹500.00). */
function rupeesText(amount: string): string {
  const parsed = Number(amount)
  return Number.isFinite(parsed) ? formatRupees(Math.round(parsed * 100)) : `₹${amount}`
}

function draftOf(entry: ProposedEntry): TransactionDraft {
  return { type: entry.type, amount: entry.amount, category: entry.categoryId, date: entry.date, note: entry.note }
}

/** Why: nothing is stored from chat until the person agrees, so this card is the only place a save starts. */
export function ChatEntryCard({ entry, onDiscard }: ChatEntryCardProps) {
  const [draft, setDraft] = useState<TransactionDraft>(draftOf(entry))
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState<SavedTransaction | undefined>()
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [general, setGeneral] = useState('')
  const [categories, setCategories] = useState<Category[]>([])
  // A second click arrives before React has disabled the button, so the guard lives in a ref.
  const saveStarted = useRef(false)

  useEffect(() => {
    if (!editing || categories.length > 0) return
    api<Category[]>('/categories').then(setCategories).catch(() => setGeneral("Couldn't load categories. Try again."))
  }, [editing, categories.length])

  async function save() {
    if (saveStarted.current) return
    saveStarted.current = true
    setSaving(true)
    setErrors({})
    setGeneral('')
    try {
      setSaved(await api<SavedTransaction>('/transactions', { method: 'POST', body: draft }))
    } catch (error) {
      const failure = explainFailure(error)
      setErrors(failure.fields)
      setGeneral(failure.general)
      saveStarted.current = false
      setSaving(false)
    }
  }

  if (saved) {
    return (
      <p role="status" className="rounded-card border border-text bg-accent p-4 text-text">
        Saved: {formatRupees(saved.amountPaise)} in {saved.category}.
      </p>
    )
  }

  const change = <K extends keyof TransactionDraft>(key: K, value: TransactionDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }))

  return (
    <section aria-label="Proposed entry" className="space-y-3 rounded-card border border-text bg-accent p-4 text-text">
      <p className="font-semibold">Here is what I understood. Nothing is saved yet.</p>
      {editing ? (
        <EditFields draft={draft} errors={errors} categories={categories} change={change}
          changeType={(type) => setDraft((current) => ({ ...current, type, category: '' }))} />
      ) : (
        <ProposalDetails entry={entry} />
      )}
      {general && <ErrorMessage>{general}</ErrorMessage>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="w-full sm:w-auto" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        {!editing && <Button look="secondary" className="w-full sm:w-auto" disabled={saving} onClick={() => setEditing(true)}>Edit</Button>}
        <Button look="secondary" className="w-full sm:w-auto" disabled={saving} onClick={onDiscard}>Cancel</Button>
      </div>
    </section>
  )
}

function ProposalDetails({ entry }: { entry: ProposedEntry }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      <dt className="font-medium">Type</dt>
      <dd>{entry.type === 'income' ? 'Income' : 'Expense'}</dd>
      <dt className="font-medium">Amount</dt>
      <dd className="text-xl font-semibold">{rupeesText(entry.amount)}</dd>
      <dt className="font-medium">Category</dt>
      <dd>{entry.category}</dd>
      <dt className="font-medium">Date</dt>
      <dd>{entry.date}</dd>
      <dt className="font-medium">Note</dt>
      <dd>{entry.note || '—'}</dd>
    </dl>
  )
}

interface EditFieldsProps {
  draft: TransactionDraft
  errors: FieldErrors
  categories: Category[]
  change: <K extends keyof TransactionDraft>(key: K, value: TransactionDraft[K]) => void
  changeType: (type: TransactionDraft['type']) => void
}

function EditFields({ draft, errors, categories, change, changeType }: EditFieldsProps) {
  return (
    <div className="space-y-3">
      <SelectField label="Type" value={draft.type} onChange={(event) => changeType(event.target.value as TransactionDraft['type'])}>
        <option value="expense">Expense</option>
        <option value="income">Income</option>
      </SelectField>
      <Field label="Amount (₹)" inputMode="decimal" value={draft.amount} error={errors.amount}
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
    </div>
  )
}
