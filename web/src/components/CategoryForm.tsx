import { useState, type FormEvent } from 'react'
import { Button, ErrorMessage, Field, SelectField } from '@/components/ui'
import { ApiError } from '@/lib/api'
import { colorChoices, ICON_OPTIONS } from '@/lib/categoryOptions'

export interface CategoryDraft {
  name: string
  type: 'expense' | 'income'
  icon: string
  color: string
}

interface Props {
  initial: CategoryDraft
  /** Edit mode keeps the type fixed, because a category cannot change type. */
  lockType?: boolean
  submitLabel: string
  onSubmit: (draft: CategoryDraft) => Promise<void>
  onCancel?: () => void
}

/** Why: adding and editing share one form, so the rules and words stay the same in both. */
export function CategoryForm({ initial, lockType = false, submitLabel, onSubmit, onCancel }: Props) {
  const [draft, setDraft] = useState(initial)
  const [nameError, setNameError] = useState('')
  const [failure, setFailure] = useState('')
  const [saving, setSaving] = useState(false)

  function change<K extends keyof CategoryDraft>(key: K, value: CategoryDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFailure('')
    const missing = draft.name.trim() ? '' : 'Enter a name.'
    setNameError(missing)
    if (missing) return
    setSaving(true)
    try {
      await onSubmit({ ...draft, name: draft.name.trim() })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Something went wrong. Try again.'
      if (error instanceof ApiError && error.status !== 503) setNameError(message)
      else setFailure(message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
      <Field label="Name" value={draft.name} error={nameError} maxLength={40}
        onChange={(event) => change('name', event.target.value)} />
      {!lockType && (
        <SelectField label="Used for" value={draft.type}
          onChange={(event) => change('type', event.target.value as CategoryDraft['type'])}>
          <option value="expense">Expenses</option>
          <option value="income">Income</option>
        </SelectField>
      )}
      <SelectField label="Icon" value={draft.icon} onChange={(event) => change('icon', event.target.value)}>
        {ICON_OPTIONS.map((option) => (
          <option key={option.key} value={option.key}>{`${option.symbol} ${option.label}`}</option>
        ))}
      </SelectField>
      <SelectField label="Colour" value={draft.color} onChange={(event) => change('color', event.target.value)}>
        {colorChoices(initial.color).map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </SelectField>
      {failure && <ErrorMessage>{failure}</ErrorMessage>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" className="w-full sm:w-auto" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
        {onCancel && <Button look="secondary" className="w-full sm:w-auto" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  )
}
