// The database: MongoDB through Mongoose. Its address comes from MONGODB_URI. There is no default
// address on purpose: the app must never end up in a database nobody chose.
import mongoose from 'mongoose'
import { setting } from './outside.ts'

export async function connectDb(): Promise<void> {
  const uri = process.env.MONGODB_URI
  if (!uri) throw new Error('MONGODB_URI is not set: give the address of a MongoDB server')
  mongoose.set('strictQuery', true)
  await mongoose.connect(uri, { dbName: setting('MONGODB_DB'), serverSelectionTimeoutMS: 15_000 })
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))   // its indexes
}

export async function closeDb(): Promise<void> {
  await mongoose.disconnect()
}

/** For tests only: empty every collection; the indexes stay. */
export async function emptyDb(): Promise<void> {
  if (process.env.TEST_MODE !== '1') throw new Error('only tests may empty the database')
  const collections = (await mongoose.connection.db?.collections()) ?? []
  await Promise.all(collections.map((collection) => collection.deleteMany({})))
}
