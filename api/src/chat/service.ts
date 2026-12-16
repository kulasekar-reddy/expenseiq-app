// Chat rules: an AI service reads a sentence, and our own checks decide what is offered (R29-R34).
// Nothing is stored here: the person saves a proposed entry through the transactions API.
import { listCategories, findCategoryForType, type CategoryView } from '../categories/service.ts'
import { today } from '../clock.ts'
import { HttpError } from '../errors.ts'
import { call, setting, Unavailable } from '../outside.ts'
import { paiseFromRupees, rupeesFromPaise } from '../transactions/service.ts'
import { answerQuestion, isQuestion, type QuestionInterpretation } from './questions.ts'

export const AMOUNT_QUESTION = 'How much was it?'
export const AI_UNAVAILABLE_MESSAGE = 'The AI is unavailable right now. You can still add transactions by hand.'
const FALLBACK_CATEGORY = 'Others'
const NOTE_MAX_LENGTH = 200
const AI_TIMEOUT_MS = 5_000
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'

export interface ProposedEntry {
  type: 'expense' | 'income'
  amount: string
  categoryId: string
  category: string
  date: string
  note: string
}

export type ChatAnswer = { reply: string; entry?: undefined } | { entry: ProposedEntry; reply?: undefined }

/** What the AI says it understood; every field is unchecked until `checkInterpretation` has run. */
interface Interpretation extends QuestionInterpretation {
  type?: unknown
  amount?: unknown
  category?: unknown
  date?: unknown
  note?: unknown
}

/** Why: the AI only reads the words; it is told today's date and the category names so it can pick from them. */
function buildInstructions(categories: CategoryView[]): string {
  const names = categories.map((item) => `${item.name} (${item.type})`).join(', ')
  return [
    'You read one sentence about a person\'s money and answer with JSON only.',
    'Key "intent": "add_entry" when the person records money spent or received; for a question use',
    '"total_spent", "total_income", "balance", "top_category" or "compare_months" (also give "category" from the list',
    'for spending on one category, and "month" as "this" or "last"); "advice" for investment or tax advice;',
    '"other" for anything else. Never answer the question yourself.',
    'For add_entry also give these keys: "type" ("expense" or "income"), "amount" (rupees as a number, or null if missing or unclear),',
    `"category" (one of: ${names}; use "${FALLBACK_CATEGORY}" if none fits),`,
    '"date" (YYYY-MM-DD; resolve words such as yesterday from today\'s date, and use today if none is said),',
    '"note" (a short English note, for example "lunch").',
    `Today is ${today()}. Never guess an amount.`,
  ].join(' ')
}

/** Why: the AI answers in a chat envelope, or in tests as the bare object; both are read the same way. */
function interpretationFrom(answer: unknown): Interpretation {
  let value = answer
  const content = (value as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content
  if (content !== undefined) value = content
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      throw new Unavailable('the AI answered with something that is not JSON')
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Unavailable('the AI answered with something unexpected')
  }
  return value as Interpretation
}

/** Ask the AI service to read the message; the message is sent unchanged (HLD D4). */
async function askAi(message: string, categories: CategoryView[]): Promise<Interpretation> {
  const apiKey = setting('GROQ_API_KEY')
  if (!apiKey) throw new Unavailable('no AI key is set')
  const answer = await call('POST', GROQ_URL, {
    headers: { Authorization: `Bearer ${apiKey}` },
    timeoutMs: AI_TIMEOUT_MS,
    body: {
      model: setting('AI_MODEL'),
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildInstructions(categories) },
        { role: 'user', content: message },
      ],
    },
  })
  return interpretationFrom(answer)
}

/** Why: a missing or unclear amount must never be guessed, so anything our own check refuses becomes a question. */
function amountFrom(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined
  try {
    return rupeesFromPaise(paiseFromRupees(String(value)))
  } catch (error) {
    if (error instanceof HttpError) return undefined
    throw error
  }
}

/** Why: a date the AI got wrong (not a real day, or in the future) falls back to today rather than failing the entry. */
function dateFrom(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return today()
  const real = new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  return real && value <= today() ? value : today()
}

function noteFrom(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, NOTE_MAX_LENGTH) : ''
}

/** Why: the category must exist and fit the type; when none fits, Others is offered and the person may change it. */
async function categoryFor(ownerId: string, type: 'expense' | 'income', value: unknown): Promise<CategoryView> {
  const wanted = typeof value === 'string' ? value : FALLBACK_CATEGORY
  const found = (await findCategoryForType(ownerId, wanted, type)) ?? (await findCategoryForType(ownerId, FALLBACK_CATEGORY, type))
  if (!found) throw new HttpError(500, 'Something went wrong. Try again.')
  return found
}

/** Check every field the AI gave with our own rules and build the entry to offer, or ask for the amount. */
async function checkInterpretation(ownerId: string, found: Interpretation): Promise<ChatAnswer> {
  const amount = amountFrom(found.amount)
  if (amount === undefined) return { reply: AMOUNT_QUESTION }
  const type: ProposedEntry['type'] = found.type === 'income' ? 'income' : 'expense'
  const category = await categoryFor(ownerId, type, found.category)
  const entry: ProposedEntry = { type, amount, categoryId: category.id, category: category.name, date: dateFrom(found.date), note: noteFrom(found.note) }
  return { entry }
}

/** Read one chat message and offer an entry to confirm, or ask for what is missing. Stores nothing. */
export async function interpretMessage(ownerId: string, message: string): Promise<ChatAnswer> {
  const categories = await listCategories(ownerId)
  try {
    const found = await askAi(message, categories)
    if (isQuestion(found.intent)) return { reply: await answerQuestion(ownerId, found) }
    return await checkInterpretation(ownerId, found)
  } catch (error) {
    if (error instanceof Unavailable) throw new HttpError(503, AI_UNAVAILABLE_MESSAGE)
    throw error
  }
}
