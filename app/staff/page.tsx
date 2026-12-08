'use client'
import { useEffect, useRef, useState } from 'react'
import { BellRing, Check, Download, Lock, LogOut, Radio, Search, ShieldAlert, Star, Trash2, X } from 'lucide-react'
import TopBar from '@/components/TopBar'
import QrPrintTab from '@/components/QrPrintTab'
import RngcLogo from '@/components/RngcLogo'
import { clearAllOrders, listOrders, subscribe, setStatus, live } from '@/lib/orders'
import type { Order } from '@/lib/orders'
import { fetchMenu, setItemAvailable, subscribeMenu } from '@/lib/menuStock'
import { listWaiterCalls, resolveWaiterCall, subscribeWaiterCalls } from '@/lib/waiterCalls'
import type { WaiterCall } from '@/lib/waiterCalls'
import { listReviews, subscribeReviews } from '@/lib/reviews'
import type { ServiceReview } from '@/lib/reviews'
import type { Item } from '@/lib/data'
import { isDrinkName, kes } from '@/lib/data'

const STEPS = ['Preparing', 'Out for Delivery', 'Served']
const AREAS = ['All Areas', 'Clubhouse', 'Poolside', 'Café Side']
const STATIONS = ['All', 'Kitchen', 'Bar'] as const
const STAFF_TAB_KEY = 'rngc_staff_tab_unlocked'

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

