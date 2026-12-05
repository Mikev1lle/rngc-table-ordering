'use client'
import { useEffect, useRef, useState } from 'react'
import { Radio, Search } from 'lucide-react'
import TopBar from '@/components/TopBar'
import { listOrders, subscribe, setStatus, live } from '@/lib/orders'
import type { Order } from '@/lib/orders'
import { fetchMenu, setItemAvailable, subscribeMenu } from '@/lib/menuStock'
import type { Item } from '@/lib/data'
import { kes } from '@/lib/data'

const STEPS = ['Preparing', 'Out for Delivery', 'Served']
const AREAS = ['All Areas', 'Clubhouse', 'Poolside', 'Café Side']

const beep = () => {
  try {
    const c = new AudioContext(),
      o = c.createOscillator()
    o.connect(c.destination)
    o.frequency.value = 880
    o.start()
    o.stop(c.currentTime + 0.25)
  } catch {}
}

export default function Staff() {
  const [tab, setTab] = useState<'orders' | 'stock'>('orders')
  const [orders, setOrders] = useState<Order[]>([])
  const [areaFilter, setAreaFilter] = useState('All Areas')
  const [fresh, setFresh] = useState<string[]>([])
  const seen = useRef<Set<string> | null>(null)

  const [menu, setMenu] = useState<Item[]>([])
  const [stockSearch, setStockSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'out'>('all')

  const loadOrders = async () => {
    const o = await listOrders(),
      prev = seen.current
    const n = prev ? o.filter((x) => !prev.has(x.id)) : []
    seen.current = new Set(o.map((x) => x.id))
    setOrders(o)
    if (n.length) {
      beep()
      setFresh(n.map((x) => x.id))
      setTimeout(() => setFresh([]), 5000)
    }
  }

  const loadMenu = async () => {
    const items = await fetchMenu()
    setMenu(items)
  }

  useEffect(() => {
    loadOrders()
    loadMenu()
    const unsubOrders = subscribe(loadOrders)
    const unsubMenu = subscribeMenu(loadMenu)
    return () => {
      unsubOrders()
      unsubMenu()
    }
  }, [])

  const toggleStock = async (item: Item) => {
    const next = item.available === false
    setMenu((prev) => prev.map((m) => (m.id === item.id ? { ...m, available: next } : m)))
    await setItemAvailable(item.id, next)
  }

  const visibleOrders = orders.filter((o) => {
    if (areaFilter === 'All Areas') return true
    return (o.seating_area || 'Clubhouse') === areaFilter
  })

  const seatKey = (o: Order) => `${o.seating_area || 'Clubhouse'} • #${o.table_no}`
  const seats = [...new Set(visibleOrders.map(seatKey))].sort()

  const soldOutCount = menu.filter((m) => m.available === false).length
  const filteredStock = menu.filter((m) => {
    if (stockFilter === 'out' && m.available !== false) return false
    if (!stockSearch.trim()) return true
    const q = stockSearch.toLowerCase()
    return m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
  })

  return (
    <div className="min-h-screen">
      <TopBar staff />
      <main className="mx-auto max-w-5xl p-4">
        {/* Top Staff Mode Switcher */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-navy/15 pb-3">
          <div className="flex gap-2">
            <button
              onClick={() => setTab('orders')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                tab === 'orders'
                  ? 'bg-navy text-gold shadow-sm'
                  : 'border border-navy/25 bg-ivory text-ink'
              }`}
            >
              Live Orders ({orders.filter((o) => o.status !== 'Served').length})
            </button>
            <button
              onClick={() => setTab('stock')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                tab === 'stock'
                  ? 'bg-navy text-gold shadow-sm'
                  : 'border border-navy/25 bg-ivory text-ink'
              }`}
            >
              Menu Stock {soldOutCount > 0 ? `(${soldOutCount} Sold Out)` : ''}
            </button>
          </div>

          <p className="flex items-center gap-2 text-xs text-ink/75">
            <Radio size={14} className="text-navy" />
            {live
              ? 'Live via Supabase Realtime'
              : 'Demo mode: cross-tab sync enabled'}
          </p>
        </div>

        {tab === 'orders' ? (
          <>
            <div className="mb-4 flex flex-wrap gap-1.5">
              {AREAS.map((a) => (
                <button
                  key={a}
                  onClick={() => setAreaFilter(a)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    areaFilter === a
                      ? 'border-gold bg-gold text-navy'
                      : 'border-navy/25 bg-ivory text-ink'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>

            {!seats.length && (
              <p className="py-10 text-center">
                No paid orders yet. New orders appear here the moment they are paid.
              </p>
            )}

            {seats.map((seat) => (
              <section key={seat} className="mb-6">
                <h2 className="font-display text-3xl font-bold text-navy">{seat}</h2>
                {visibleOrders
                  .filter((o) => seatKey(o) === seat)
                  .map((o) => (
                    <article
                      key={o.id}
                      className={`mt-2 rounded-lg border bg-ivory p-4 ${
                        fresh.includes(o.id) ? 'flash border-gold' : 'border-navy/15'
                      } ${o.status === 'Served' ? 'opacity-60' : ''}`}
                    >
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <b className="rounded bg-navy px-2 py-0.5 text-cream">
                          {o.paid ? 'PAID' : 'UNPAID'}
                        </b>
                        <span>{o.member_no ? `Member #${o.member_no}` : 'Guest'}</span>
                        <span>
                          {o.method === 'member_account' ? 'Member card' : 'M-Pesa / Card'}
                        </span>
                        <span className="ml-auto">
                          {new Date(o.created_at).toLocaleTimeString('en-KE', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </p>
                      <p className="mt-2 font-semibold">
                        {o.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                      </p>
                      {o.items
                        .filter((i) => i.notes)
                        .map((i, k) => (
                          <p key={k} className="text-sm text-ink/70">
                            {i.name}: {i.notes}
                          </p>
                        ))}
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="mr-auto font-semibold">{kes(o.total)}</span>
                        {STEPS.map((s) => (
                          <button
                            key={s}
                            onClick={async () => {
                              await setStatus(o.id, s)
                              loadOrders()
                            }}
                            className={`rounded-full border px-3 py-1 text-sm ${
                              o.status === s
                                ? 'border-gold bg-gold font-semibold text-navy'
                                : 'border-navy/30'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </article>
                  ))}
              </section>
            ))}
          </>
        ) : (
          <section>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search size={15} className="absolute left-3 top-3 text-ink/50" />
                <input
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Search dish or category (e.g. Tilapia, Choma, Wings)..."
                  className="w-full rounded-full border border-navy/25 bg-ivory py-2 pl-9 pr-4 text-sm"
                />
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setStockFilter('all')}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    stockFilter === 'all'
                      ? 'border-gold bg-gold text-navy'
                      : 'border-navy/25 bg-ivory'
                  }`}
                >
                  All ({menu.length})
                </button>
                <button
                  onClick={() => setStockFilter('out')}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    stockFilter === 'out'
                      ? 'border-red-600 bg-red-600 text-white'
                      : 'border-navy/25 bg-ivory'
                  }`}
                >
                  Sold Out ({soldOutCount})
                </button>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {filteredStock.map((item) => {
                const isAvailable = item.available !== false
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-3 rounded-lg border p-3.5 ${
                      isAvailable
                        ? 'border-navy/15 bg-ivory'
                        : 'border-red-200 bg-red-50/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-navy">{item.name}</p>
                      <p className="text-xs text-ink/65">
                        {item.category} • {kes(item.price)}
                      </p>
                    </div>
                    <button
                      onClick={() => toggleStock(item)}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                        isAvailable
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-red-700 text-white hover:bg-red-800'
                      }`}
                    >
                      {isAvailable ? 'In Stock' : 'Sold Out'}
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
