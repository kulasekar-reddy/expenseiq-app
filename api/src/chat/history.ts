// Past chats (R39): kept until the person deletes them. Only answered messages are stored.
import mongoose from 'mongoose'
import { now } from '../clock.ts'
import { HttpError } from '../errors.ts'
import { Chat } from './model.ts'
import type { ChatAnswer } from './service.ts'

const TITLE_LENGTH = 40
const NOT_FOUND = 'This chat was not found.'

export interface ChatSummary {
  id: string
  title: string
}

export interface ChatMessage {
  role: 'person' | 'chat'
  text: string
}

export interface ChatView extends ChatSummary {
  messages: ChatMessage[]
}

/** Why: a reopened chat shows plain text, so a proposed entry is kept as one readable sentence. */
export function replyText(answer: ChatAnswer): string {
  if (!answer.entry) return answer.reply
  const { type, amount, category, date, note } = answer.entry
  return `I can add this ${type}: ₹${amount} in ${category} on ${date}${note ? ` (${note})` : ''}.`
}

async function findOwned(ownerId: string, id: string) {
  const chat = mongoose.isValidObjectId(id) ? await Chat.findOne({ _id: id, ownerId }).lean() : null
  if (!chat) throw new HttpError(404, NOT_FOUND)
  return chat
}

/** Why: the page needs to know a chat exists before the AI is asked, so a bad id fails early. */
export async function assertChatExists(ownerId: string, id: string): Promise<void> {
  await findOwned(ownerId, id)
}

/** The person's chats, newest first. */
export async function listChats(ownerId: string): Promise<ChatSummary[]> {
  const rows = await Chat.find({ ownerId }).sort({ updatedAt: -1, _id: -1 }).lean()
  return rows.map((row) => ({ id: String(row._id), title: row.title }))
}

/** One chat with all its messages. */
export async function getChat(ownerId: string, id: string): Promise<ChatView> {
  const chat = await findOwned(ownerId, id)
  return { id: String(chat._id), title: chat.title, messages: chat.messages.map(({ role, text }) => ({ role, text })) }
}

/** Remove a chat and its messages for good. */
export async function deleteChat(ownerId: string, id: string): Promise<void> {
  await findOwned(ownerId, id)
  await Chat.deleteOne({ _id: id, ownerId })
}

/** Why: "Clear all data" removes every past chat of the person in one step. */
export async function deleteAllChats(ownerId: string): Promise<void> {
  await Chat.deleteMany({ ownerId })
}

/** Add one question and its answer to a chat, starting a new chat (titled from the question) when no id is given. */
export async function recordExchange(ownerId: string, chatId: string | undefined, question: string, answer: ChatAnswer): Promise<string> {
  const messages: ChatMessage[] = [
    { role: 'person', text: question },
    { role: 'chat', text: replyText(answer) },
  ]
  if (!chatId) {
    const created = await Chat.create({ ownerId, title: question.slice(0, TITLE_LENGTH), messages, updatedAt: now() })
    return String(created._id)
  }
  const updated = await Chat.findOneAndUpdate(
    { _id: chatId, ownerId },
    { $push: { messages: { $each: messages } }, $set: { updatedAt: now() } },
  )
  if (!updated) throw new HttpError(404, NOT_FOUND)
  return chatId
}
