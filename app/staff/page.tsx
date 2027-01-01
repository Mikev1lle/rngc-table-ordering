'use client'
import { useEffect, useRef, useState } from 'react'
import { BellRing, Calendar, Check, Download, Lock, LogOut, Radio, Search, ShieldAlert, Star, Trash2, X } from 'lucide-react'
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
import { listReservations, subscribeReservations, updateReservationStatus } from '@/lib/reservations'
import type { Reservation, ReservationStatus } from '@/lib/reservations'
import type { Item } from '@/lib/data'
import { isDrinkName, kes } from '@/lib/data'
import { hapticError } from '@/lib/haptics'

const STEPS = ['Preparing', 'Out for Delivery', 'Served']
const AREAS = ['All Areas', 'Clubhouse', 'Poolside']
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

  const [tab, setTab] = useState<'orders' | 'reservations' | 'stock' | 'qr'>('orders')
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([])
  const [reviews, setReviews] = useState<ServiceReview[]>([])
  const [areaFilter, setAreaFilter] = useState('All Areas')
  const [station, setStation] = useState<(typeof STATIONS)[number]>('All')
  const [fresh, setFresh] = useState<string[]>([])
  const [now, setNow] = useState(() => Date.now())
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
    try {
      const o = await listOrders(),
        prev = seen.current
      const n = prev ? o.filter((x) => !prev.has(x.id)) : []
      seen.current = new Set(o.map((x) => x.id))
      setOrders(o)
      setStatusErr('')
      if (n.length) {
        beep()
        setFresh(n.map((x) => x.id))
        setTimeout(() => setFresh([]), 5000)
      }
    } catch (error) {
      setStatusErr(error instanceof Error ? error.message : 'Could not load live orders.')
    }
  }

  const loadMenu = async () => {
    const items = await fetchMenu()
    setMenu(items)
  }

  const loadCalls = async () => {
    try {
      const calls = await listWaiterCalls()
      setWaiterCalls(calls)
    } catch (error) {
      setStatusErr(error instanceof Error ? error.message : 'Could not load waiter calls.')
    }
  }

  const loadReviews = async () => {
    const r = await listReviews()
    setReviews(r)
  }

  const loadReservations = async () => {
    try {
      const list = await listReservations()
      setReservations(list)
    } catch (error) {
      setStatusErr(error instanceof Error ? error.message : 'Could not load reservations.')
    }
  }

  useEffect(() => {
    if (!authed) return
    loadOrders()
    loadMenu()
    loadCalls()
    loadReviews()
    loadReservations()
    const unsubOrders = subscribe(loadOrders)
    const unsubMenu = subscribeMenu(loadMenu)
    const unsubCalls = subscribeWaiterCalls(() => {
      loadCalls()
    })
    const unsubReviews = subscribeReviews(loadReviews)
    const unsubReservations = subscribeReservations(() => {
      loadReservations()
    })
    const timer = setInterval(() => setNow(Date.now()), 30000)
    return () => {
      clearInterval(timer)
      unsubOrders()
      unsubMenu()
      unsubCalls()
      unsubReviews()
      unsubReservations()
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
        hapticError()
      }
    } catch {
      setLoginErr('Unable to verify password. Try again.')
      hapticError()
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
      hapticError()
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
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy via-[#123866] to-navy-dark p-4">
        <div className="w-full max-w-sm rounded-3xl border border-gold/45 bg-cream p-7 text-center shadow-2xl sm:p-8">
          <RngcLogo className="mx-auto h-16 w-16" />
          <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.2em] text-gold-text">Royal Nairobi • Staff Quarters</p>
          <h1 className="mt-2 font-display text-3xl font-bold text-navy">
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
                  onChange={(e) => { setLoginPw(e.target.value); setLoginErr('') }}
                  placeholder="Enter staff password"
                  autoFocus
                  className={`w-full rounded-md border border-navy/25 bg-cream py-2.5 pl-9 pr-3 text-sm ${loginErr ? 'auth-shake' : ''}`}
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
                      hapticError()
                    } else {
                      setOtpMsg(d.message || 'OTP sent.')
                      setResetMode('verify')
                    }
                  } catch {
                    setResetErr('Network error sending OTP.')
                    hapticError()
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
                    hapticError()
                  } else {
                    sessionStorage.setItem(STAFF_TAB_KEY, '1')
                    setResetMode('none')
                    setOtpCode('')
                    setNewPw('')
                    setAuthed(true)
                  }
                } catch {
                  setResetErr('Network error verifying OTP.')
                  hapticError()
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
                onChange={(e) => { setOtpCode(e.target.value.replace(/\D/g, '')); setResetErr('') }}
                placeholder="6-digit OTP"
                className={`w-full rounded-md border border-navy/25 bg-cream px-3 py-2 text-sm tracking-widest ${resetErr ? 'auth-shake' : ''}`}
              />
              <input
                type="password"
                value={newPw}
                onChange={(e) => { setNewPw(e.target.value); setResetErr('') }}
                placeholder="New staff password (min 6 chars)"
                className={`w-full rounded-md border border-navy/25 bg-cream px-3 py-2 text-sm ${resetErr ? 'auth-shake' : ''}`}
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

  const byNewest = (a: Order, b: Order) =>
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  const newOrders = visibleOrders.filter((o) => o.status === 'New').sort(byNewest)
  const preparingOrders = visibleOrders.filter((o) => o.status === 'Preparing').sort(byNewest)
  const outOrders = visibleOrders.filter((o) => o.status === 'Out for Delivery').sort(byNewest)
  const servedOrders = visibleOrders.filter((o) => o.status === 'Served').sort(byNewest)

  const elapsedMin = (createdAt: string) =>
    Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60000))
  const isLate = (o: Order) => o.status !== 'Served' && elapsedMin(o.created_at) >= 12
  const activeOrders = [...newOrders, ...preparingOrders, ...outOrders]
  const runningLateCount = activeOrders.filter(isLate).length

  const orderForName = (o: Order): string | null => {
    const firstNotes = o.items[0]?.notes || ''
    const m = firstNotes.match(/For:\s*([^•]+)/i)
    return m ? m[1].trim() : null
  }

  const stripForPrefix = (notes: string) =>
    notes
      .split('•')
      .map((part) => part.trim())
      .filter((part) => part && !/^For:/i.test(part))
      .join(' • ')

  const stationTag = (o: Order) => {
    const hasBar = o.items.some((i) => isDrinkName(i.name))
    const hasKitchen = o.items.some((i) => !isDrinkName(i.name))
    if (hasBar && hasKitchen) return 'Kitchen & Bar'
    return hasBar ? 'Bar' : 'Kitchen'
  }

  const moveOrder = async (o: Order, nextStatus: string) => {
    setStatusErr('')
    const prev = o.status
    setOrders((cur) => cur.map((x) => (x.id === o.id ? { ...x, status: nextStatus } : x)))
    try {
      await setStatus(o.id, nextStatus)
    } catch (err) {
      setOrders((cur) => cur.map((x) => (x.id === o.id ? { ...x, status: prev } : x)))
      setStatusErr(err instanceof Error ? err.message : 'Failed to update status')
    }
  }

  const filterDisplayItems = (o: Order) =>
    station === 'Bar'
      ? o.items.filter((i) => isDrinkName(i.name))
      : station === 'Kitchen'
      ? o.items.filter((i) => !isDrinkName(i.name))
      : o.items

  const soldOutCount = menu.filter((m) => m.available === false).length
  const filteredStock = menu.filter((m) => {
    if (stockFilter === 'out' && m.available !== false) return false
    if (!stockSearch.trim()) return true
    const q = stockSearch.toLowerCase()
    return m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q)
  })

  return (
    <div className="min-h-screen bg-cream">
      <div className="print:hidden">
        <TopBar staff />
      </div>
      <main className="mx-auto max-w-7xl p-4 sm:p-6">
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
              onClick={() => setTab('reservations')}
              className={`rounded-md px-4 py-2 text-sm font-semibold transition ${
                tab === 'reservations'
                  ? 'bg-navy text-gold shadow-sm'
                  : 'border border-navy/25 bg-ivory text-ink'
              }`}
            >
              Reservations ({reservations.filter((r) => r.status === 'Pending' || r.status === 'Confirmed').length})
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
                        setStatusErr('')
                        try {
                          await resolveWaiterCall(c.id)
                          setWaiterCalls((prev) => prev.filter((x) => x.id !== c.id))
                        } catch (e) {
                          setStatusErr(e instanceof Error ? e.message : 'Could not mark attended')
                        }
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
            {/* Staff Board Header + 3 KPI Cards */}
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-text">
                  ROYAL NAIROBI • STAFF QUARTERS
                </p>
                <h2 className="font-display tracking-tight text-4xl font-bold text-navy">Live orders</h2>
                <p className="mt-1 text-sm text-ink/65">Kitchen and bar dispatch from the club floor.</p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                <div className="min-w-[100px] rounded-xl border border-navy/15 bg-white px-4 py-2.5 shadow-sm">
                  <p className="font-display text-2xl font-bold text-navy">
                    {activeOrders.length}
                  </p>
                  <p className="text-[11px] font-medium text-ink/65">Active orders</p>
                </div>
                <div
                  className={`min-w-[100px] rounded-xl border px-4 py-2.5 shadow-sm ${
                    runningLateCount > 0
                      ? 'border-red-900 bg-red-900 text-white'
                      : 'border-navy/15 bg-white text-navy'
                  }`}
                >
                  <p className="font-display text-2xl font-bold">{runningLateCount}</p>
                  <p
                    className={`text-[11px] font-medium ${
                      runningLateCount > 0 ? 'text-white/85' : 'text-ink/65'
                    }`}
                  >
                    Running late
                  </p>
                </div>
                <div className="min-w-[100px] rounded-xl border border-navy/15 bg-white px-4 py-2.5 shadow-sm">
                  <p className="font-display text-2xl font-bold text-navy">
                    {servedOrders.length}
                  </p>
                  <p className="text-[11px] font-medium text-ink/65">Served today</p>
                </div>
              </div>
            </div>

            {/* Area & Station Pill Filters + Shift CSV/Clear Actions */}
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-medium text-ink/60">Area</span>
                  {AREAS.map((a) => {
                    const label = a === 'All Areas' ? 'All' : a
                    return (
                      <button
                        key={a}
                        onClick={() => setAreaFilter(a)}
                        className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                          areaFilter === a
                            ? 'border-navy bg-navy text-ivory shadow-sm'
                            : 'border-navy/20 bg-white text-ink hover:border-gold'
                        }`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-medium text-ink/60">Station</span>
                  {STATIONS.map((st) => (
                    <button
                      key={st}
                      onClick={() => setStation(st)}
                      className={`rounded-full border px-3.5 py-1 text-xs font-semibold transition ${
                        station === st
                          ? 'border-navy bg-navy text-ivory shadow-sm'
                          : 'border-navy/20 bg-white text-ink hover:border-gold'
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
                    className="flex items-center gap-1.5 rounded-full border border-navy/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-navy hover:border-gold"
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
                    className="flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 size={13} />
                    Clear All
                  </button>
                </div>
              )}
            </div>

            {/* Compact Shift Sales & Tips Strip */}
            <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-xl border border-navy/10 bg-white px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">
                  Shift Revenue
                </p>
                <p className="mt-0.5 font-display tracking-tight text-xl font-bold text-navy">
                  {kes(totalRevenue)}
                </p>
              </div>
              <div className="rounded-xl border border-navy/10 bg-white px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">
                  M-Pesa Sales
                </p>
                <p className="mt-0.5 font-display tracking-tight text-xl font-bold text-navy">
                  {kes(mpesaTotal)}
                </p>
              </div>
              <div className="rounded-xl border border-navy/10 bg-white px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">
                  Member Billing
                </p>
                <p className="mt-0.5 font-display tracking-tight text-xl font-bold text-navy">
                  {kes(memberTotal)}
                </p>
              </div>
              <div className="rounded-xl border border-gold/40 bg-gold/10 px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-navy/75">
                  Server Tips Pool
                </p>
                <p className="mt-0.5 font-display tracking-tight text-xl font-bold text-navy">
                  {kes(totalTips)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl border border-navy/10 bg-white px-3.5 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/55">
                  Service Rating
                </p>
                <p className="mt-0.5 flex items-center gap-1 font-display tracking-tight text-xl font-bold text-navy">
                  <Star size={16} className="fill-gold text-gold" />
                  {avgRating}
                  <span className="ml-1 font-body text-[11px] font-normal text-ink/60">
                    ({voteCount})
                  </span>
                </p>
              </div>
            </div>

            {/* 3-Column Kanban Order Board */}
            <div className="grid gap-4 lg:grid-cols-3 items-start">
              {(
                [
                  { key: 'New', title: 'New', list: newOrders },
                  { key: 'Preparing', title: 'Preparing', list: preparingOrders },
                  { key: 'Out for Delivery', title: 'Out for delivery', list: outOrders },
                ] as const
              ).map((col) => (
                <section
                  key={col.key}
                  className="rounded-2xl border border-navy/10 bg-[#F3EFE6] p-3.5"
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <h3 className="text-sm font-bold text-navy">{col.title}</h3>
                    <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-navy px-2 text-xs font-bold text-ivory">
                      {col.list.length}
                    </span>
                  </div>

                  {col.list.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-navy/15 bg-white/60 py-8 text-center text-xs text-ink/55">
                      No orders in {col.title.toLowerCase()}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {col.list.map((o) => {
                        const mins = elapsedMin(o.created_at)
                        const late = mins >= 12
                        const displayItems = filterDisplayItems(o)
                        const specialNotes = displayItems
                          .map((i) => stripForPrefix(i.notes || ''))
                          .filter((n) => n && /allergy|nut|waiter:/i.test(n))

                        return (
                          <article
                            key={o.id}
                            className={`rounded-xl border bg-white p-4 shadow-sm ${
                              fresh.includes(o.id)
                                ? 'flash border-gold'
                                : late
                                ? 'border-red-300'
                                : 'border-navy/10'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h4 className="font-display tracking-tight text-xl font-bold text-navy">
                                  {o.seating_area || 'Clubhouse'} #{o.table_no}
                                </h4>
                                {orderForName(o) && (
                                  <p className="text-xs font-semibold text-gold-text">
                                    Table for {orderForName(o)}
                                  </p>
                                )}
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  late
                                    ? 'bg-red-900 text-white'
                                    : mins >= 5
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-navy/10 text-navy'
                                }`}
                              >
                                {mins} min{late ? ', Late' : ''}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink/65">
                              <span className="rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold text-ivory">
                                {o.paid ? 'PAID' : 'UNPAID'}
                              </span>
                              <span>
                                {o.member_no ? `Member #${o.member_no}` : 'Guest'},{' '}
                                {o.method === 'member_account' ? 'Member card' : 'M-Pesa'}
                              </span>
                              <span>
                                Placed{' '}
                                {new Date(o.created_at).toLocaleTimeString('en-KE', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              <span className="rounded bg-navy/5 px-1.5 py-0.5 font-semibold text-navy">
                                {stationTag(o)}
                              </span>
                            </div>

                            <div className="mt-3 space-y-1.5">
                              {displayItems.map((item, idx) => (
                                <div key={idx}>
                                  <p className="text-xs font-bold text-navy">
                                    {item.qty}x {item.name}
                                  </p>
                                  {stripForPrefix(item.notes || '') &&
                                    !/allergy|nut|waiter:/i.test(item.notes || '') && (
                                      <p className="text-[11px] text-ink/65">
                                        {stripForPrefix(item.notes || '')}
                                      </p>
                                    )}
                                </div>
                              ))}
                            </div>

                            {specialNotes.length > 0 && (
                              <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-950">
                                {specialNotes.join(' • ')}
                              </div>
                            )}

                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-navy">{kes(o.total)}</span>
                              {o.tip_kes ? (
                                <span className="rounded bg-gold/25 px-2 py-0.5 text-[11px] font-semibold text-navy">
                                  + {kes(o.tip_kes)} tip
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-3 flex items-center gap-2">
                              {col.key === 'New' && (
                                <button
                                  onClick={() => moveOrder(o, 'Preparing')}
                                  className="w-full rounded-lg bg-navy py-2 text-xs font-semibold text-ivory transition hover:brightness-110"
                                >
                                  Start preparing
                                </button>
                              )}
                              {col.key === 'Preparing' && (
                                <>
                                  <button
                                    onClick={() => moveOrder(o, 'New')}
                                    className="rounded-lg border border-navy/20 bg-white px-3 py-2 text-xs font-semibold text-navy hover:border-navy"
                                  >
                                    Undo
                                  </button>
                                  <button
                                    onClick={() => moveOrder(o, 'Out for Delivery')}
                                    className="flex-1 rounded-lg bg-gold py-2 text-xs font-semibold text-navy transition hover:brightness-105"
                                  >
                                    Send out for delivery
                                  </button>
                                </>
                              )}
                              {col.key === 'Out for Delivery' && (
                                <>
                                  <button
                                    onClick={() => moveOrder(o, 'Preparing')}
                                    className="rounded-lg border border-navy/20 bg-white px-3 py-2 text-xs font-semibold text-navy hover:border-navy"
                                  >
                                    Undo
                                  </button>
                                  <button
                                    onClick={() => moveOrder(o, 'Served')}
                                    className="flex-1 rounded-lg bg-emerald-700 py-2 text-xs font-semibold text-white transition hover:brightness-110"
                                  >
                                    Mark served
                                  </button>
                                </>
                              )}
                            </div>
                          </article>
                        )
                      })}
                    </div>
                  )}
                </section>
              ))}
            </div>

            {/* Served Section (Full Width Below) */}
            <section className="mt-5 rounded-2xl border border-navy/10 bg-[#F3EFE6] p-3.5">
              <div className="mb-3 flex items-center justify-between px-1">
                <h3 className="text-sm font-bold text-navy">Served</h3>
                <span className="flex h-6 min-w-[24px] items-center justify-center rounded-full bg-navy px-2 text-xs font-bold text-ivory">
                  {servedOrders.length}
                </span>
              </div>

              {servedOrders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-navy/15 bg-white/60 py-6 text-center text-xs text-ink/55">
                  No served orders yet today.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {servedOrders.map((o) => {
                    const displayItems = filterDisplayItems(o)
                    return (
                      <article
                        key={o.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-navy/10 bg-white p-4 shadow-sm"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-display text-lg font-bold text-navy">
                              {o.seating_area || 'Clubhouse'} #{o.table_no}
                              {orderForName(o) ? ` · Table for ${orderForName(o)}` : ''}
                            </h4>
                            <span className="rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold text-ivory">
                              PAID
                            </span>
                            <span className="text-[11px] text-ink/65">
                              {o.member_no ? `Member #${o.member_no}` : 'Guest'},{' '}
                              {o.method === 'member_account' ? 'Member card' : 'M-Pesa'} &bull; Placed{' '}
                              {new Date(o.created_at).toLocaleTimeString('en-KE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <span className="rounded bg-navy/5 px-1.5 py-0.5 text-[11px] font-semibold text-navy">
                              {stationTag(o)}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-navy">
                            {displayItems.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                          </p>
                          <p className="text-sm font-bold text-navy">
                            {kes(o.total)}
                            {o.tip_kes ? (
                              <span className="ml-2 rounded bg-gold/25 px-2 py-0.5 text-[11px] font-semibold text-navy">
                                + {kes(o.tip_kes)} tip
                              </span>
                            ) : null}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="rounded-full bg-navy/10 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                            {elapsedMin(o.created_at)} min
                          </span>
                          <button
                            onClick={() => moveOrder(o, 'Out for Delivery')}
                            className="rounded-lg border border-navy/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-navy hover:border-gold"
                          >
                            Reopen
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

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
        ) : tab === 'reservations' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink/60">
                  Table Bookings
                </p>
                <h2 className="font-display text-2xl font-bold text-navy">
                  Upcoming Reservations
                </h2>
              </div>
            </div>
            {reservations.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-navy/20 bg-ivory p-10 text-center text-sm text-ink/60">
                No table reservations yet. Guest bookings from the menu appear here live.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {reservations.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-navy/15 bg-ivory p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-bold text-navy">{r.guest_name}</p>
                        <p className="text-xs font-semibold text-gold-text">
                          {r.seating_area} &bull; {r.guests} {r.guests === 1 ? 'guest' : 'guests'}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          r.status === 'Confirmed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'Seated'
                            ? 'bg-navy text-gold'
                            : r.status === 'Cancelled'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-gold/25 text-navy'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <div className="mt-3 space-y-1 text-xs text-ink/80">
                      <p className="flex items-center gap-1.5 font-semibold text-navy">
                        <Calendar size={13} />
                        {r.reserve_date} &bull; {r.reserve_time} ({r.meal_period})
                      </p>
                      {r.phone && <p>Phone: {r.phone}</p>}
                      {r.member_no && <p>Member #{r.member_no}</p>}
                      {r.notes && <p className="italic text-ink/70">Note: {r.notes}</p>}
                      <p className="text-[11px] text-ink/50">Ref {r.reference}</p>
                    </div>
                    {(r.status === 'Pending' || r.status === 'Confirmed') && (
                      <div className="mt-3 flex gap-2">
                        {r.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateReservationStatus(r.id, 'Confirmed' as ReservationStatus)
                              loadReservations()
                            }}
                            className="flex-1 rounded-lg bg-navy py-1.5 text-xs font-semibold text-gold"
                          >
                            Confirm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await updateReservationStatus(r.id, 'Seated' as ReservationStatus)
                            loadReservations()
                          }}
                          className="flex-1 rounded-lg bg-gold py-1.5 text-xs font-semibold text-navy"
                        >
                          Seat Now
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateReservationStatus(r.id, 'Cancelled' as ReservationStatus)
                            loadReservations()
                          }}
                          className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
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
                onChange={(e) => { setClearPw(e.target.value); setClearErr('') }}
                placeholder="Re-enter staff password"
                autoFocus
                className={`w-full rounded-lg border border-navy/25 bg-cream px-3 py-2 text-sm ${clearErr ? 'auth-shake' : ''}`}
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
