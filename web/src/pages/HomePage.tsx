import { EmptyState, PageHeader } from '@/components/ui'

export function HomePage() {
  return (
    <>
      <PageHeader title="ExpenseIQ" />
      <EmptyState title="Nothing here yet">The first story replaces this page.</EmptyState>
    </>
  )
}
