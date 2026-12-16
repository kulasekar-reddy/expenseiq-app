// Transactions: one row per income or expense, owned by one person. Amounts are whole paise.
import mongoose from 'mongoose'

export const TRANSACTION_TYPES = ['expense', 'income'] as const
export type TransactionType = (typeof TRANSACTION_TYPES)[number]

const transactionSchema = new mongoose.Schema({
  ownerId: { type: String, required: true },
  type: { type: String, required: true, enum: TRANSACTION_TYPES },
  amountPaise: { type: Number, required: true, min: 1, validate: Number.isInteger },
  categoryId: { type: String, required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  note: { type: String, default: '', maxlength: 200 },
  createdAt: { type: Number, required: true },
  // Demo rows are tagged so loading the sample data again replaces them instead of adding more.
  isSample: { type: Boolean, default: false },
})

transactionSchema.index({ ownerId: 1, date: -1, createdAt: -1 })

export const Transaction = mongoose.model('Transaction', transactionSchema)
