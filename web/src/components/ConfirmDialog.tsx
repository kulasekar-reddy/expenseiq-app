import { useEffect } from 'react'
import { Button } from '@/components/ui'

interface ConfirmDialogProps {
  title: string
  message: string
  /** The name of the destructive action, shown on its button. */
  actionLabel: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Why: deleting is permanent, so the person must confirm; Escape and Cancel both leave everything as it was. */
export function ConfirmDialog({ title, message, actionLabel, busy = false, onConfirm, onCancel }: ConfirmDialogProps) {
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onCancel])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message"
        className="w-full max-w-sm space-y-4 rounded-card border border-border bg-surface p-5">
        <h2 id="confirm-title" className="text-base font-semibold">{title}</h2>
        <p id="confirm-message" className="text-sm">{message}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button autoFocus look="secondary" onClick={onCancel}>Cancel</Button>
          <Button look="danger" disabled={busy} onClick={onConfirm}>{actionLabel}</Button>
        </div>
      </div>
    </div>
  )
}
