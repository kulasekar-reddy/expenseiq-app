// What a person may pick for a category. The icon keys match the API's list.
export const ICON_OPTIONS = [
  { key: 'utensils', label: 'Fork and knife', symbol: '🍽️' },
  { key: 'bag', label: 'Shopping bag', symbol: '🛍️' },
  { key: 'bus', label: 'Bus', symbol: '🚌' },
  { key: 'film', label: 'Film', symbol: '🎬' },
  { key: 'receipt', label: 'Receipt', symbol: '🧾' },
  { key: 'heart', label: 'Heart', symbol: '❤️' },
  { key: 'plane', label: 'Plane', symbol: '✈️' },
  { key: 'cart', label: 'Shopping cart', symbol: '🛒' },
  { key: 'repeat', label: 'Repeat', symbol: '🔁' },
  { key: 'wallet', label: 'Wallet', symbol: '👛' },
  { key: 'coins', label: 'Coins', symbol: '🪙' },
  { key: 'tag', label: 'Tag', symbol: '🏷️' },
  { key: 'paw', label: 'Pet paw', symbol: '🐾' },
  { key: 'gift', label: 'Gift', symbol: '🎁' },
  { key: 'home', label: 'Home', symbol: '🏠' },
  { key: 'book', label: 'Book', symbol: '📘' },
]

export const COLOR_OPTIONS = [
  { value: '#1F7A6B', label: 'Teal' },
  { value: '#EEA62B', label: 'Amber' },
  { value: '#8A4FFF', label: 'Purple' },
  { value: '#1D4ED8', label: 'Blue' },
  { value: '#B91C1C', label: 'Red' },
  { value: '#15803D', label: 'Green' },
  { value: '#BE185D', label: 'Pink' },
  { value: '#475569', label: 'Grey' },
]

const TYPE_LABELS: Record<string, string> = {
  expense: 'Expenses',
  income: 'Income',
  both: 'Expenses and income',
}

/** The words shown for a category's type. */
export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type
}

/** The picture for an icon key, or a plain tag if the key is unknown. */
export function iconSymbol(key: string): string {
  return ICON_OPTIONS.find((option) => option.key === key)?.symbol ?? '🏷️'
}

/** Why: a category saved with another colour (made through the API) must still show as chosen. */
export function colorChoices(current: string): Array<{ value: string; label: string }> {
  const known = COLOR_OPTIONS.some((option) => option.value.toLowerCase() === current.toLowerCase())
  return known ? COLOR_OPTIONS : [...COLOR_OPTIONS, { value: current, label: current }]
}

/** The colour's name when it is one of ours, otherwise its hex code. */
export function colorLabel(value: string): string {
  return COLOR_OPTIONS.find((option) => option.value.toLowerCase() === value.toLowerCase())?.label ?? value
}
