import { Button, Card } from '@/components/ui'

export interface ChatSummary {
  id: string
  title: string
}

/** The list of past chats under the chat box, each with Open and Delete (R39). */
export function PastChats({ chats, onOpen, onDelete }: {
  chats: ChatSummary[] | undefined
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}) {
  return (
    <Card title="Past chats">
      {chats === undefined ? (
        <p role="status" className="text-sm text-muted">Loading…</p>
      ) : chats.length === 0 ? (
        <p className="text-sm text-muted">No past chats yet. Try a suggested question.</p>
      ) : (
        <ul className="space-y-2">
          {chats.map((chat) => (
            <li key={chat.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words text-sm">{chat.title}</span>
              <span className="flex gap-2">
                <Button look="secondary" aria-label={`Open chat: ${chat.title}`} onClick={() => onOpen(chat.id)}>Open</Button>
                <Button look="secondary" aria-label={`Delete chat: ${chat.title}`} onClick={() => onDelete(chat.id)}>Delete</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
