// The people who may sign in. Only a salted hash of the password is ever stored.
import mongoose from 'mongoose'

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  salt: { type: String, required: true },
})

export const User = mongoose.model('User', userSchema)
