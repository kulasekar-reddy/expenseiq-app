import { useEffect, useState, type FormEvent } from 'react'
import { ChatEntryCard, type ProposedEntry } from '@/components/ChatEntryCard'
import { Button, Card, EmptyState, ErrorMessage, Field, PageHeader } from '@/components/ui'
import { PastChats, type ChatSummary } from '@/components/PastChats'
import { api, apiWithHeaders, ApiError } from '@/lib/api'

interface SavedChat {
  messages: { role: 'person' | 'chat'; text: string }[]
}

interface ChatAnswer {
  reply?: string
  entry?: ProposedEntry
}

type NewChatItem =
  | { kind: 'person'; text: string }
  | { kind: 'reply'; text: string }
  | { kind: 'entry'; entry: ProposedEntry }

type ChatItem = NewChatItem & { id: number }

export function ChatPage() {
  const [items, setItems] = useState<ChatItem[]>([])
  const [message, setMessage] = useState('')
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState('')
  const [nextId, setNextId] = useState(1)
  const [suggestions, setSuggestions] = useState<string[]>([])

  function add(...added: NewChatItem[]) {
    setItems((current) => [...current, ...added.map((item, index): ChatItem => ({ ...item, id: nextId + index }))])
    setNextId((current) => current + added.length)
  }

  const [chatId, setChatId] = useState<string | undefined>()
  const [pastChats, setPastChats] = useState<ChatSummary[] | undefined>(undefined)

  function loadPastChats() {
    api<ChatSummary[]>('/chat/chats').then(setPastChats, () => setPastChats([]))
  }

  useEffect(() => {
    api<string[]>('/chat/suggestions').then(setSuggestions, () => setSuggestions([]))
    loadPastChats()
  }, [])

  async function openChat(id: string) {
    setError('')
    try {
      const saved = await api<SavedChat>(`/chat/chats/${id}`)
      setItems(saved.messages.map((row, index): ChatItem => ({ kind: row.role === 'person' ? 'person' : 'reply', text: row.text, id: index + 1 })))
      setNextId(saved.messages.length + 1)
      setChatId(id)
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Something went wrong. Try again.')
    }
  }

  async function deleteChat(id: string) {
    setError('')
    try {
      await api(`/chat/chats/${id}`, { method: 'DELETE' })
      setPastChats((current) => (current ?? []).filter((chat) => chat.id !== id))
      if (id === chatId) {
        setChatId(undefined)
        setItems([])
      }
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Something went wrong. Try again.')
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void send(message)
  }

  async function send(typed: string) {
    const text = typed.trim()
    if (!text || thinking) return
    setError('')
    setMessage('')
    setThinking(true)
    try {
      const { data: answer, headers } = await apiWithHeaders<ChatAnswer>('/chat/interpret', {
        method: 'POST',
        body: chatId ? { message: text, chatId } : { message: text },
      })
      setChatId(headers.get('X-Chat-Id') ?? chatId)
      loadPastChats()
      const reply: NewChatItem = answer.entry
        ? { kind: 'entry', entry: answer.entry }
        : { kind: 'reply', text: answer.reply ?? 'How much was it?' }
      add({ kind: 'person', text }, reply)
    } catch (failure) {
      add({ kind: 'person', text })
      setError(failure instanceof ApiError ? failure.message : 'Something went wrong. Try again.')
    } finally {
      setThinking(false)
    }
  }

  return (
    <>
      <PageHeader title="Chat" />
      <div className="mx-auto max-w-2xl space-y-4">
        <p className="text-sm text-muted">Messages are sent to an AI service. Avoid personal details.</p>
        <Card>
          <div className="space-y-3" aria-live="polite">
            {items.length === 0 && (
              <EmptyState title="Type an entry to get started.">Try “I spent 500 on lunch”, or ask a question about your spending.</EmptyState>
            )}
            {items.map((item) => (
              <ChatLine key={item.id} item={item} onDiscard={() => setItems((current) => current.filter((row) => row.id !== item.id))} />
            ))}
            {thinking && <p role="status" className="text-sm text-muted">Thinking…</p>}
            {error && <ErrorMessage>{error}</ErrorMessage>}
          </div>
        </Card>
        {suggestions.length > 0 && (
          <div role="group" aria-label="Suggested questions" className="flex flex-wrap gap-2">
            {suggestions.map((question) => (
              <Button key={question} type="button" look="secondary" disabled={thinking} onClick={() => void send(question)}>
                {question}
              </Button>
            ))}
          </div>
        )}
        <form noValidate onSubmit={submit} className="space-y-2">
          <Field label="Message" value={message} maxLength={500} autoComplete="off"
            onChange={(event) => setMessage(event.target.value)} />
          <Button type="submit" className="w-full sm:w-auto" disabled={thinking || !message.trim()}>Send</Button>
        </form>
        <PastChats chats={pastChats} onOpen={(id) => void openChat(id)} onDelete={(id) => void deleteChat(id)} />
      </div>
    </>
  )
}

function ChatLine({ item, onDiscard }: { item: ChatItem; onDiscard: () => void }) {
  if (item.kind === 'entry') return <ChatEntryCard entry={item.entry} onDiscard={onDiscard} />
  const mine = item.kind === 'person'
  return (
    <p className={`rounded-control border border-border p-3 text-sm ${mine ? 'ml-8 bg-background' : 'mr-8 bg-surface'}`}>
      <span className="font-semibold">{mine ? 'You: ' : 'Chat: '}</span>
      {item.text}
    </p>
  )
}
