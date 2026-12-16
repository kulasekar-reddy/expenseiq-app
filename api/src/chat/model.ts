// Past chats: one document per chat, owned by one person, holding its messages in order.
import mongoose from 'mongoose'

export const MESSAGE_ROLES = ['person', 'chat'] as const

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, required: true, enum: MESSAGE_ROLES },
    text: { type: String, required: true },
  },
  { _id: false },
)

const chatSchema = new mongoose.Schema({
  ownerId: { type: String, required: true, index: true },
  title: { type: String, required: true, maxlength: 40 },
  messages: { type: [messageSchema], default: [] },
  updatedAt: { type: Date, required: true },
})

export const Chat = mongoose.model('Chat', chatSchema)
