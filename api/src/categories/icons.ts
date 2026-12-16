// The icons a person may pick. A fixed list keeps stored values safe to show (D8).
export const ICON_KEYS = [
  'utensils',
  'bag',
  'bus',
  'film',
  'receipt',
  'heart',
  'plane',
  'cart',
  'repeat',
  'wallet',
  'coins',
  'tag',
  'paw',
  'gift',
  'home',
  'book',
] as const

export type IconKey = (typeof ICON_KEYS)[number]
