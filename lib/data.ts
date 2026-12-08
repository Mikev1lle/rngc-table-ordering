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
  image?: string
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

export function getItemImage(item: Pick<Item, 'name' | 'category' | 'image'>): string {
  if (item.image) return item.image
  const n = item.name.toLowerCase()
  const c = item.category.toLowerCase()

  if (n.includes('hawaiian')) return '/images/menu/pizza-hawaiian.jpg'
  if (c.includes('pizza') && (n.includes('margarita') || n.includes('mexican') || n.includes('meaty') || n.includes('indiana') || n.includes('pizza'))) {
    return '/images/menu/pizza-pepperoni.jpg'
  }
  if (/juice|smoothie|milkshake|mango|passion|pineapple|watermelon|paw paw|tropical|banana(?! split)/.test(n) || c.includes('juices')) {
    return '/images/menu/juice.jpg'
  }
  if (/coffee|cappuccino|latte|mocha|tea|dawa|milk/.test(n) || c.includes('barista')) {
    return '/images/menu/coffee.jpg'
  }
  if (/cake|croissant|muffin|scone|mandazi|danish|pastry|french toast|pancake|ice cream|banana split/.test(n)) {
    return '/images/menu/pastry.jpg'
  }
  if (/sandwich|club|panini|burger/.test(n)) {
    return '/images/menu/sandwich.jpg'
  }
  if (/breakfast|b\.e\.s\.t|egg|omelet|bacon|baked beans|arrow root|sweet potato|mushroom/.test(n)) {
    return '/images/menu/breakfast.jpg'
  }
  if (/fillet|mediterranean fish|nile perch/.test(n)) {
    return '/images/menu/fish-fillet.jpg'
  }
  if (/tilapia|fish/.test(n)) {
    return '/images/menu/tilapia.jpg'
  }
  if (/wings|samosa|bhajia|chips|sausage|platter|four ball|choma|kata kata|tandoori|kebab|ribs/.test(n)) {
    return '/images/menu/wings.jpg'
  }
  if (/steak|sirloin|lamb|pork|beef/.test(n)) {
    return '/images/menu/steak.jpg'
  }
  if (c.includes('breakfast')) return '/images/menu/breakfast.jpg'
  if (c.includes('sweet')) return '/images/menu/pastry.jpg'
  if (c.includes('platters') || c.includes('starters')) return '/images/menu/wings.jpg'
  return '/images/menu/chicken-stirfry.jpg'
}

export const CATEGORY_SHOWCASE: Record<string, { src: string; label: string }[]> = {
  'Breakfast & Pastries': [
    { src: '/images/menu/breakfast.jpg', label: 'Royal Full Breakfast' },
    { src: '/images/menu/juice.jpg', label: 'Fresh Breakfast Juices' },
    { src: '/images/menu/sandwich.jpg', label: 'Club Sandwiches' },
  ],
  'Barista, Teas & Coffees': [
    { src: '/images/menu/coffee.jpg', label: 'House Coffee & Barista' },
    { src: '/images/menu/pastry.jpg', label: 'Fresh Pastries' },
  ],
  'Fresh Juices, Shakes & Smoothies': [
    { src: '/images/menu/juice.jpg', label: 'Pressed Tropical Juices' },
  ],
  'Starters, Salads & Bar Bitings': [
    { src: '/images/menu/wings.jpg', label: 'Glazed Wings & Bitings' },
    { src: '/images/menu/steak.jpg', label: 'Clubhouse Grill' },
  ],
  'Mains: Chicken, Meat & Fish': [
    { src: '/images/menu/tilapia.jpg', label: 'Whole Lake Tilapia' },
    { src: '/images/menu/chicken-stirfry.jpg', label: 'Chicken Stir Fry' },
    { src: '/images/menu/steak.jpg', label: 'Highland Sirloin Steak' },
  ],
  'Platters, BBQ & Koroga Specials': [
    { src: '/images/menu/wings.jpg', label: 'Four Ball Platters' },
    { src: '/images/menu/steak.jpg', label: 'BBQ & Choma Grill' },
  ],
  'Indian Corner (Veg & Non-Veg)': [
    { src: '/images/menu/chicken-stirfry.jpg', label: 'Curries & Pilau' },
    { src: '/images/menu/wings.jpg', label: 'Tandoori & Samosas' },
  ],
  'Pizzas, Burgers, Sandwiches & Pasta': [
    { src: '/images/menu/pizza-pepperoni.jpg', label: 'Stone-Baked Pizzas' },
    { src: '/images/menu/sandwich.jpg', label: 'Clubhouse Sandwiches' },
  ],
  'Accompaniments & Sweet Treats': [
    { src: '/images/menu/pastry.jpg', label: 'Sweet Treats' },
    { src: '/images/menu/fish-fillet.jpg', label: 'Accompaniments' },
  ],
}

export const MENU: Item[] = (raw.menu as unknown as any[][]).map((r) => {
  const item: Item = {
    id: r[0],
    name: r[1],
    category: r[2],
    price: r[3],
    prep_min: r[4],
    tags: r[5],
    description: r[6],
    nuts: !!r[7],
    available: true,
  }
  item.image = getItemImage(item)
  return item
})

export const DEALS = raw.deals as unknown as Deal[]

export type AreaId = 'clubhouse' | 'poolside' | 'cafe'

export const SEATING_AREAS: Record<
  AreaId,
  { id: AreaId; label: string; unit: string; max: number }
> = {
  clubhouse: { id: 'clubhouse', label: 'Clubhouse', unit: 'Table', max: 20 },
  poolside: { id: 'poolside', label: 'Poolside', unit: 'Poolside', max: 12 },
  cafe: { id: 'cafe', label: 'Café Side', unit: 'Café', max: 10 },
}

export function normalizeArea(raw: string | null): AreaId {
  const v = (raw || '').toLowerCase()
  if (v === 'poolside' || v === 'pool') return 'poolside'
  if (v === 'cafe' || v === 'café') return 'cafe'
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
