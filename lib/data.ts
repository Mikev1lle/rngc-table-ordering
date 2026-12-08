import raw from './seed.json'

export type Field = { key: string; choices?: string[]; text?: boolean }
export type Item = {
  id: string
  name: string
  category: string
  price: number
  prep_min: number
  tags: string[]
  description: string
  nuts: boolean
  available?: boolean
}
export type Deal = {
  id: string
  name: string
  description: string
  price: number
  was: number
  serves: number
  options: Field[]
}

export const CATS = [
  'All',
  'Deals & Packages',
  'Breakfast & Pastries',
  'Barista, Teas & Coffees',
  'Fresh Juices, Shakes & Smoothies',
  'Starters, Salads & Bar Bitings',
  'Mains: Chicken, Meat & Fish',
  'Platters, BBQ & Koroga Specials',
  'Indian Corner (Veg & Non-Veg)',
  'Pizzas, Burgers, Sandwiches & Pasta',
  'Accompaniments & Sweet Treats',
]

export const kes = (n: number) => 'KES ' + n.toLocaleString('en-KE')

export const MENU: Item[] = (raw.menu as unknown as any[][]).map((r) => ({
  id: r[0],
  name: r[1],
  category: r[2],
  price: r[3],
  prep_min: r[4],
  tags: r[5],
  description: r[6],
  nuts: !!r[7],
  available: true,
}))

export const DEALS = raw.deals as unknown as Deal[]

export type AreaId = 'clubhouse' | 'poolside'

export const SEATING_AREAS: Record<
  AreaId,
  { id: AreaId; label: string; unit: string; max: number; banner: string }
> = {
  clubhouse: {
    id: 'clubhouse',
    label: 'Clubhouse',
    unit: 'Table',
    max: 20,
    banner: '/images/banners/clubhouse.jpg',
  },
  poolside: {
    id: 'poolside',
    label: 'Poolside',
    unit: 'Poolside',
    max: 12,
    banner: '/images/banners/poolside.png',
  },
}

export function normalizeArea(raw: string | null): AreaId {
  const v = (raw || '').toLowerCase()
  if (v === 'poolside' || v === 'pool') return 'poolside'
  return 'clubhouse'
}

export function formatSeat(area: AreaId, num: number): string {
  const a = SEATING_AREAS[area]
  return area === 'clubhouse' ? `Clubhouse • Table ${num}` : `${a.label} #${num}`
}

export const BAR_CATS = new Set([
  'Barista, Teas & Coffees',
  'Fresh Juices, Shakes & Smoothies',
])

const DRINK_NAMES = new Set(
  MENU.filter((m) => BAR_CATS.has(m.category)).map((m) => m.name.toLowerCase())
)

export function isDrinkName(name: string): boolean {
  const n = name.toLowerCase()
  if (DRINK_NAMES.has(n)) return true
  return /juice|smoothie|milkshake|tea|coffee|cappuccino|latte|mocha|dawa|milk/.test(n)
}