function downloadShiftCsv(orders: Order[]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
  const headers = ['Order ID', 'Time', 'Area', 'Seat/Table', 'Customer', 'Method', 'Items', 'Tip (KES)', 'Total (KES)', 'Status']
  const rows = orders.map((o) => [
    o.id,
    new Date(o.created_at).toLocaleString('en-KE'),
    o.seating_area || 'Clubhouse',
    o.table_no,
    o.member_no ? `Member #${o.member_no}` : 'Guest',
    o.method === 'member_account' ? 'Member Card' : 'M-Pesa',
    o.items.map((i) => `${i.qty}x ${i.name}`).join('; '),
    o.tip_kes || 0,
    o.total,
    o.status,
  ])
  const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `rngc-shift-orders-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function Staff() {
  const [authed, setAuthed] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [loginPw, setLoginPw] = useState('')
  const [loginErr, setLoginErr] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [resetMode, setResetMode] = useState<'none' | 'send' | 'verify'>('none')
  const [otpMsg, setOtpMsg] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [newPw, setNewPw] = useState('')
  const [resetErr, setResetErr] = useState('')
  const [resetBusy, setResetBusy] = useState(false)

  const [tab, setTab] = useState<'orders' | 'stock' | 'qr'>('orders')
  const [orders, setOrders] = useState<Order[]>([])
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([])
  const [reviews, setReviews] = useState<ServiceReview[]>([])
  const [areaFilter, setAreaFilter] = useState('All Areas')
  const [station, setStation] = useState<(typeof STATIONS)[number]>('All')
  const [fresh, setFresh] = useState<string[]>([])
  const seen = useRef<Set<string> | null>(null)

  const [menu, setMenu] = useState<Item[]>([])
  const [stockSearch, setStockSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<'all' | 'out'>('all')

  const [clearModalOpen, setClearModalOpen] = useState(false)
  const [clearPw, setClearPw] = useState('')
  const [clearErr, setClearErr] = useState('')
  const [clearBusy, setClearBusy] = useState(false)
  const [statusErr, setStatusErr] = useState('')

  useEffect(() => {
    const tabUnlocked =
      typeof window !== 'undefined' && sessionStorage.getItem(STAFF_TAB_KEY) === '1'
    if (!tabUnlocked) {
      fetch('/api/staff/auth', { method: 'DELETE' }).catch(() => {})
      setAuthed(false)
      setCheckingSession(false)
      return
    }
    fetch('/api/staff/auth')
      .then((r) => r.json())
      .then((d: { ok?: boolean }) => {
        if (d.ok) {
          setAuthed(true)
        } else {
          sessionStorage.removeItem(STAFF_TAB_KEY)
        }
      })
      .catch(() => {})
      .finally(() => setCheckingSession(false))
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

  const loadCalls = async () => {
    const calls = await listWaiterCalls()
    setWaiterCalls(calls)
  }

  const loadReviews = async () => {
    const r = await listReviews()
    setReviews(r)
  }

  useEffect(() => {
    if (!authed) return
    loadOrders()
    loadMenu()
    loadCalls()
    loadReviews()
    const unsubOrders = subscribe(loadOrders)
    const unsubMenu = subscribeMenu(loadMenu)
    const unsubCalls = subscribeWaiterCalls(() => {
      beep()
      loadCalls()
    })
    const unsubReviews = subscribeReviews(loadReviews)
    return () => {
      unsubOrders()
      unsubMenu()
      unsubCalls()
      unsubReviews()
    }
  }, [authed])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginBusy(true)
    setLoginErr('')
    try {
      const ok = await verifyStaffPassword(loginPw)
      if (ok) {
        sessionStorage.setItem(STAFF_TAB_KEY, '1')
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

  const handleLogout = async () => {
    sessionStorage.removeItem(STAFF_TAB_KEY)
    await fetch('/api/staff/auth', { method: 'DELETE' }).catch(() => {})
    setAuthed(false)
    seen.current = null
  }

  const handleConfirmClearAll = async (e: React.FormEvent) => {
    e.preventDefault()
    setClearBusy(true)
    setClearErr('')
    try {
      await clearAllOrders(clearPw)
      setOrders([])
      seen.current = new Set()
      setClearModalOpen(false)
      setClearPw('')
    } catch (err) {
      setClearErr(
        err instanceof Error ? err.message : 'Incorrect password. Order list was NOT cleared.'
      )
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

          {resetMode === 'none' ? (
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
                  className="w-full rounded-md border border-navy/25 bg-cream py-2.5 pl-9 pr-3 text-sm"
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
                className="w-full rounded-md bg-gold py-2.5 text-sm font-semibold text-navy hover:brightness-110 disabled:opacity-50"
              >
                {loginBusy ? 'Verifying...' : 'Unlock Dispatch Console'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetErr('')
                  setOtpMsg('')
                  setResetMode('send')
                }}
                className="w-full pt-1 text-center text-xs font-medium text-navy/75 underline underline-offset-2 hover:text-navy"
              >
                Change / Reset Password via Manager Phone OTP
              </button>
            </form>
          ) : resetMode === 'send' ? (
            <div className="mt-6 space-y-3 text-left">
              <p className="text-xs text-ink/75">
                Send a 6-digit verification OTP to the <strong>Club Manager&apos;s phone</strong> to set a new staff password.
              </p>
              {resetErr && (
                <p role="alert" className="text-xs font-semibold text-red-700">
                  {resetErr}
                </p>
              )}
              <button
                type="button"
                disabled={resetBusy}
                onClick={async () => {
                  setResetBusy(true)
                  setResetErr('')
                  try {
                    const res = await fetch('/api/staff/otp', { method: 'POST' })
                    const d = (await res.json()) as {
                      ok?: boolean
                      message?: string
                      error?: string
                    }
                    if (!res.ok || !d.ok) {
                      setResetErr(d.error || 'Failed to send OTP.')
                    } else {
                      setOtpMsg(d.message || 'OTP sent.')
                      setResetMode('verify')
                    }
                  } catch {
                    setResetErr('Network error sending OTP.')
                  } finally {
                    setResetBusy(false)
                  }
                }}
                className="w-full rounded-md bg-navy py-2.5 text-sm font-semibold text-gold disabled:opacity-50"
              >
                {resetBusy ? 'Sending OTP...' : 'Send OTP to Manager Phone'}
              </button>
              <button
                type="button"
                onClick={() => setResetMode('none')}
                className="w-full text-center text-xs text-ink/70 underline"
              >
                Back to Login
              </button>
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                setResetBusy(true)
                setResetErr('')
                try {
                  const res = await fetch('/api/staff/otp', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ otp: otpCode, newPassword: newPw }),
                  })
                  const d = (await res.json()) as { ok?: boolean; error?: string }
                  if (!res.ok || !d.ok) {
                    setResetErr(d.error || 'Could not update password.')
                  } else {
                    sessionStorage.setItem(STAFF_TAB_KEY, '1')
                    setResetMode('none')
                    setOtpCode('')
                    setNewPw('')
                    setAuthed(true)
                  }
                } catch {
                  setResetErr('Network error verifying OTP.')
                } finally {
                  setResetBusy(false)
                }
              }}
              className="mt-6 space-y-3 text-left"
            >
              {otpMsg && (
                <p className="rounded-md border border-gold/50 bg-gold/15 px-3 py-2 text-xs font-medium text-navy">
                  {otpMsg}
                </p>
              )}
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="6-digit OTP"
                className="w-full rounded-md border border-navy/25 bg-cream px-3 py-2 text-sm tracking-widest"
              />
              <input
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New staff password (min 6 chars)"
                className="w-full rounded-md border border-navy/25 bg-cream px-3 py-2 text-sm"
              />
              {resetErr && (
                <p role="alert" className="text-xs font-semibold text-red-700">
                  {resetErr}
                </p>
              )}
              <button
                type="submit"
                disabled={resetBusy || otpCode.length !== 6 || newPw.length < 6}
                className="w-full rounded-md bg-gold py-2.5 text-sm font-semibold text-navy disabled:opacity-50"
              >
                {resetBusy ? 'Updating...' : 'Verify OTP & Update Password'}
              </button>
              <button
                type="button"
                onClick={() => setResetMode('none')}
                className="w-full text-center text-xs text-ink/70 underline"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      </div>
    )
  }

  // Shift totals
  const totalRevenue = orders.reduce((s, o) => s + o.total, 0)
  const mpesaTotal = orders
    .filter((o) => o.method !== 'member_account')
    .reduce((s, o) => s + o.total, 0)
  const memberTotal = orders
    .filter((o) => o.method === 'member_account')
    .reduce((s, o) => s + o.total, 0)
  const totalTips = orders.reduce((s, o) => s + (o.tip_kes || 0), 0)
  const voteCount = reviews.length
  const avgRating = voteCount ? (reviews.reduce((s, r) => s + r.rating, 0) / voteCount).toFixed(1) : '—'

  const visibleOrders = orders.filter((o) => {
    if (areaFilter !== 'All Areas' && (o.seating_area || 'Clubhouse') !== areaFilter) {
      return false
    }
    if (station === 'Bar') return o.items.some((i) => isDrinkName(i.name))
    if (station === 'Kitchen') return o.items.some((i) => !isDrinkName(i.name))
    return true
  })

  const newOrders = visibleOrders
    .filter((o) => o.status === 'New')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  const recordedOrders = visibleOrders.filter((o) => o.status !== 'New')
  const seatKey = (o: Order) => `${o.seating_area || 'Clubhouse'} • #${o.table_no}`
  const seats = [...new Set(recordedOrders.map(seatKey))].sort()

  const soldOutCount = menu.filter((m) => m.available === false).length
  const filteredStock = menu.filter((m) => {
    if (stockFilter === 'out' && m.available !== false) return false
    if (!stockSearch.trim()) return true
    const q = stockSearch.toLowerCase()
    return m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
  })

  return (
    <div className="min-h-screen">
      <div className="print:hidden">
        <TopBar staff />
      </div>
      <main className="mx-auto max-w-5xl p-4">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-navy/15 pb-3 print:hidden">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setTab('orders')}
              className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                tab === 'orders'
                  ? 'bg-navy text-gold shadow-sm'
                  : 'border border-navy/25 bg-ivory text-ink'
              }`}
            >
              Live Orders ({orders.filter((o) => o.status !== 'Served').length})
            </button>
            <button
              onClick={() => setTab('stock')}
              className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                tab === 'stock'
                  ? 'bg-navy text-gold shadow-sm'
                  : 'border border-navy/25 bg-ivory text-ink'
              }`}
            >
              Menu Stock {soldOutCount > 0 ? `(${soldOutCount} Sold Out)` : ''}
            </button>
            <button
              onClick={() => setTab('qr')}
              className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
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
              className="flex items-center gap-1 rounded-md border border-navy/25 bg-ivory px-3 py-1.5 text-xs font-semibold text-navy hover:border-gold"
            >
              <LogOut size={13} />
              Lock
            </button>
          </div>
        </div>

        {tab === 'orders' ? (
          <>
            {/* Waiter Call Pings */}
            {waiterCalls.length > 0 && (
              <div className="mb-5 space-y-2">
                {waiterCalls.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-gold bg-gold/15 px-4 py-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                      <BellRing size={16} className="text-navy animate-pulse" />
                      <span>
                        {c.seating_area} • #{c.table_no} — {c.note}
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        await resolveWaiterCall(c.id)
                        loadCalls()
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-navy px-3 py-1 text-xs font-semibold text-gold"
                    >
                      <Check size={13} />
                      Attended
                    </button>
                  </div>
                ))}
              </div>
            )}

            {statusErr && (
              <div role="alert" className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
                {statusErr}
              </div>
            )}
            {/* Shift Sales & Tips Summary Strip */}
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-navy/15 bg-ivory p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink/60">
                  Shift Revenue
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">
                  {kes(totalRevenue)}
                </p>
              </div>
              <div className="rounded-xl border border-navy/15 bg-ivory p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink/60">
                  M-Pesa Sales
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">
                  {kes(mpesaTotal)}
                </p>
              </div>
              <div className="rounded-xl border border-navy/15 bg-ivory p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink/60">
                  Member Billing
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">
                  {kes(memberTotal)}
                </p>
              </div>
              <div className="rounded-xl border border-gold/50 bg-gold/10 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-navy/75">
                  Server Tips Pool
                </p>
                <p className="mt-1 font-display text-2xl font-bold text-navy">
                  {kes(totalTips)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl border border-gold/50 bg-ivory p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink/60">
                  Service Rating
                </p>
                <p className="mt-1 flex items-center gap-1 font-display text-2xl font-bold text-navy">
                  <Star size={18} className="fill-gold text-gold" />
                  {avgRating}
                  <span className="ml-1 font-body text-xs font-normal text-ink/65">
                    ({voteCount} {voteCount === 1 ? 'vote' : 'votes'})
                  </span>
                </p>
              </div>
            </div>

            {/* Area & Station Filters + CSV & Clear Actions */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {AREAS.map((a) => (
                    <button
                      key={a}
                      onClick={() => setAreaFilter(a)}
                      className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                        areaFilter === a
                          ? 'border-gold bg-gold text-navy'
                          : 'border-navy/25 bg-ivory text-ink'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
                <span className="text-navy/25">|</span>
                <div className="flex gap-1">
                  {STATIONS.map((st) => (
                    <button
                      key={st}
                      onClick={() => setStation(st)}
                      className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                        station === st
                          ? 'border-navy bg-navy text-gold'
                          : 'border-navy/25 bg-ivory text-ink'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {orders.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => downloadShiftCsv(orders)}
                    className="flex items-center gap-1.5 rounded-md border border-navy/25 bg-ivory px-3.5 py-1.5 text-xs font-semibold text-navy hover:border-gold"
                  >
                    <Download size={13} />
                    Export CSV
                  </button>
                  <button
                    onClick={() => {
                      setClearErr('')
                      setClearPw('')
                      setClearModalOpen(true)
                    }}
                    className="flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 size={13} />
                    Clear All
                  </button>
                </div>
              )}
            </div>

            {/* Pinned New Orders Spotlight (stays at top until server clicks Recorded) */}
            {newOrders.length > 0 && (
              <section className="mb-8 rounded-2xl border-2 border-gold bg-gold/10 p-5 shadow-md">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-display text-2xl font-bold text-navy">
                    New Orders — Tap to Record ({newOrders.length})
                  </h2>
                  <span className="rounded-md bg-navy px-3 py-1 text-xs font-bold text-gold animate-pulse">
                    INCOMING
                  </span>
                </div>
                <div className="space-y-3">
                  {newOrders.map((o) => {
                    const displayItems =
                      station === 'Bar'
                        ? o.items.filter((i) => isDrinkName(i.name))
                        : station === 'Kitchen'
                        ? o.items.filter((i) => !isDrinkName(i.name))
                        : o.items
                    return (
                      <article
                        key={o.id}
                        className="rounded-xl border-2 border-navy/25 bg-ivory p-5 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="rounded-md bg-gold px-3 py-0.5 text-xs font-bold text-navy">
                            NEW
                          </span>
                          <span className="font-display text-xl font-bold text-navy">
                            {o.seating_area || 'Clubhouse'} • #{o.table_no}
                          </span>
                          <span className="text-xs text-ink/70">
                            {o.member_no ? `Member #${o.member_no}` : 'Guest'} •{' '}
                            {o.method === 'member_account' ? 'Member card' : 'M-Pesa'}
                          </span>
                          <span className="ml-auto text-xs font-semibold text-ink/70">
                            {new Date(o.created_at).toLocaleTimeString('en-KE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="mt-3 text-base font-bold text-navy">
                          {displayItems.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                        </p>
                        {displayItems
                          .filter((i) => i.notes)
                          .map((i, k) => (
                            <p key={k} className="mt-1 text-sm text-ink/75">
                              {i.name}: {i.notes}
                            </p>
                          ))}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-navy/10 pt-3">
                          <span className="text-base font-bold text-navy">
                            {kes(o.total)}
                            {o.tip_kes ? (
                              <span className="ml-2 rounded-md bg-gold/25 px-2.5 py-0.5 text-xs text-navy">
                                + {kes(o.tip_kes)} tip
                              </span>
                            ) : null}
                          </span>
                          <button
                            onClick={async () => {
                              setStatusErr('')
                              setOrders((cur) =>
                                cur.map((x) => (x.id === o.id ? { ...x, status: 'Preparing' } : x))
                              )
                              try {
                                await setStatus(o.id, 'Preparing')
                              } catch (err) {
                                setOrders((cur) =>
                                  cur.map((x) => (x.id === o.id ? { ...x, status: 'New' } : x))
                                )
                                setStatusErr(
                                  err instanceof Error ? err.message : 'Failed to record order'
                                )
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md bg-navy px-5 py-2.5 text-sm font-semibold text-gold shadow-sm hover:brightness-110"
                          >
                            <Check size={16} />
                            Recorded • Start Preparing
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              </section>
            )}

            {!seats.length && !newOrders.length && (
              <p className="py-10 text-center">
                No paid orders in this view. New orders appear here the moment they are paid.
              </p>
            )}

            {seats.map((seat) => (
              <section key={seat} className="mb-6">
                <h2 className="font-display text-3xl font-bold text-navy">{seat}</h2>
                {recordedOrders
                  .filter((o) => seatKey(o) === seat)
                  .map((o) => {
                    const displayItems =
                      station === 'Bar'
                        ? o.items.filter((i) => isDrinkName(i.name))
                        : station === 'Kitchen'
                        ? o.items.filter((i) => !isDrinkName(i.name))
                        : o.items

                    return (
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
                            {o.method === 'member_account' ? 'Member card' : 'M-Pesa'}
                          </span>
                          <span className="ml-auto">
                            {new Date(o.created_at).toLocaleTimeString('en-KE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </p>
                        <p className="mt-2 font-semibold">
                          {displayItems.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                        </p>
                        {displayItems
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
                              <span className="ml-2 rounded-md bg-gold/25 px-2 py-0.5 text-xs text-navy">
                                + {kes(o.tip_kes)} tip
                              </span>
                            ) : null}
                          </span>
                          {STEPS.map((s) => (
                            <button
                              key={s}
                              onClick={async () => {
                                setStatusErr('')
                                const prev = o.status
                                setOrders((cur) => cur.map((x) => (x.id === o.id ? { ...x, status: s } : x)))
                                try {
                                  await setStatus(o.id, s)
                                } catch (err) {
                                  setOrders((cur) => cur.map((x) => (x.id === o.id ? { ...x, status: prev } : x)))
                                  setStatusErr(err instanceof Error ? err.message : 'Failed to update status')
                                }
                              }}
                              className={`rounded-md border px-3 py-1 text-sm ${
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
                    )
                  })}
              </section>
            ))}

            {reviews.length > 0 && (
              <section className="mt-8 border-t border-navy/15 pt-6">
                <h2 className="font-display text-2xl font-bold text-navy">
                  Guest Service Reviews ({voteCount} • Avg {avgRating} ★)
                </h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {reviews.slice(0, 12).map((r) => (
                    <div
                      key={r.id}
                      className={`rounded-xl border p-4 ${
                        r.rating <= 2
                          ? 'border-red-300 bg-red-50/70'
                          : 'border-navy/15 bg-ivory'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-navy">
                          {r.seating_area} • #{r.table_no}
                        </span>
                        <span className="flex items-center gap-0.5 text-gold">
                          {Array.from({ length: 5 }, (_, idx) => (
                            <Star
                              key={idx}
                              size={13}
                              className={idx < r.rating ? 'fill-gold text-gold' : 'text-navy/20'}
                            />
                          ))}
                        </span>
                      </div>
                      <p className="mt-2 text-sm text-ink/85">
                        {r.comment ? r.comment : <span className="italic text-ink/50">No written comment</span>}
                      </p>
                      <p className="mt-1.5 text-[11px] text-ink/55">
                        {new Date(r.created_at).toLocaleString('en-KE', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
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
                  className="w-full rounded-md border border-navy/25 bg-ivory py-2 pl-9 pr-4 text-sm"
                />
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setStockFilter('all')}
                  className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${
                    stockFilter === 'all'
                      ? 'border-gold bg-gold text-navy'
                      : 'border-navy/25 bg-ivory'
                  }`}
                >
                  All ({menu.length})
                </button>
                <button
                  onClick={() => setStockFilter('out')}
                  className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${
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
                      className={`shrink-0 rounded-md px-3.5 py-1.5 text-xs font-bold transition ${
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
                  className="flex-1 rounded-md border border-navy/25 py-2 text-xs font-semibold text-navy"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={clearBusy || !clearPw}
                  className="flex-1 rounded-md bg-red-700 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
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
