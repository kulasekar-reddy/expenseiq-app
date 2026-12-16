import { useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button, Card, ErrorMessage, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'

type Action = 'sample' | 'clear'

const FAILURE_MESSAGE = "Couldn't do that. Try again."

/** Demo controls: fill the app with sample data, or empty it after a confirmation. */
export function SettingsPage() {
  const [working, setWorking] = useState<Action | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [success, setSuccess] = useState('')
  const [failed, setFailed] = useState(false)

  /** Why: both buttons share the same working, success and failure feedback. */
  async function run(action: Action, successMessage: string) {
    setWorking(action)
    setSuccess('')
    setFailed(false)
    try {
      await api(action === 'sample' ? '/demo/sample' : '/demo/clear', {
        method: 'POST',
        body: action === 'clear' ? { confirm: true } : undefined,
      })
      setSuccess(successMessage)
    } catch {
      setFailed(true)
    } finally {
      setWorking(null)
      setConfirming(false)
    }
  }

  return (
    <div>
      <PageHeader title="Settings" />
      <div className="max-w-xl space-y-4">
        {success && <p role="status" className="rounded-control border border-border p-3 text-sm">{success}</p>}
        {failed && <ErrorMessage>{FAILURE_MESSAGE}</ErrorMessage>}
        <Card title="Demo data">
          <p className="mb-4 text-sm text-muted">
            Add sample transactions to explore the app. Loading them again does not add more.
          </p>
          <Button disabled={working !== null} onClick={() => void run('sample', 'Sample data added.')}>
            {working === 'sample' ? 'Working…' : 'Load sample data'}
          </Button>
        </Card>
        <Card title="Clear all data">
          <p className="mb-4 text-sm text-muted">
            Removes all transactions, your own categories and all chats. Ready-made categories stay.
          </p>
          <Button look="danger" disabled={working !== null} onClick={() => setConfirming(true)}>
            {working === 'clear' ? 'Working…' : 'Clear all data'}
          </Button>
        </Card>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Clear all data?"
          message="This removes all transactions, your own categories and all chats. It cannot be undone."
          actionLabel="Clear all data"
          busy={working === 'clear'}
          onConfirm={() => void run('clear', 'All data cleared.')}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  )
}
