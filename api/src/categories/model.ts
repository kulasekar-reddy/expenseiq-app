// Categories: ready-made ones are shared (ownerId null), the rest belong to one person.
import mongoose from 'mongoose'

export const CATEGORY_TYPES = ['expense', 'income', 'both'] as const
export type CategoryType = (typeof CATEGORY_TYPES)[number]

const categorySchema = new mongoose.Schema({
  ownerId: { type: String, default: null },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 40 },
  nameKey: { type: String, required: true },
  type: { type: String, required: true, enum: CATEGORY_TYPES },
  icon: { type: String, required: true },
  color: { type: String, required: true, match: /^#[0-9A-Fa-f]{6}$/ },
  isBuiltIn: { type: Boolean, required: true, default: false },
})

// The database refuses the same name twice for one owner and type, even if two requests race.
categorySchema.index({ ownerId: 1, type: 1, nameKey: 1 }, { unique: true })

export const Category = mongoose.model('Category', categorySchema)
