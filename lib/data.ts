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

export const CAT_META: Record<string, { short: string; img: string }> = {
  'All': { short: 'All Menu', img: '/images/categories/all.jpg' },
  'Deals & Packages': { short: 'Deals', img: '/images/categories/deals.jpg' },
  'Breakfast & Pastries': { short: 'Breakfast', img: '/images/categories/breakfast.jpg' },
  'Barista, Teas & Coffees': { short: 'Tea & Coffee', img: '/images/categories/tea-coffee.jpg' },
  'Fresh Juices, Shakes & Smoothies': { short: 'Juices', img: '/images/categories/juices.jpg' },
  'Starters, Salads & Bar Bitings': { short: 'Bar Bitings', img: '/images/categories/starters.jpg' },
  'Mains: Chicken, Meat & Fish': { short: 'Chicken & Meat', img: '/images/categories/mains.jpg' },
  'Platters, BBQ & Koroga Specials': { short: 'BBQ & Platters', img: '/images/categories/bbq.jpg' },
  'Indian Corner (Veg & Non-Veg)': { short: 'Indian', img: '/images/categories/indian.jpg' },
  'Pizzas, Burgers, Sandwiches & Pasta': { short: 'Pizza & Burgers', img: '/images/categories/pizza.jpg' },
  'Accompaniments & Sweet Treats': { short: 'Sweets & Sides', img: '/images/categories/sweets.jpg' },
}
