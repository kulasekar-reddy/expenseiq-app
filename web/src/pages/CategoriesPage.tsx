import { useCallback, useEffect, useState } from 'react'
import { CategoryForm, type CategoryDraft } from '@/components/CategoryForm'
import { Button, Card, EmptyState, ErrorMessage, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { colorLabel, iconSymbol, typeLabel } from '@/lib/categoryOptions'

interface Category {
  id: string
  name: string
  type: 'expense' | 'income' | 'both'
  icon: string
  color: string
  isBuiltIn: boolean
}

const NEW_CATEGORY: CategoryDraft = { name: '', type: 'expense', icon: 'tag', color: '#1F7A6B' }

/** One line that names a category with its icon, colour and type, never by colour alone. */
function CategoryLabel({ category }: { category: Category }) {
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden="true" className="inline-block size-4 rounded-full border border-border"
        style={{ backgroundColor: category.color }} />
      <span aria-hidden="true">{iconSymbol(category.icon)}</span>
      <span>
        <span className="font-medium">{category.name}</span>
        <span className="block text-sm text-muted">
          {typeLabel(category.type)} · {colorLabel(category.color)}
        </span>
      </span>
    </span>
  )
}

function OwnCategoryRow({ category, onSave }:
  { category: Category; onSave: (id: string, draft: CategoryDraft) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  if (!editing) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-3 py-3">
        <CategoryLabel category={category} />
        <Button look="secondary" aria-label={`Edit ${category.name}`} onClick={() => setEditing(true)}>Edit</Button>
      </li>
    )
  }
  const initial = { name: category.name, type: category.type as 'expense' | 'income', icon: category.icon, color: category.color }
  return (
    <li className="py-3">
      <CategoryForm initial={initial} lockType submitLabel="Save category" onCancel={() => setEditing(false)}
        onSubmit={async (draft) => {
          await onSave(category.id, draft)
          setEditing(false)
        }} />
    </li>
  )
}

function ReadyMadeList({ categories }: { categories: Category[] }) {
  return (
    <Card title="Ready-made">
      <p className="mb-2 text-sm text-muted">These cannot be changed or deleted.</p>
      <ul className="divide-y divide-border">
        {categories.map((category) => (
          <li key={category.id} className="py-3"><CategoryLabel category={category} /></li>
        ))}
      </ul>
    </Card>
  )
}

export function CategoriesPage() {
  const [categories, setCategories] = useState<Category[] | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saved, setSaved] = useState(false)

  const load = useCallback(async () => {
    setLoadFailed(false)
    try {
      setCategories(await api<Category[]>('/categories'))
    } catch {
      setLoadFailed(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  /** Why: the form shows the API's own sentence, so a refusal is thrown back to it. */
  async function add(draft: CategoryDraft) {
    await api('/categories', { method: 'POST', body: draft })
    setSaved(true)
    await load()
  }

  async function change(id: string, draft: CategoryDraft) {
    await api(`/categories/${id}`, { method: 'PATCH', body: { name: draft.name, icon: draft.icon, color: draft.color } })
    setSaved(true)
    await load()
  }

  if (loadFailed) {
    return (
      <>
        <PageHeader title="Categories" />
        <ErrorMessage>Couldn't load categories. Try again.</ErrorMessage>
        <Button className="mt-4" onClick={() => void load()}>Try again</Button>
      </>
    )
  }
  if (!categories) {
    return (
      <>
        <PageHeader title="Categories" />
        <p role="status">Loading categories…</p>
      </>
    )
  }
  const own = categories.filter((category) => !category.isBuiltIn)
  return (
    <>
      <PageHeader title="Categories" />
      <div className="space-y-6">
        {saved && (
          <p role="status" className="rounded-control border border-border bg-surface p-3 text-sm">
            <strong>Saved</strong> <span>Category saved.</span>
          </p>
        )}
        <Card title="Add a category">
          <CategoryForm initial={NEW_CATEGORY} submitLabel="Add category"
            key={categories.length} onSubmit={add} />
        </Card>
        <Card title="Your categories">
          {own.length === 0 ? (
            <EmptyState title="You haven't added any categories yet." />
          ) : (
            <ul className="divide-y divide-border">
              {own.map((category) => <OwnCategoryRow key={category.id} category={category} onSave={change} />)}
            </ul>
          )}
        </Card>
        <ReadyMadeList categories={categories.filter((category) => category.isBuiltIn)} />
      </div>
    </>
  )
}
