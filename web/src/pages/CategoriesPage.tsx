import { useCallback, useEffect, useState } from 'react'
import { CategoryForm, type CategoryDraft } from '@/components/CategoryForm'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button, Card, EmptyState, ErrorMessage, PageHeader } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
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

function transactionCountText(count: number): string {
  return `${count} ${count === 1 ? 'transaction' : 'transactions'}`
}

function OwnCategoryRow({ category, onSave, onDelete }: {
  category: Category
  onSave: (id: string, draft: CategoryDraft) => Promise<void>
  onDelete: (category: Category) => void
}) {
  const [editing, setEditing] = useState(false)
  if (!editing) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-3 py-3">
        <CategoryLabel category={category} />
        <span className="flex gap-2">
          <Button look="secondary" aria-label={`Edit ${category.name}`} onClick={() => setEditing(true)}>Edit</Button>
          <Button look="secondary" aria-label={`Delete ${category.name}`} onClick={() => onDelete(category)}>Delete</Button>
        </span>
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
  const [deletedNotice, setDeletedNotice] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [pending, setPending] = useState<{ category: Category; count: number } | undefined>(undefined)
  const [deleting, setDeleting] = useState(false)
  const [adding, setAdding] = useState(false)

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
    setAdding(false)
    setDeletedNotice('')
    setSaved(true)
    await load()
  }

  async function change(id: string, draft: CategoryDraft) {
    await api(`/categories/${id}`, { method: 'PATCH', body: { name: draft.name, icon: draft.icon, color: draft.color } })
    setDeletedNotice('')
    setSaved(true)
    await load()
  }

  /** Why: the box must say the real number of transactions before anything is deleted. */
  async function askToDelete(category: Category) {
    setDeleteError('')
    try {
      const impact = await api<{ transactionCount: number }>(`/categories/${encodeURIComponent(category.id)}/impact`)
      setPending({ category, count: impact.transactionCount })
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : "Couldn't check the category. Try again.")
    }
  }

  async function confirmDelete() {
    if (!pending) return
    setDeleting(true)
    try {
      const result = await api<{ movedCount: number }>(
        `/categories/${encodeURIComponent(pending.category.id)}`, { method: 'DELETE' })
      setSaved(false)
      setDeletedNotice(`Category deleted. ${transactionCountText(result.movedCount)} moved to Others.`)
      await load()
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : "Couldn't delete the category. Try again.")
    }
    setDeleting(false)
    setPending(undefined)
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
        {deletedNotice && (
          <p role="status" className="rounded-control border border-border bg-surface p-3 text-sm">{deletedNotice}</p>
        )}
        {deleteError && <ErrorMessage>{deleteError}</ErrorMessage>}
        {saved && (
          <p role="status" className="rounded-control border border-border bg-surface p-3 text-sm">
            <strong>Saved</strong> <span>Category saved.</span>
          </p>
        )}
        {adding ? (
          <Card title="Add a category">
            <CategoryForm initial={NEW_CATEGORY} submitLabel="Add category" onCancel={() => setAdding(false)}
              key={categories.length} onSubmit={add} />
          </Card>
        ) : (
          <Button onClick={() => setAdding(true)}>Add category</Button>
        )}
        <Card title="Your categories">
          {own.length === 0 ? (
            <EmptyState title="You haven't added any categories yet." />
          ) : (
            <ul className="divide-y divide-border">
              {own.map((category) => <OwnCategoryRow key={category.id} category={category} onSave={change}
                onDelete={(item) => void askToDelete(item)} />)}
            </ul>
          )}
        </Card>
        <ReadyMadeList categories={categories.filter((category) => category.isBuiltIn)} />
      </div>
      {pending && (
        <ConfirmDialog title={`Delete ${pending.category.name}?`} actionLabel="Delete category" busy={deleting}
          message={`${transactionCountText(pending.count)} will move to Others.`}
          onConfirm={() => void confirmDelete()} onCancel={() => setPending(undefined)} />
      )}
    </>
  )
}
