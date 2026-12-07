'use client'
import { useEffect, useRef, useState } from 'react'
import { Lock, LogOut, Radio, Search, ShieldAlert, Trash2, X } from 'lucide-react'
import TopBar from '@/components/TopBar'
import QrPrintTab from '@/components/QrPrintTab'
import RngcLogo from '@/components/RngcLogo'
import { clearAllOrders, listOrders, subscribe, setStatus, live } from '@/lib/orders'
import type { Order } from '@/lib/orders'
import { fetchMenu, setItemAvailable, subscribeMenu } from '@/lib/menuStock'
import type { Item } from '@/lib/data'
import { kes } from '@/lib/data'

const STEPS = ['Preparing', 'Out for Delivery', 'Served']
const AREAS = ['All Areas', 'Clubhouse', 'Poolside', 'Café Side']
const SESSION_KEY = 'rngc-staff-authed'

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

async function verifyStaffPassword(password: string): Promise<boolean> {
  const res = await fetch('/api/staff/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  const data = (await res.json()) as { ok?: boolean }
  return !!data.ok
}

export default function Staff() {
  const [authed, setAuthed] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [loginPw, setLoginPw] = useState('')
  const [loginErr, setLoginErr] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)

  const [tab, setTab] = useState<'orders' | 'stock' | 'qr'>('orders')
  const [orders, setOrders] = useState<Order[]>([])
  const [areaFilter, setAreaFilter] = useState('All Areas')
  const [fresh, setFresh] = useState<string[]>([])
  const seen = useRef<Set<string> | null>(null)

  const [menu, setMenu] = useState<Item[]>([])
  const [stockSearch, setStockSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'out'>('all')

  const [clearModalOpen, setClearModalOpen] = useState(false)
  const [clearPw, setClearPw] = useState('')
  const [clearErr, setClearErr] = useState('')
  const [clearBusy, setClearBusy] = useState(false)

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY) === '1') setAuthed(true)
    } catch {}
    setCheckingSession(false)
  }, [])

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
    if (!authed) return
    loadOrders()
    loadMenu()
    const unsubOrders = subscribe(loadOrders)
    const unsubMenu = subscribeMenu(loadMenu)
    return () => {
      unsubOrders()
      unsubMenu()
    }
  }, [authed])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginBusy(true)
    setLoginErr('')
    try {
      const ok = await verifyStaffPassword(loginPw)
      if (ok) {
        sessionStorage.setItem(SESSION_KEY, '1')
        setAuthed(true)
        setLoginPw('')
      } else {
        setLoginErr('Incorrect staff password.')
      }
    } catch {
      setLoginErr('Unable to verify password. Try again.')
    } finally {
      setLoginBusy(false)
    }
  }

  const handleLogout = () => {
    sessionStorage.removeItem(SESSION_KEY)
    setAuthed(false)
    seen.current = null
  }

  const handleConfirmClearAll = async (e: React.FormEvent) => {
    e.preventDefault()
    setClearBusy(true)
    setClearErr('')
    try {
      const ok = await verifyStaffPassword(clearPw)
      if (!ok) {
        setClearErr('Incorrect password. Order list was NOT cleared.')
        setClearBusy(false)
        return
      }
      await clearAllOrders()
      setOrders([])
      seen.current = new Set()
      setClearModalOpen(false)
      setClearPw('')
    } catch {
      setClearErr('Could not clear orders in Supabase. Check delete permissions.')
    } finally {
      setClearBusy(false)
    }
  }

  const toggleStock = async (item: Item) => {
    const next = item.available === false
    setMenu((prev) => prev.map((m) => (m.id === item.id ? { ...m, available: next } : m)))
    await setItemAvailable(item.id, next)
  }

  if (checkingSession) {
    return <div className="min-h-screen bg-cream" />
  }

  if (!authed) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl border border-gold/40 bg-ivory p-7 shadow-2xl text-center">
          <RngcLogo className="mx-auto h-16 w-16" />
          <h1 className="mt-3 font-display text-3xl font-bold text-navy">
            Staff &amp; Kitchen Login
          </h1>
          <p className="mt-1 text-xs text-ink/70">
            Royal Nairobi Golf Club • Authorized Servers &amp; Kitchen Only
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-3 text-left">
            <label className="block text-xs font-semibold uppercase tracking-wider text-navy">
              Staff Password
            </label>
            <div className="relative">
              <Lock size={15} className="absolute left-3 top-3 text-ink/50" />
              <input
                type="password"
                value={loginPw}
                onChange={(e) => setLoginPw(e.target.value)}
                placeholder="Enter staff password"
                autoFocus
                className="w-full rounded-lg border border-navy/25 bg-cream py-2.5 pl-9 pr-3 text-sm"
              />
            </div>
            {loginErr && (
              <p role="alert" className="text-xs font-semibold text-red-700">
                {loginErr}
              </p>
            )}
            <button
              type="submit"
              disabled={loginBusy || !loginPw}
              className="w-full rounded-full bg-gold py-2.5 text-sm font-semibold text-navy hover:brightness-110 disabled:opacity-50"
            >
              {loginBusy ? 'Verifying...' : 'Unlock Dispatch Console'}
            </button>
          </form>
        </div>
      </div>
    )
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
      <div className="print:hidden"><TopBar staff /></div>
      <main className="mx-auto max-w-5xl p-4">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-navy/15 pb-3 print:hidden">
          <div className="flex flex-wrap gap-2">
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
            <button
              onClick={() => setTab('qr')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                tab === 'qr'
                  ? 'bg-navy text-gold shadow-sm'
                  : 'border border-navy/25 bg-ivory text-ink'
              }`}
            >
              QR Codes
            </button>
          </div>

          <div className="flex items-center gap-3">
            <p className="flex items-center gap-1.5 text-xs text-ink/75">
              <Radio size={14} className="text-navy" />
              {live ? 'Live via Supabase Realtime' : 'Demo mode: cross-tab sync'}
            </p>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1 rounded-full border border-navy/25 bg-ivory px-3 py-1.5 text-xs font-semibold text-navy hover:border-gold"
            >
              <LogOut size={13} />
              Lock
            </button>
          </div>
        </div>

        {tab === 'orders' ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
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

              {orders.length > 0 && (
                <button
                  onClick={() => {
                    setClearErr('')
                    setClearPw('')
                    setClearModalOpen(true)
                  }}
                  className="flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <Trash2 size={13} />
                  Clear All Orders
                </button>
              )}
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
                        <span className="mr-auto font-semibold">
                          {kes(o.total)}
                          {o.tip_kes ? (
                            <span className="ml-2 rounded-full bg-gold/25 px-2 py-0.5 text-xs text-navy">
                              + {kes(o.tip_kes)} tip
                            </span>
                          ) : null}
                        </span>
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
        ) : tab === 'qr' ? (
          <QrPrintTab />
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

      {/* Password-Protected Clear All Orders Modal */}
      {clearModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setClearModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-gold/40 bg-ivory p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-red-700">
                <ShieldAlert size={20} />
                <h3 className="font-display text-2xl font-bold">Clear All Orders?</h3>
              </div>
              <button aria-label="Close" onClick={() => setClearModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <p className="mt-2 text-xs text-ink/75">
              This will permanently clear all <strong>{orders.length}</strong> orders from the dispatch board. Enter the Staff Password to confirm.
            </p>
            <form onSubmit={handleConfirmClearAll} className="mt-4 space-y-3">
              <input
                type="password"
                value={clearPw}
                onChange={(e) => setClearPw(e.target.value)}
                placeholder="Re-enter staff password"
                autoFocus
                className="w-full rounded-lg border border-navy/25 bg-cream px-3 py-2 text-sm"
              />
              {clearErr && (
                <p role="alert" className="text-xs font-semibold text-red-700">
                  {clearErr}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setClearModalOpen(false)}
                  className="flex-1 rounded-full border border-navy/25 py-2 text-xs font-semibold text-navy"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={clearBusy || !clearPw}
                  className="flex-1 rounded-full bg-red-700 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  {clearBusy ? 'Clearing...' : 'Confirm Clear All'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
