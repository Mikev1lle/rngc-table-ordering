'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import Toast from './Toast'
import { useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  Search,
  ShoppingCart,
  X,
  Plus,
  Minus,
  Clock,
  Check,
  BellRing,
  Calendar,
  Star,
  MapPin,
  User,
  ChevronRight,
  Smartphone,
  CreditCard,
  Users,
} from 'lucide-react'
import TopBar from './TopBar'
import { ReserveTableModal } from './ReserveTableModal'
import HapticButton from './HapticButton'
import { hapticArm, hapticDoubleConfirm, hapticError, vibrateTap } from '@/lib/haptics'
import type { Member } from './TopBar'
import { MENU, DEALS, CATS, CAT_META, SEATING_AREAS, normalizeArea, kes } from '@/lib/data'
import type { Item, Deal, Field, AreaId } from '@/lib/data'
import { supabase } from '@/lib/supabase'
import { moveOrderTable, saveOrder, subscribeOrder } from '@/lib/orders'
import type { Order } from '@/lib/orders'
import { fetchMenu, subscribeMenu } from '@/lib/menuStock'
import { sendWaiterCall } from '@/lib/waiterCalls'
import { saveReview } from '@/lib/reviews'
import { normalizeKenyanPhone } from '@/lib/kenyanPhone'


type Line = { key: string; id: string; name: string; price: number; was: number; qty: number; notes: string }
type Pick = { id: string; name: string; price: number; was: number; notes: string }
type PastPick = { profile: string; item: Pick; created_at: string }
type WaiterState = 'idle' | 'armed' | 'sending' | 'sent' | 'error'

const DIETARY_FILTERS = ['Vegetarian', 'Spicy', 'Gluten-Free', 'Nut-Free'] as const
const CATEGORY_ICONS: Record<string, string> = {
  All: '🍽️', 'Deals & Packages': '🎁', 'Breakfast & Pastries': '🍳',
  'Barista, Teas & Coffees': '☕', 'Fresh Juices, Shakes & Smoothies': '🥤',
  'Starters, Salads & Bar Bitings': '🥗', 'Mains: Chicken, Meat & Fish': '🍗',
  'Platters, BBQ & Koroga Specials': '🥩', 'Indian Corner (Veg & Non-Veg)': '🍛',
  'Pizzas, Burgers, Sandwiches & Pasta': '🍕', 'Accompaniments & Sweet Treats': '🍰',
}
const btn =
  'rounded-md bg-gold px-5 py-2.5 text-sm font-semibold text-navy hover:brightness-105 disabled:opacity-50 transition'
const inp = 'w-full rounded-md border border-navy/25 bg-ivory px-3 py-2 text-sm'

function getClubGreeting(firstName?: string): { headline: string; isEvening: boolean; holiday: boolean } {
  const now = new Date()
  const month = now.getMonth() + 1
  const day = now.getDate()
  const hour = now.getHours()
  const isEvening = hour >= 17 || hour < 5

  let base = ''
  let holiday = false

  if (month === 12 && day >= 24 && day <= 26) {
    base = 'Merry Christmas'
    holiday = true
  } else if ((month === 12 && day === 31) || (month === 1 && day <= 2)) {
    base = 'Happy New Year'
    holiday = true
  } else if (month === 12 && day === 12) {
    base = 'Happy Jamhuri Day'
    holiday = true
  } else if (month === 10 && day === 20) {
    base = 'Happy Mashujaa Day'
    holiday = true
  } else if (month === 6 && day === 1) {
    base = 'Happy Madaraka Day'
    holiday = true
  } else if (month === 5 && day === 1) {
    base = 'Happy Labour Day'
    holiday = true
  }

  return {
    headline: holiday ? (firstName ? `${base}, ${firstName}` : base) : '',
    isEvening,
    holiday,
  }
}

export default function Diner() {
  const sp = useSearchParams()
  const routeKey = sp.toString()
  const [area, setArea] = useState<AreaId>(normalizeArea(sp.get('area')))
  const [table, setTable] = useState(
    Number(sp.get('table')) || (normalizeArea(sp.get('area')) === 'clubhouse' ? 6 : 1)
  )
  const areaLabel = SEATING_AREAS[area].label
  const changeArea = (next: AreaId) => {
    setArea(next)
    if (table > SEATING_AREAS[next].max) setTable(1)
  }

  const [member, setMember] = useState<Member | null>(null)
  const [menu, setMenu] = useState<Item[]>(MENU)
  const [deals, setDeals] = useState<Deal[]>(DEALS)
  const [cat, setCat] = useState('All')
  const [dietFilter, setDietFilter] = useState<string>('')
  const [dietaryOpen, setDietaryOpen] = useState(false)
  const [topPicksOnly, setTopPicksOnly] = useState(false)
  const [familyEatsOnly, setFamilyEatsOnly] = useState(false)
  const [q, setQ] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [reserveOpen, setReserveOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const [pick, setPick] = useState<Item | Deal | null>(null)
  const [cart, setCart] = useState<Line[]>([])
  const [tip, setTip] = useState(0)
  const [open, setOpen] = useState('')
  const [done, setDone] = useState<Order | null>(null)
  const [pastPicks, setPastPicks] = useState<PastPick[]>([])
  const [editingTip, setEditingTip] = useState(false)
  const [customTip, setCustomTip] = useState('')
  const [method, setMethod] = useState<'mpesa' | 'member'>('mpesa')
  const [guestName, setGuestName] = useState('')
  const [returningName, setReturningName] = useState('')
  const [mpesaPhone, setMpesaPhone] = useState('')
  const [stkStatus, setStkStatus] = useState('')
  const [waiterState, setWaiterState] = useState<WaiterState>('idle')
  const [waiterToast, setWaiterToast] = useState('')
  const [placementSent, setPlacementSent] = useState(false)
  const [orderLocationOpen, setOrderLocationOpen] = useState(false)
  const [orderWaiterMenuOpen, setOrderWaiterMenuOpen] = useState(false)
  const [orderWaiterBusy, setOrderWaiterBusy] = useState(false)
  const [orderInstructionsOpen, setOrderInstructionsOpen] = useState(false)
  const [orderInstructionChips, setOrderInstructionChips] = useState<string[]>([])
  const [orderInstructionNote, setOrderInstructionNote] = useState('')
  const [cancelRequested, setCancelRequested] = useState(false)
  const [cancelRequestBusy, setCancelRequestBusy] = useState(false)
  const [rateOrder, setRateOrder] = useState<Order | null>(null)
  const [rating, setRating] = useState(5)
  const [reviewText, setReviewText] = useState('')
  const [reviewDone, setReviewDone] = useState(false)
  const [waiterNote, setWaiterNote] = useState('')
  const [editingWaiterNote, setEditingWaiterNote] = useState(false)
  const [editingSeat, setEditingSeat] = useState(false)
  const [movingTable, setMovingTable] = useState(false)
  const [moveArea, setMoveArea] = useState<AreaId>('clubhouse')
  const [moveTableNum, setMoveTableNum] = useState(6)
  const [moveNotice, setMoveNotice] = useState('')
  const [splitWays, setSplitWays] = useState(1)
  const [editingSplit, setEditingSplit] = useState(false)
  const [splitPhones, setSplitPhones] = useState<string[]>(['', ''])
  const [memNo, setMemNo] = useState('')
  const [memName, setMemName] = useState('')
  const [memPin, setMemPin] = useState('')
  const [memBusy, setMemBusy] = useState(false)
  const [memErr, setMemErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [view, setView] = useState<'cards' | 'compact'>('cards')
  const [restored, setRestored] = useState(false)
  const paying = useRef(false)
  const waiterStateRef = useRef<WaiterState>('idle')
  const waiterDockRef = useRef<HTMLDivElement>(null)
  const waiterArmTimer = useRef<number | null>(null)
  const waiterCooldownTimer = useRef<number | null>(null)
  const waiterErrorTimer = useRef<number | null>(null)
  const routeKeyRef = useRef(routeKey)
  const updateWaiterState = useCallback((next: WaiterState) => {
    waiterStateRef.current = next
    setWaiterState(next)
  }, [])
  const normalizedGuestPhone = normalizeKenyanPhone(mpesaPhone)
  const orderAgainProfile = member ? `member:${member.member_no}` : normalizedGuestPhone ? `phone:${normalizedGuestPhone}` : ''

  // Keep search, filters and view across back/forward navigation
  useEffect(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem('rngc-view') || '{}')
      if (v.q) setQ(v.q)
      if (v.cat) setCat(v.cat)
      if (v.diet) setDietFilter(v.diet)
      if (v.view) setView(v.view)
      if (v.topPicks) setTopPicksOnly(v.topPicks)
      if (v.familyEats) setFamilyEatsOnly(v.familyEats)
    } catch {}
    setRestored(true)
  }, [])

  useEffect(() => {
    if (!orderAgainProfile) { setPastPicks([]); return }
    let active = true
    try {
      const stored = JSON.parse(localStorage.getItem('rngc-order-again') || '[]') as PastPick[]
      setPastPicks(stored.filter((entry) => entry.profile === orderAgainProfile))
    } catch { setPastPicks([]) }
    if (member) {
      fetch('/api/orders/history', { cache: 'no-store' }).then((response) => response.ok ? response.json() : null).then((result: { orders?: { created_at: string; items: { name: string; qty: number; notes: string }[] }[] } | null) => {
        if (!active || !result?.orders) return
        const remote: PastPick[] = []
        for (const order of result.orders) for (const previous of order.items) {
          const dish = menu.find((item) => item.name === previous.name)
          const deal = deals.find((item) => item.name === previous.name)
          const item: Pick = { id: dish?.id || deal?.id || `history:${previous.name}`, name: previous.name, price: dish?.price || deal?.price || 0, was: deal?.was || dish?.price || 0, notes: previous.notes }
          for (let n = 0; n < previous.qty; n++) remote.push({ profile: orderAgainProfile, item, created_at: order.created_at })
        }
        if (active && remote.length) {
          setPastPicks(remote)
          try {
            const stored = JSON.parse(localStorage.getItem('rngc-order-again') || '[]') as PastPick[]
            localStorage.setItem('rngc-order-again', JSON.stringify([...stored.filter((entry) => entry.profile !== orderAgainProfile), ...remote].slice(-300)))
          } catch {}
        }
      }).catch(() => {})
    }
    return () => { active = false }
  }, [orderAgainProfile, member, menu, deals])
  useEffect(() => {
    if (!restored) return
    try {
      sessionStorage.setItem('rngc-view', JSON.stringify({ q, cat, diet: dietFilter, view, topPicks: topPicksOnly, familyEats: familyEatsOnly }))
    } catch {}
  }, [restored, q, cat, dietFilter, view, topPicksOnly, familyEatsOnly])
  useEffect(() => {
    if (!busy) paying.current = false
  }, [busy])

  useEffect(() => {
    if (waiterState !== 'armed') return
    const dismissArm = (event: PointerEvent) => {
      if (event.target instanceof Node && !waiterDockRef.current?.contains(event.target)) {
        if (waiterArmTimer.current !== null) window.clearTimeout(waiterArmTimer.current)
        waiterArmTimer.current = null
        updateWaiterState('idle')
      }
    }
    document.addEventListener('pointerdown', dismissArm)
    return () => document.removeEventListener('pointerdown', dismissArm)
  }, [waiterState, updateWaiterState])

  useEffect(() => {
    const routeChanged = routeKeyRef.current !== routeKey
    routeKeyRef.current = routeKey
    if (!routeChanged && !open && !pick && !reserveOpen) return
    if (waiterArmTimer.current !== null) window.clearTimeout(waiterArmTimer.current)
    waiterArmTimer.current = null
    if (waiterStateRef.current === 'armed') updateWaiterState('idle')
  }, [routeKey, open, pick, reserveOpen, updateWaiterState])

  useEffect(() => () => {
    if (waiterArmTimer.current !== null) window.clearTimeout(waiterArmTimer.current)
    if (waiterCooldownTimer.current !== null) window.clearTimeout(waiterCooldownTimer.current)
    if (waiterErrorTimer.current !== null) window.clearTimeout(waiterErrorTimer.current)
  }, [])

  useEffect(() => {
    try {
      const savedCart = localStorage.getItem('rngc-cart')
      if (savedCart) setCart(JSON.parse(savedCart))
      const savedName = localStorage.getItem('rngc-guest-name')
      if (savedName) {
        setGuestName(savedName)
        setReturningName(savedName)
      }
      const savedPhone = localStorage.getItem('rngc-guest-phone')
      if (savedPhone) setMpesaPhone(savedPhone)
    } catch {}
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('rngc-cart', JSON.stringify(cart))
    } catch {}
  }, [cart])

  useEffect(() => {
    if (member) setMethod('member')
  }, [member])

  useEffect(() => {
    if (!done) return
    return subscribeOrder(done.id, (updated) => {
      setDone((current) => current ? { ...current, ...updated } : current)
    })
  }, [done?.id])

  useEffect(() => {
    if (!done || done.status !== 'New') {
      setPlacementSent(false)
      return
    }
    setPlacementSent(false)
    const timer = window.setTimeout(() => setPlacementSent(true), 650)
    return () => window.clearTimeout(timer)
  }, [done?.id, done?.status])

  useEffect(() => {
    if (!done || done.status !== 'Served') return
    setRateOrder(done)
    setRating(5)
    setReviewText('')
    setReviewDone(false)
    setDone(null)
    setOpen('rate')
  }, [done?.id, done?.status])

  useEffect(() => {
    const loadMenu = () => fetchMenu().then(setMenu)
    loadMenu()
    const unsub = subscribeMenu(loadMenu)
    if (supabase) {
      supabase
        .from('deals')
        .select('*')
        .eq('active', true)
        .then((r) => {
          if (r.data?.length) setDeals(r.data as Deal[])
        })
    }
    return unsub
  }, [])

  const has = (s: string) => s.toLowerCase().includes(q.toLowerCase())
  const shown = menu.filter((i) => {
    if (i.id === 'br6' || i.id === 'br9') return false
    if (cat !== 'All' && i.category !== cat) return false
    if (dietFilter === 'Nut-Free' && i.nuts) return false
    if (dietFilter && dietFilter !== 'Nut-Free' && !i.tags.includes(dietFilter)) return false
    if (topPicksOnly && !i.tags.some((tag) => /popular|best seller|featured/i.test(tag)) && menu.indexOf(i) > 11) return false
    if (familyEatsOnly && !/platter|family|sharing|package|koroga|group/i.test(`${i.name} ${i.category}`)) return false
    return has(`${i.name} ${i.description} ${i.tags.join(' ')}`)
  })
  const shownDeals = deals.filter(
    (d) => (cat === 'All' || cat === 'Deals & Packages') && !dietFilter && (!familyEatsOnly || /platter|family|sharing|package|koroga|group/i.test(`${d.name} ${d.description}`)) && (!topPicksOnly || deals.indexOf(d) < 4) && has(`${d.name} ${d.description}`)
  )

  const menuCategoriesInView =
    cat === 'All'
      ? CATS.filter((c) => c !== 'All' && c !== 'Deals & Packages' && shown.some((i) => i.category === c))
      : [cat].filter((c) => c !== 'Deals & Packages' && shown.length > 0)

  const count = cart.reduce((s, l) => s + l.qty, 0)
  const total = cart.reduce((s, l) => s + l.price * l.qty, 0)
  const grandTotal = total + tip
  const saved = cart.reduce((s, l) => s + (l.was - l.price) * l.qty, 0)
  const handleWaiterTap = async () => {
    const current = waiterStateRef.current
    if (current === 'sending') return
    if (current === 'sent') {
      setWaiterToast('A waiter is on the way')
      return
    }
    if (current === 'error') {
      updateWaiterState('idle')
      return
    }
    if (current === 'idle') {
      hapticArm()
      updateWaiterState('armed')
      waiterArmTimer.current = window.setTimeout(() => {
        waiterArmTimer.current = null
        if (waiterStateRef.current === 'armed') updateWaiterState('idle')
      }, 5000)
      return
    }

    if (waiterArmTimer.current !== null) window.clearTimeout(waiterArmTimer.current)
    waiterArmTimer.current = null
    updateWaiterState('sending')
    try {
      await sendWaiterCall(areaLabel, table, 'Assistance requested')
      hapticDoubleConfirm()
      updateWaiterState('sent')
      setWaiterToast('Waiter notified')
      waiterCooldownTimer.current = window.setTimeout(() => {
        waiterCooldownTimer.current = null
        if (waiterStateRef.current === 'sent') updateWaiterState('idle')
      }, 60000)
    } catch {
      hapticError()
      updateWaiterState('error')
      setWaiterToast('Could not contact the waiter. Please try again.')
      waiterErrorTimer.current = window.setTimeout(() => {
        waiterErrorTimer.current = null
        if (waiterStateRef.current === 'error') updateWaiterState('idle')
      }, 850)
    }
  }
  const orderedCounts = pastPicks.reduce((counts, entry) => {
    const key = entry.item.id
    const current = counts.get(key)
    counts.set(key, current ? { ...current, count: current.count + 1 } : { item: entry.item, count: 1 })
    return counts
  }, new Map<string, { item: Pick; count: number }>())
  const frequentlyOrdered = [...orderedCounts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)

  const add = (l: Pick, n = 1) =>
    setCart((c) => {
      const key = l.id + '|' + l.notes
      const f = c.find((x) => x.key === key)
      return f ? c.map((x) => (x === f ? { ...x, qty: x.qty + n } : x)) : [...c, { ...l, key, qty: n }]
    })
  const step = (k: string, d: number) =>
    setCart((c) => c.map((l) => (l.key === k ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0))


  const verifyInlineMember = async () => {
    setMemBusy(true)
    setMemErr('')
    let found: Member | null = null
    if (supabase) {
      try {
        const response = await fetch('/api/member/verify', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberNo: memNo.trim(), name: memName.trim(), pin: memPin }),
        })
        const result = await response.json() as { member?: Member; error?: string }
        if (response.ok) found = result.member || null
        else setMemErr(result.error || 'Could not verify this Member Card.')
      } catch { setMemErr('Could not connect to member verification. Please try again.') }
    } else if (
      memNo.trim() === '1682' &&
      memName.trim().toLowerCase() === 'andrew' &&
      memPin === '1234'
    ) {
      found = { member_no: '1682', name: 'Andrew', card_last4: '4417' }
    }
    setMemBusy(false)
    if (found) {
      setMember(found)
      setMethod('member')
      try {
        localStorage.setItem('rngc-guest-name', found.name)
      } catch {}
      setReturningName(found.name)
      setMemNo('')
      setMemName('')
      setMemPin('')
    } else {
      setMemErr((current) => current || 'Those details do not match a member. Check the number, name and PIN.')
      hapticError()
    }
  }

  const pay = async () => {
    const soldOutInCart = cart.filter((l) => {
      const m = menu.find((i) => i.id === l.id)
      return m && m.available === false
    })
    if (soldOutInCart.length) {
      setErr(`Just sold out: ${soldOutInCart.map((x) => x.name).join(', ')}. Please remove before paying.`)
      return
    }
    if (method === 'member' && !member) {
      setErr('Please enter and link your Member Card details above, or switch to Phone (M-Pesa).')
      return
    }
    const m = method === 'member' && member ? 'member' : 'mpesa'
    if (m === 'mpesa' && !guestName.trim()) {
      setErr('Please enter your name so the waiter knows who to ask for at your table.')
      return
    }
    const customerName = m === 'member' ? member!.name : guestName.trim()
    try {
      if (m === 'mpesa' && guestName.trim()) {
        localStorage.setItem('rngc-guest-name', guestName.trim())
        setReturningName(guestName.trim())
        if (mpesaPhone.trim()) localStorage.setItem('rngc-guest-phone', mpesaPhone.trim())
      } else if (m === 'member' && member?.name) {
        localStorage.setItem('rngc-guest-name', member.name)
        setReturningName(member.name)
      }
    } catch {}
    if (paying.current) return
    paying.current = true
    setBusy(true)
    setErr('')
    setStkStatus('')
    const orderItems = cart.map((l, idx) => ({
      id: l.id,
      name: l.name,
      qty: l.qty,
      notes:
        idx === 0
          ? [
              customerName ? `For: ${customerName}` : '',
              l.notes,
              waiterNote.trim() ? `Waiter: ${waiterNote.trim()}` : '',
            ]
              .filter(Boolean)
              .join(' • ')
          : l.notes,
    }))
    const finish = (ref: string) =>
      saveOrder({
        table_no: table,
        seating_area: areaLabel,
        member_no: m === 'member' ? member!.member_no : null,
        method: m === 'member' ? 'member_account' : 'mpesa',
        reference: ref,
        paid: true,
        status: 'New',
        tip_kes: tip,
        total: grandTotal,
        items: orderItems,
      }, mpesaPhone)
        .then((o) => {
          if (o.paid && orderAgainProfile) {
            try {
              const added = cart.flatMap((line) => Array.from({ length: line.qty }, () => ({
                profile: orderAgainProfile,
                item: { id: line.id, name: line.name, price: line.price, was: line.was, notes: line.notes },
                created_at: new Date().toISOString(),
              })))
              const stored = JSON.parse(localStorage.getItem('rngc-order-again') || '[]') as PastPick[]
              const next = [...stored, ...added].slice(-300)
              localStorage.setItem('rngc-order-again', JSON.stringify(next))
              setPastPicks(next.filter((entry) => entry.profile === orderAgainProfile))
            } catch {}
          }
          setPlacementSent(false)
          setOrderLocationOpen(false)
          setOrderWaiterMenuOpen(false)
          setOrderInstructionsOpen(false)
          setOrderInstructionChips([])
          setOrderInstructionNote('')
          setCancelRequested(false)
          setDone(o)
          setCart([])
          setTip(0)
          setWaiterNote('')
          setSplitWays(1)
          setEditingSplit(false)
          setSplitPhones(['', ''])
          setStkStatus('')
          setOpen('')
        })
        .catch(() => setErr('Payment went through but the order did not send. Show this screen to a waiter.'))
        .finally(() => setBusy(false))

    if (splitWays > 1) {
      const startIdx = m === 'member' ? 1 : 0
      for (let i = startIdx; i < splitWays; i++) {
        if (!splitPhones[i]?.trim()) {
          setErr(`Enter the M-Pesa phone number for Share ${i + 1}.`)
          setBusy(false)
          return
        }
      }
      try {
        setStkStatus(`Sending M-Pesa prompts to ${splitWays - startIdx} phone(s)...`)
        const refs: string[] = m === 'member' ? [`ACCT-${member!.member_no}`] : []
        for (let i = startIdx; i < splitWays; i++) {
          const res = await fetch('/api/mpesa/stkpush', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              phone: splitPhones[i],
              items: cart.map((l) => ({ id: l.id, qty: l.qty })),
              tip_kes: tip,
              table_no: table,
              seating_area: areaLabel,
              split_ways: splitWays,
              split_index: i,
            }),
          })
          const data = (await res.json()) as { ok?: boolean; reference?: string; error?: string }
          if (!res.ok || !data.ok) {
            setErr(`Share ${i + 1}: ${data.error || 'Could not send M-Pesa prompt.'}`)
            setStkStatus('')
            setBusy(false)
            return
          }
          if (data.reference) refs.push(data.reference)
        }
        setStkStatus(`All ${splitWays} share prompts sent! Confirming order...`)
        setTimeout(() => finish(`SPLIT-${splitWays}-${refs[0]?.slice(-4) || Date.now().toString().slice(-4)}`), 2000)
      } catch {
        setErr('Network error while sending split M-Pesa prompts. Please try again.')
        setStkStatus('')
        setBusy(false)
      }
      return
    }

    if (m === 'member') {
      setTimeout(() => finish('ACCT-' + Date.now().toString().slice(-6)), 900)
      return
    }

    try {
      setStkStatus('Sending M-Pesa prompt to your phone...')
      const res = await fetch('/api/mpesa/stkpush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: mpesaPhone,
          items: cart.map((l) => ({ id: l.id, qty: l.qty })),
          tip_kes: tip,
          table_no: table,
          seating_area: areaLabel,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        reference?: string
        message?: string
        error?: string
      }
      if (!res.ok || !data.ok) {
        setErr(data.error || 'Could not send M-Pesa prompt. Check your phone number.')
        setStkStatus('')
        setBusy(false)
        return
      }
      setStkStatus(data.message || 'Check your phone and enter your M-Pesa PIN to complete payment...')
      setTimeout(() => finish(data.reference || 'MPESA-' + Date.now().toString().slice(-6)), 2000)
    } catch {
      setErr('Network error while contacting M-Pesa. Please try again.')
      setStkStatus('')
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen pb-[calc(7rem+env(safe-area-inset-bottom,0px))]">

      <TopBar
        area={area}
        setArea={changeArea}
        table={table}
        setTable={setTable}
        member={member}
        authenticated={Boolean(member)}
        onMember={() => setOpen('member')}
        onGuest={() => {
          void fetch('/api/member/verify', { method: 'DELETE' }).catch(() => {})
          setMember(null)
          setMethod('mpesa')
        }}
        onLogout={() => {
          void fetch('/api/member/verify', { method: 'DELETE' }).catch(() => {})
          setMember(null)
          setGuestName('')
          setReturningName('')
          setMpesaPhone('')
          setMethod('mpesa')
          try {
            localStorage.removeItem('rngc-guest-name')
            localStorage.removeItem('rngc-guest-phone')
          } catch {}
        }}
        onSearchToggle={() => {
          setSearchOpen((v) => !v)
          setTimeout(() => searchRef.current?.focus(), 60)
        }}
      />

      {/* Dynamic Changing Area Banner (Clubhouse vs Poolside) */}
      <section className="relative overflow-hidden border-b border-gold/40 bg-navy px-4 pb-8 pt-7 text-cream">
        <img
          src={SEATING_AREAS[area].banner}
          alt={area === 'poolside' ? 'Royal Nairobi Golf Club Poolside' : 'Royal Nairobi Golf Club Clubhouse & Course'}
          className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#061833]/90 via-navy/75 to-navy/45" />
        <div className="relative mx-auto max-w-5xl">
          <h2 className="mt-1 font-display text-4xl font-bold drop-shadow-sm sm:text-5xl">Royal Club Dining</h2>
          <p className="mt-1.5 max-w-md text-xs text-cream/90 drop-shadow-sm sm:text-sm">
            Order from your {area === 'poolside' ? 'lounger' : 'table'} and enjoy the club.
          </p>

          {(searchOpen || q.length > 0) && (
                  <div className="relative mt-4 max-w-lg">
                    <Search size={16} className="absolute left-3.5 top-3 text-ink/50" />
                    <input
                      ref={searchRef}
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search dishes, drinks or ingredients"
                      aria-label="Search the menu"
                      className="w-full rounded-full border border-gold/50 bg-ivory/95 py-2.5 pl-10 pr-9 text-sm text-ink shadow-md backdrop-blur-sm"
                    />
                    {q && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setQ('')}
                        className="absolute right-3 top-2.5 text-ink/50 hover:text-navy"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
          )}
        </div>
      </section>

      {/* Food category icon strip */}
      <div className="border-b border-navy/15 bg-ivory">
        <nav className="no-scrollbar mx-auto flex max-w-5xl gap-4 overflow-x-auto px-4 py-3.5">
          {CATS.map((c) => {
            const active = cat === c
            const meta = CAT_META[c] || { short: c, img: '/images/categories/all.jpg' }
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                className="group flex shrink-0 flex-col items-center gap-1.5 text-center"
              >
                <div
                  className={`grid h-14 w-14 place-items-center rounded-full border transition ${
                    active
                      ? 'border-gold bg-gold/15 shadow-sm scale-105'
                      : 'border-navy/10 bg-white group-hover:border-gold'
                  }`}
                >
                  <span aria-hidden="true" className="text-2xl">{CATEGORY_ICONS[c] || '🍴'}</span>
                </div>
                <span
                  className={`max-w-[78px] truncate text-[11px] transition ${
                    active
                      ? 'font-bold text-navy underline decoration-gold decoration-2 underline-offset-4'
                      : 'font-medium text-ink/75 group-hover:text-navy'
                  }`}
                >
                  {meta.short}
                </span>
              </button>
            )
          })}
        </nav>
      </div>

      <div className="relative z-20 border-b border-navy/10 bg-white">
        <div className="no-scrollbar mx-auto flex max-w-5xl items-center gap-2 overflow-x-auto px-4 py-3">
          <button type="button" onClick={() => setReserveOpen(true)} className="action-chip shrink-0"><Calendar size={16}/>Reserve Table</button>
          <button type="button" aria-expanded={dietaryOpen} onClick={() => setDietaryOpen((open) => !open)} className={`action-chip shrink-0 ${dietFilter ? 'active-action-chip' : ''}`}>Dietary {dietFilter ? <span className="rounded-full bg-gold px-1.5 text-[10px]">1</span> : null}<ChevronRight size={14} className="rotate-90"/></button>
          <button type="button" aria-pressed={topPicksOnly} onClick={() => { setTopPicksOnly((v) => !v); setFamilyEatsOnly(false) }} className={`action-chip shrink-0 ${topPicksOnly ? 'active-action-chip' : ''}`}><Star size={15}/>Top Picks</button>
          <button type="button" aria-pressed={familyEatsOnly} onClick={() => { setFamilyEatsOnly((v) => !v); setTopPicksOnly(false) }} className={`action-chip shrink-0 ${familyEatsOnly ? 'active-action-chip' : ''}`}><Users size={15}/>Family Eats</button>
          <button type="button" aria-pressed={view === 'compact'} onClick={() => setView(view === 'cards' ? 'compact' : 'cards')} className="action-chip shrink-0">{view === 'cards' ? 'Compact list' : 'Food cards'}</button>
        </div>
        {dietaryOpen && <div className="rngc-popover rngc-popover-left absolute left-4 top-full z-50 mt-1 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-navy/10 bg-white p-3 shadow-xl">
          <div className="mb-2 flex items-center justify-between"><strong className="text-sm text-navy">Dietary preferences</strong><button type="button" onClick={() => setDietFilter('')} className="text-xs font-semibold text-navy underline">Clear</button></div>
          {DIETARY_FILTERS.map((filter) => <button key={filter} type="button" role="checkbox" aria-checked={dietFilter === filter} onClick={() => { setDietFilter((current) => current === filter ? '' : filter); setDietaryOpen(false) }} className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm text-ink hover:bg-cream"><span>{filter}</span><span className={`grid h-5 w-5 place-items-center rounded border ${dietFilter === filter ? 'border-navy bg-navy text-gold' : 'border-navy/25'}`}>{dietFilter === filter ? '✓' : ''}</span></button>)}
        </div>}
      </div>

      <main className="mx-auto max-w-5xl px-4 pt-6">
        <div className="mb-4 flex items-center justify-between text-xs text-ink/70">
          <span aria-live="polite">{shown.length + shownDeals.length} menu choices</span>
          {(topPicksOnly || familyEatsOnly || dietFilter) && <button type="button" onClick={() => { setTopPicksOnly(false); setFamilyEatsOnly(false); setDietFilter('') }} className="font-semibold text-navy underline">Clear filters</button>}
        </div>
        {frequentlyOrdered.length > 0 && <section className="mb-8 rounded-2xl border border-gold/35 bg-ivory p-4 sm:p-5">
          <div className="mb-3"><p className="text-xs font-bold uppercase tracking-[0.14em] text-gold-text">Your favourites</p><h3 className="mt-1 font-display text-2xl font-bold text-navy">Order Again</h3><p className="mt-1 text-xs text-ink/65">Your most ordered items, saved for this phone or member on this device.</p></div>
          <div className="grid gap-2 sm:grid-cols-2">{frequentlyOrdered.map(({ item, count: orderCount }) => {
            const dish = menu.find((entry) => entry.id === item.id)
            const deal = deals.find((entry) => entry.id === item.id)
            const unavailable = dish?.available === false || (!dish && !deal)
            const currentPrice = dish?.price ?? deal?.price ?? item.price
            return <div key={item.id} className="flex items-center gap-3 rounded-xl border border-navy/10 bg-white p-3">
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-navy">{dish?.name || deal?.name || item.name}</p><p className="mt-0.5 text-xs text-ink/65">Ordered {orderCount} {orderCount === 1 ? 'time' : 'times'} · {kes(currentPrice)}</p></div>
              <button type="button" disabled={unavailable} onClick={() => add({ id: item.id, name: dish?.name || deal?.name || item.name, price: currentPrice, was: deal?.was || item.was, notes: item.notes })} className="shrink-0 rounded-full bg-navy px-3 py-2 text-xs font-bold text-gold disabled:opacity-40">Add again</button>
            </div>
          })}</div>
        </section>}
        {/* Featured Deals */}
        {shownDeals.length > 0 && (
          <section className="mb-10">
            <div className="mb-3 flex items-baseline justify-between border-b border-gold/50 pb-2">
              <h3 className="font-display text-3xl font-bold text-navy">
                Deals &amp; Packages
              </h3>
              <span className="text-xs font-semibold uppercase tracking-wider text-gold-text">
                Clubhouse Specials
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {shownDeals.map((d) => (
                <button
                  key={d.id}
                  onClick={() => setPick(d)}
                  className="flex flex-col justify-between rounded-md border border-gold/60 bg-ivory p-5 text-left shadow-sm transition hover:border-navy"
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-gold-text">
                      Serves {d.serves} · Save {kes(d.was - d.price)}
                    </p>
                    <h4 className="mt-1.5 font-display text-2xl font-bold text-navy">
                      {d.name}
                    </h4>
                    <p className="mt-1.5 text-sm text-ink/75">{d.description}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-navy/10 pt-3">
                    <p className="flex items-baseline gap-2">
                      <span className="text-lg font-bold text-navy">{kes(d.price)}</span>
                      <s className="text-xs text-ink/50">{kes(d.was)}</s>
                    </p>
                    <span className="text-xs font-semibold uppercase tracking-wider text-navy">
                      + Select
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Grouped Menu Sections */}
        {menuCategoriesInView.map((sectionCat) => {
          const itemsInCat = shown.filter((i) => i.category === sectionCat)
          if (!itemsInCat.length) return null
          return (
            <section key={sectionCat} className="mb-10">
              <div className="mb-3 flex items-baseline justify-between border-b border-navy/20 pb-2">
                <h3 className="font-display text-3xl font-bold text-navy">{sectionCat}</h3>
                <span className="text-xs text-ink/60">{itemsInCat.length} items</span>
              </div>
              <div className={view === 'cards' ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-2'}>
                {itemsInCat.map((i) => {
                  const out = i.available === false
                  return (
                    <button
                      key={i.id}
                      disabled={out}
                      onClick={() => !out && setPick(i)}
                      className={`flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                        out
                          ? 'cursor-not-allowed border-navy/10 bg-ivory/60 opacity-60'
                          : 'border-navy/15 bg-ivory hover:border-gold hover:shadow-sm'
                      }`}
                    >
                      <div>
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="font-display text-xl font-bold text-navy">
                            {i.name}
                          </span>
                          <span className="whitespace-nowrap font-semibold text-navy">
                            {out ? (
                              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-red-800">
                                Sold Out
                              </span>
                            ) : (
                              kes(i.price)
                            )}
                          </span>
                        </div>
                        {view === 'cards' && <p className="mt-1 text-sm text-ink/70">{i.description}</p>}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-navy/5 pt-2.5 text-xs">
                        <span className="flex flex-wrap items-center gap-1.5 text-ink/65">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} />
                            {i.prep_min} min
                          </span>
                          {i.tags.length > 0 && <span>· {i.tags.join(' · ')}</span>}
                          {i.nuts && (
                            <span className="font-semibold text-amber-800">
                              · Contains Nuts
                            </span>
                          )}
                        </span>
                        {!out && (
                          <span className="shrink-0 rounded-full bg-navy px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gold">
                            + Add
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}

        {!shown.length && !shownDeals.length && (
          <p className="py-12 text-center text-sm text-ink/70">
            Nothing matches this search. Clear the filter or pick another category.
          </p>
        )}
      </main>

      <footer className="mt-14 border-t border-gold/30 bg-navy px-4 py-8 text-center text-ivory">
        <p className="font-display text-xl font-bold text-gold">Royal Nairobi Golf Club</p>
        <p className="mt-1 text-xs text-ivory/80">#KaribuRoyal • #TheRealHomeOfGolf</p>
        <p className="mt-3 text-xs text-ivory/90">
          Off Ngong Road Along Muchai Drive • +254 718 810 810 / +254 709 034 000
        </p>
        <p className="mt-1 text-xs text-gold">www.royalnairobigc.com • info@royalnairobigc.com</p>
      </footer>

      <ReserveTableModal
        open={reserveOpen}
        onClose={() => setReserveOpen(false)}
        defaultArea={area}
        defaultName={member?.name || returningName}
        defaultPhone={mpesaPhone}
        memberNo={member?.member_no || null}
      />

      {/* One centered, solid dock keeps cart and waiter actions clear of the safe area. */}
      {!done && !open && !pick && !reserveOpen && (
        <div
          className="pointer-events-none fixed inset-x-0 z-30 flex justify-center px-3"
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
        >
          <div ref={waiterDockRef} className="pointer-events-auto flex max-w-full items-center justify-center gap-2">
            {count > 0 && (
              <HapticButton
                onClick={() => setOpen('cart')}
                className="inline-flex shrink-0 items-center gap-2 rounded-full border border-gold/50 bg-navy px-5 py-3 text-sm font-semibold tracking-wide text-ivory shadow-xl transition hover:brightness-110 sm:px-6"
              >
                <ShoppingCart size={18} className="text-gold" />
                <span>View cart &bull; {count}</span>
              </HapticButton>
            )}
            <button
              type="button"
              disabled={waiterState === 'sending'}
              aria-label={waiterState === 'armed' ? 'Confirm call waiter' : waiterState === 'sent' ? 'A waiter is on the way' : waiterState === 'sending' ? 'Sending waiter call' : 'Call waiter'}
              onClick={() => { void handleWaiterTap() }}
              className={`inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full border border-gold/60 font-semibold shadow-xl transition disabled:cursor-wait disabled:opacity-85 ${
                count > 0 && waiterState === 'idle'
                  ? 'w-12 bg-cream text-navy'
                  : count > 0 && waiterState === 'sent'
                    ? 'w-12 bg-navy text-ivory'
                    : 'px-4 text-sm bg-navy text-ivory hover:brightness-110'
              } ${waiterState === 'error' ? 'auth-shake border-red-400' : ''}`}
            >
              {waiterState === 'armed' ? (
                <><BellRing size={17} className="text-gold" /><span>Call waiter?</span></>
              ) : waiterState === 'sending' ? (
                <><Clock size={16} className="text-gold animate-spin" /><span>Sending...</span></>
              ) : waiterState === 'sent' ? (
                <><Check size={19} className="text-gold" />{count === 0 && <span>Waiter notified</span>}</>
              ) : waiterState === 'error' ? (
                <><X size={18} className="text-cream" />{count === 0 && <span>Try again</span>}</>
              ) : (
                <><BellRing size={17} className="text-gold" />{count === 0 && <span>Call Waiter</span>}</>
              )}
            </button>
          </div>
        </div>
      )}
      <Toast message={waiterToast} onClose={() => setWaiterToast('')} />

      {pick && (
        <Custom
          thing={pick}
          onClose={() => setPick(null)}
          onAdd={(l, n) => {
            add(l, n)
            setPick(null)
          }}
        />
      )}
      {open === 'member' && (
        <MemberModal
          onClose={() => setOpen('')}
          onDone={(m) => {
            setMember(m)
            setMethod('member')
            try {
              localStorage.setItem('rngc-guest-name', m.name)
            } catch {}
            setReturningName(m.name)
            setOpen('')
          }}
        />
      )}

      {open === 'rate' && rateOrder && (
        <Sheet title="Rate the Service" onClose={() => setOpen('')}>
          {reviewDone ? (
            <div className="py-6 text-center">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-md bg-gold text-navy">
                <Check size={24} />
              </div>
              <p className="font-display text-2xl font-bold text-navy">
                Asante! Thank you for your feedback.
              </p>
              <p className="mt-1 text-sm text-ink/70">
                Your review helps Royal Nairobi Golf Club serve you better.
              </p>
              <button onClick={() => setOpen('')} className={btn + ' mt-5'}>
                Back to Menu
              </button>
            </div>
          ) : (
            <div>
              <p className="text-sm text-ink/80">
                Your order at{' '}
                <strong>
                  {rateOrder.seating_area
                    ? `${rateOrder.seating_area} #${rateOrder.table_no}`
                    : `Table ${rateOrder.table_no}`}
                </strong>{' '}
                has been served. How was your experience?
              </p>
              <div className="my-4 flex justify-center gap-2">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-label={`${s} stars`}
                    onClick={() => setRating(s)}
                    className="p-1 transition hover:scale-110"
                  >
                    <Star
                      size={34}
                      className={s <= rating ? 'fill-gold text-gold' : 'text-navy/25'}
                    />
                  </button>
                ))}
              </div>
              <p className="mb-3 text-center text-xs font-semibold text-navy">
                {rating === 5
                  ? 'Excellent!'
                  : rating === 4
                  ? 'Very Good'
                  : rating === 3
                  ? 'Good'
                  : rating === 2
                  ? 'Fair — could be better'
                  : 'Poor — we are sorry'}
              </p>
              <label className="mb-1 block text-xs font-semibold text-navy">
                Leave a review (optional — share what you loved or if anything disturbed your experience)
              </label>
              <textarea
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
                rows={3}
                placeholder="e.g. Fast service at Poolside, or food arrived cold..."
                className={inp + ' mb-4'}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setOpen('')}
                  className="flex-1 rounded-md border border-navy/25 py-2.5 text-sm font-semibold text-navy"
                >
                  Skip
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await saveReview({
                      order_id: rateOrder.id,
                      seating_area: rateOrder.seating_area || 'Clubhouse',
                      table_no: rateOrder.table_no,
                      rating,
                      comment: reviewText.trim(),
                    })
                    setReviewDone(true)
                  }}
                  className={btn + ' flex-1'}
                >
                  Submit Rating
                </button>
              </div>
            </div>
          )}
        </Sheet>
      )}
      {open === 'cart' && (
        <div className="rngc-modal-backdrop fixed inset-0 z-50 flex bg-black/50 backdrop-blur-sm" onClick={() => setOpen('')}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="rngc-sheet-panel rngc-sheet-panel-right ml-auto flex h-full w-full max-w-md flex-col overflow-y-auto bg-cream text-ink shadow-2xl"
          >
            {/* Checkout Header (<-  Checkout) */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-navy/10 bg-cream px-4 py-3.5">
              <button
                type="button"
                aria-label="Back to menu"
                onClick={() => setOpen('')}
                className="rounded-full p-1.5 text-navy hover:bg-navy/10"
              >
                <ArrowLeft size={20} />
              </button>
              <h3 className="font-display text-xl font-bold text-navy">Checkout</h3>
              <span className="w-8" />
            </div>

            <div className="flex-1 p-5">
              {!cart.length ? (
                <p className="py-10 text-center text-sm text-ink/70">
                  Your basket is empty. Add a dish or drink from the menu.
                </p>
              ) : (
                <>
                  {/* Pay with + Phone / Card bubble toggle */}
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-navy/75">
                    Pay with
                  </p>
                  <div className="relative flex items-center rounded-full bg-navy/10 p-1">
                    <span aria-hidden="true" className={`rngc-segment-thumb ${method === 'member' ? 'is-right' : ''}`} />
                    <HapticButton
                      onClick={() => {
                        setMethod('mpesa')
                        setErr('')
                      }}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-sm transition ${
                        method === 'mpesa'
                          ? 'relative z-10 font-semibold text-navy'
                          : 'relative z-10 font-medium text-ink/75 hover:text-navy'
                      }`}
                    >
                      <Smartphone size={15} />
                      Phone
                    </HapticButton>
                    <HapticButton
                      onClick={() => {
                        setMethod('member')
                        setErr('')
                      }}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-sm transition ${
                        method === 'member'
                          ? 'relative z-10 font-semibold text-navy'
                          : 'relative z-10 font-medium text-ink/75 hover:text-navy'
                      }`}
                    >
                      <CreditCard size={15} />
                      Card
                    </HapticButton>
                  </div>

                  {/* Inline Payment Input for Phone or Card */}
                  {method === 'mpesa' ? (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-navy/15 bg-ivory p-3.5">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-navy">
                          Your Name (for the waiter)
                        </label>
                        <input
                          type="text"
                          value={guestName}
                          onChange={(e) => {
                            const val = e.target.value
                            setGuestName(val)
                            try {
                              if (val.trim()) localStorage.setItem('rngc-guest-name', val.trim())
                            } catch {}
                          }}
                          placeholder="e.g. James"
                          className={inp}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-navy">
                          Phone number
                        </label>
                        <div className="flex gap-2">
                          <span className="inline-flex shrink-0 items-center rounded-md border border-navy/25 bg-white px-3 text-sm font-semibold text-navy" aria-label="Kenya country calling code">🇰🇪 +254</span>
                          <input
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            value={mpesaPhone}
                            onChange={(e) => {
                              const val = e.target.value
                              setMpesaPhone(val)
                              try {
                                if (val.trim()) localStorage.setItem('rngc-guest-phone', val.trim())
                              } catch {}
                            }}
                            placeholder="Enter your phone number"
                            className={inp + ' min-w-0 text-base'}
                          />
                        </div>
                      </div>
                      <p className="mt-1.5 text-[11px] text-ink/65">
                        We&apos;ll send an M-Pesa PIN prompt directly to your phone.
                      </p>
                    </div>
                  ) : member ? (
                    <div className="mt-3 flex items-center justify-between rounded-xl border border-gold/60 bg-gold/10 px-3.5 py-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-navy">
                          Member Card Linked
                        </p>
                        <p className="text-sm font-semibold text-navy">
                          #{member.member_no} ({member.name}) •••• {member.card_last4}
                        </p>
                      </div>
                      <Check size={18} className="rngc-confirm-pop text-navy" />
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2.5 rounded-xl border border-navy/15 bg-ivory p-3.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-navy">
                          Enter Member Card Details
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setMemNo('1682')
                            setMemName('Andrew')
                            setMemPin('1234')
                          }}
                          className="text-[11px] font-semibold text-gold-text underline"
                        >
                          Use Demo (#1682)
                        </button>
                      </div>
                      <input
                        value={memNo}
                        onChange={(e) => { setMemNo(e.target.value); setMemErr('') }}
                          placeholder="Enter your member card number"
                        inputMode="numeric"
                          className={`${inp} text-base ${memErr ? 'auth-shake' : ''}`}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={memName}
                          onChange={(e) => { setMemName(e.target.value); setMemErr('') }}
                          placeholder="First name"
                          className={`${inp} ${memErr ? 'auth-shake' : ''}`}
                        />
                        <input
                          value={memPin}
                          onChange={(e) => { setMemPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setMemErr('') }}
                          placeholder="4-digit PIN"
                          inputMode="numeric"
                          type="password"
                          className={`${inp} ${memErr ? 'auth-shake' : ''}`}
                        />
                      </div>
                      {memErr && (
                        <p role="alert" className="text-xs font-semibold text-red-700">
                          {memErr}
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={memBusy || memPin.length < 4 || !memNo || !memName}
                        onClick={verifyInlineMember}
                        className="w-full rounded-md bg-navy py-2 text-xs font-semibold text-gold disabled:opacity-50"
                      >
                        {memBusy ? 'Verifying...' : 'Link Member Card'}
                      </button>
                    </div>
                  )}

                  {/* Location Row (Clubhouse / Poolside + Table #) */}
                  <div className="mt-4 divide-y divide-navy/10 border-y border-navy/10">
                    <div>
                      <button
                        type="button"
                        onClick={() => setEditingSeat((v) => !v)}
                        className="flex w-full items-center gap-3.5 py-3.5 text-left"
                      >
                        <MapPin size={19} className="shrink-0 text-navy" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-navy">{areaLabel}</p>
                          <p className="text-xs text-ink/70">
                            {SEATING_AREAS[area].unit} #{table}
                          </p>
                        </div>
                        <ChevronRight
                          size={18}
                          className={`text-ink/50 transition ${editingSeat ? 'rotate-90' : ''}`}
                        />
                      </button>
                      {editingSeat && (
                        <div className="pb-3.5 pl-8 space-y-2">
                          <div className="flex rounded-full bg-navy/10 p-1">
                            {Object.values(SEATING_AREAS).map((a) => (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => changeArea(a.id)}
                                className={`flex-1 rounded-full py-1 text-xs ${
                                  area === a.id
                                    ? 'bg-white font-semibold text-navy shadow-sm'
                                    : 'text-ink/70'
                                }`}
                              >
                                {a.label}
                              </button>
                            ))}
                          </div>
                          <div className="grid grid-cols-6 gap-1">
                            {Array.from({ length: SEATING_AREAS[area].max }, (_, i) => i + 1).map(
                              (n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => {
                                    setTable(n)
                                    setEditingSeat(false)
                                  }}
                                  className={`rounded py-1 text-xs font-semibold ${
                                    table === n
                                      ? 'bg-navy text-gold'
                                      : 'bg-ivory text-navy hover:bg-gold/20'
                                  }`}
                                >
                                  #{n}
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Instructions for waiter Row */}
                    <div>
                      <button
                        type="button"
                        onClick={() => setEditingWaiterNote((v) => !v)}
                        className="flex w-full items-center gap-3.5 py-3.5 text-left"
                      >
                        <User size={19} className="shrink-0 text-navy" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-navy">
                            Instructions for waiter
                          </p>
                          <p className="truncate text-xs text-ink/70">
                            {waiterNote.trim()
                              ? waiterNote
                              : 'Add note (extra cutlery, tissue, extra salt...)'}
                          </p>
                        </div>
                        <ChevronRight
                          size={18}
                          className={`text-ink/50 transition ${editingWaiterNote ? 'rotate-90' : ''}`}
                        />
                      </button>
                      {editingWaiterNote && (
                        <div className="pb-3.5 pl-8 space-y-2">
                          <div className="flex flex-wrap gap-1.5">
                            {['Extra cutlery', 'Extra tissue', 'Extra salt', 'No ice'].map(
                              (preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() =>
                                    setWaiterNote((cur) =>
                                      cur.includes(preset)
                                        ? cur
                                        : cur
                                        ? `${cur}, ${preset}`
                                        : preset
                                    )
                                  }
                                  className="rounded-full border border-navy/20 bg-ivory px-2.5 py-1 text-[11px] font-medium text-navy hover:border-gold"
                                >
                                  + {preset}
                                </button>
                              )
                            )}
                          </div>
                          <input
                            value={waiterNote}
                            onChange={(e) => setWaiterNote(e.target.value)}
                            placeholder="e.g. Bring extra cutlery & serviettes"
                            className={inp}
                          />
                        </div>
                      )}
                    </div>

                    {/* Split Bill Equally Row */}
                    <div>
                      <button
                        type="button"
                        onClick={() => setEditingSplit((v) => !v)}
                        className="flex w-full items-center gap-3.5 py-3.5 text-left"
                      >
                        <Users size={19} className="shrink-0 text-navy" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-navy">Split bill equally</p>
                          <p className="truncate text-xs text-ink/70">
                            {splitWays === 1
                              ? 'Full bill (1 person)'
                              : `Split ${splitWays} ways • ${kes(Math.ceil(grandTotal / splitWays))} each`}
                          </p>
                        </div>
                        <ChevronRight
                          size={18}
                          className={`text-ink/50 transition ${editingSplit ? 'rotate-90' : ''}`}
                        />
                      </button>
                      {editingSplit && (
                        <div className="pb-3.5 pl-8 space-y-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {[1, 2, 3, 4, 5, 6].map((w) => (
                              <button
                                key={w}
                                type="button"
                                onClick={() => {
                                  setSplitWays(w)
                                  if (w > 1) {
                                    setSplitPhones((prev) => {
                                      const next = Array.from({ length: w }, (_, idx) =>
                                        idx === 0 && !prev[0] ? mpesaPhone : prev[idx] || ''
                                      )
                                      return next
                                    })
                                  }
                                }}
                                className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                                  splitWays === w
                                    ? 'border-navy bg-navy text-gold'
                                    : 'border-navy/25 bg-ivory text-navy'
                                }`}
                              >
                                {w === 1 ? '1 (Full)' : `${w} ways`}
                              </button>
                            ))}
                          </div>
                          {splitWays > 1 && (
                            <div className="space-y-2">
                              {Array.from({ length: splitWays }, (_, idx) => {
                                const base = Math.floor(grandTotal / splitWays)
                                const rem = grandTotal - base * splitWays
                                const amt = base + (idx < rem ? 1 : 0)
                                const isMemberShare = idx === 0 && method === 'member' && !!member
                                return (
                                  <div key={idx} className="flex items-center gap-2">
                                    <span className="w-28 shrink-0 text-xs font-semibold text-navy">
                                      Share {idx + 1} • {kes(amt)}
                                    </span>
                                    {isMemberShare ? (
                                      <span className="flex-1 rounded-md border border-gold/60 bg-gold/10 px-2.5 py-1.5 text-xs font-semibold text-navy">
                                        Member Card #{member!.member_no}
                                      </span>
                                    ) : (
                                      <input
                                        type="tel"
                                        inputMode="numeric"
                                        value={splitPhones[idx] || ''}
                                        onChange={(e) => {
                                          const val = e.target.value
                                          setSplitPhones((prev) => {
                                            const copy = [...prev]
                                            copy[idx] = val
                                            return copy
                                          })
                                        }}
                                        placeholder="M-Pesa 07XX..."
                                        className={inp + ' py-1.5 text-xs'}
                                      />
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Basket Items */}
                  <div className="mt-4">
                    {cart.map((l) => (
                      <div key={l.key} className="mb-3 flex gap-3 border-b border-navy/10 pb-3">
                        <div className="flex-1">
                          <p className="text-sm font-semibold text-navy">{l.name}</p>
                          {l.notes && <p className="text-xs text-ink/60">{l.notes}</p>}
                          <p className="text-xs font-medium text-ink/80">
                            {kes(l.price * l.qty)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 text-sm">
                          <button
                            aria-label="Remove one"
                            onClick={() => step(l.key, -1)}
                            className="rounded-full border border-navy/20 p-1 hover:border-gold"
                          >
                            <Minus size={14} />
                          </button>
                          <span key={l.qty} className="rngc-step-number w-4 text-center font-semibold">{l.qty}</span>
                          <button
                            aria-label="Add one"
                            onClick={() => step(l.key, 1)}
                            className="rounded-full border border-navy/20 p-1 hover:border-gold"
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {saved > 0 && (
                    <p className="flex justify-between text-sm text-navy">
                      <span>Deal savings</span>
                      <span>-{kes(saved)}</span>
                    </p>
                  )}

                  {/* Tip (horizontal tile strip: Not now | 10% | 15% | 20% | 25% | Edit) */}
                  <div className="my-4">
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold text-navy">
                      <span>Tip the servers</span>
                      {tip > 0 && <span className="text-gold-text">{kes(tip)}</span>}
                    </div>
                    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 pr-4 scroll-px-4">
                      <button
                        type="button"
                        onClick={() => {
                          vibrateTap(10)
                          setTip(0)
                          setEditingTip(false)
                        }}
                        className={`flex min-w-[74px] shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-2.5 text-center transition ${
                          tip === 0 && !editingTip
                            ? 'border-navy bg-navy text-gold shadow-sm'
                            : 'border-navy/15 bg-ivory text-navy hover:border-gold'
                        }`}
                      >
                        <span className="text-xs font-semibold">Not now</span>
                      </button>

                      {[10, 15, 20, 25].map((pct) => {
                        const amt = Math.round((total * pct) / 100)
                        const active = !editingTip && tip > 0 && tip === amt
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => {
                              vibrateTap(10)
                              setTip(amt)
                              setEditingTip(false)
                            }}
                            className={`flex min-w-[76px] shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-2 text-center transition ${
                              active
                                ? 'border-navy bg-navy text-gold shadow-sm'
                                : 'border-navy/15 bg-ivory text-navy hover:border-gold'
                            }`}
                          >
                            <span className="text-xs font-bold">{pct}%</span>
                            <span
                              className={`mt-0.5 text-[11px] ${
                                active ? 'text-ivory/90' : 'text-ink/65'
                              }`}
                            >
                              {kes(amt)}
                            </span>
                          </button>
                        )
                      })}

                      <button
                        type="button"
                        onClick={() => {
                          vibrateTap(10)
                          setEditingTip((v) => !v)
                          setCustomTip(tip > 0 ? String(tip) : '')
                        }}
                        className={`flex min-w-[68px] shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-2.5 text-center transition ${
                          editingTip
                            ? 'border-navy bg-navy text-gold shadow-sm'
                            : 'border-navy/15 bg-ivory text-navy hover:border-gold'
                        }`}
                      >
                        <span className="text-xs font-semibold">Edit</span>
                      </button>
                    </div>

                    {editingTip && (
                      <div className="mt-2 flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={customTip}
                          onChange={(e) => {
                            setCustomTip(e.target.value)
                            const val = Math.max(0, Math.round(Number(e.target.value) || 0))
                            setTip(val)
                          }}
                          placeholder="Custom tip in KES"
                          className={inp}
                        />
                      </div>
                    )}
                  </div>

                  <p className="mb-4 flex justify-between text-lg font-bold text-navy">
                    <span>Total</span>
                    <span>{kes(grandTotal)}</span>
                  </p>

                  {stkStatus && (
                    <p className="mb-3 rounded-md border border-gold bg-gold/15 px-3 py-2 text-xs font-semibold text-navy">
                      {stkStatus}
                    </p>
                  )}
                  <Toast message={err} onClose={() => setErr('')} />
                  <HapticButton
                    disabled={busy}
                    onClick={pay}
                    className="flex w-full items-center justify-center rounded-full bg-navy py-3.5 text-sm font-semibold text-gold shadow-md transition hover:brightness-110 disabled:opacity-50"
                  >
                    {busy ? 'Processing payment...' : splitWays > 1 ? `Pay ${kes(grandTotal)} (${splitWays} shares)` : `Pay ${kes(grandTotal)}`}
                  </HapticButton>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {done && (() => {
        const createdMs = new Date(done.created_at).getTime() || Date.now()
        const estArrival = new Date(createdMs + 15 * 60000).toLocaleTimeString('en-KE', {
          hour: '2-digit',
          minute: '2-digit',
        })
        const latestArrival = new Date(createdMs + 25 * 60000).toLocaleTimeString('en-KE', {
          hour: '2-digit',
          minute: '2-digit',
        })
        const seatText = done.seating_area
          ? `${done.seating_area} #${done.table_no}`
          : `Table ${done.table_no}`
        const confirmTableMove = async (nextArea: AreaId, nextNum: number) => {
          const newLabel = SEATING_AREAS[nextArea].label
          const newSeatText = `${newLabel} #${nextNum}`
          setArea(nextArea)
          setTable(nextNum)
          setDone((cur) => (cur ? { ...cur, seating_area: newLabel, table_no: nextNum } : cur))
          try {
            const raw = localStorage.getItem('rngc-orders')
            if (raw) {
              const list = JSON.parse(raw) as Order[]
              localStorage.setItem(
                'rngc-orders',
                JSON.stringify(
                  list.map((o) =>
                    o.id === done.id ? { ...o, seating_area: newLabel, table_no: nextNum } : o
                  )
                )
              )
            }
          } catch {}
          try {
            await moveOrderTable(done.id, newLabel, nextNum)
          } catch {}
          await sendWaiterCall(
            newLabel,
            nextNum,
            `Moved table: ${seatText} → ${newSeatText} (Ref ${done.reference})`
          )
          setMovingTable(false)
          setMoveNotice(`Staff notified: moved to ${newSeatText}`)
          setTimeout(() => setMoveNotice(''), 6000)
        }

        const requestWaiterFromOrder = async () => {
          if (orderWaiterBusy) return
          setOrderWaiterMenuOpen(false)
          setOrderWaiterBusy(true)
          try {
            await sendWaiterCall(areaLabel, table, `Assistance requested for order ${done.reference}`)
            hapticDoubleConfirm()
            setWaiterToast('Waiter notified')
          } catch {
            hapticError()
            setWaiterToast('Could not contact the waiter. Please try again.')
          } finally {
            setOrderWaiterBusy(false)
          }
        }

        const submitOrderInstructions = async () => {
          const instructions = [...orderInstructionChips, orderInstructionNote.trim()].filter(Boolean).join(', ')
          if (!instructions || orderWaiterBusy) return
          setOrderWaiterBusy(true)
          try {
            await sendWaiterCall(areaLabel, table, `Order ${done.reference} instructions: ${instructions}`)
            hapticDoubleConfirm()
            setWaiterToast('Instructions sent to staff')
            setOrderInstructionsOpen(false)
          } catch {
            hapticError()
            setWaiterToast('Could not send instructions. Please try again.')
          } finally {
            setOrderWaiterBusy(false)
          }
        }

        const requestOrderCancellation = async () => {
          if (cancelRequested || cancelRequestBusy) return
          setCancelRequestBusy(true)
          try {
            await sendWaiterCall(areaLabel, table, `Cancellation request for order ${done.reference}`)
            setCancelRequested(true)
            setWaiterToast('Cancellation request sent to staff')
          } catch {
            hapticError()
            setWaiterToast('Could not send the cancellation request. Please try again.')
          } finally {
            setCancelRequestBusy(false)
          }
        }

        const orderHeader = (subtitle: string) => (
          <>
            <header className="relative z-20 grid grid-cols-[2.75rem_1fr_2.75rem] items-center gap-2 px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top,0px))]">
              <div className="relative">
                <button
                  type="button"
                  aria-label="Change table location"
                  aria-expanded={orderLocationOpen}
                  onClick={() => {
                    setMoveArea(area)
                    setMoveTableNum(table)
                    setOrderLocationOpen((open) => !open)
                    setOrderWaiterMenuOpen(false)
                  }}
                  className="grid h-11 w-11 place-items-center rounded-full bg-white text-navy shadow-sm transition-[transform,scale] motion-reduce:transition-none"
                >
                  <MapPin size={19} className="text-gold-text" />
                </button>
                {orderLocationOpen && (
                  <div className="rngc-popover rngc-popover-left absolute left-0 top-full z-[60] mt-2 w-[min(19rem,calc(100vw-2.5rem))] rounded-2xl border border-navy/10 bg-white p-3 text-navy shadow-xl">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink/60">Choose table location</p>
                    <div className="mb-3 flex rounded-full bg-navy/10 p-1">
                      {Object.values(SEATING_AREAS).map((location) => (
                        <button
                          key={location.id}
                          type="button"
                          onClick={() => {
                            setMoveArea(location.id)
                            if (moveTableNum > location.max) setMoveTableNum(1)
                          }}
                          className={`flex-1 rounded-full px-2 py-2 text-xs ${moveArea === location.id ? 'bg-white font-semibold text-navy shadow-sm' : 'text-ink/70'}`}
                        >
                          {location.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {Array.from({ length: SEATING_AREAS[moveArea].max }, (_, idx) => idx + 1).map((number) => (
                        <button
                          key={number}
                          type="button"
                          onClick={() => {
                            setOrderLocationOpen(false)
                            void confirmTableMove(moveArea, number)
                          }}
                          className={`rounded-lg py-2 text-xs font-semibold ${moveArea === area && number === table ? 'bg-navy text-gold' : 'bg-cream text-navy'}`}
                        >
                          #{number}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="min-w-0 text-center">
                <p className="truncate text-sm font-bold text-navy sm:text-base">Royal Nairobi Golf Club</p>
                <p className="mt-0.5 text-xs text-ink/65">{subtitle}</p>
              </div>
              <div className="relative justify-self-end">
                <button
                  type="button"
                  aria-label="Waiter options"
                  aria-expanded={orderWaiterMenuOpen}
                  onClick={() => {
                    if (!orderWaiterMenuOpen) hapticArm()
                    setOrderWaiterMenuOpen((open) => !open)
                    setOrderLocationOpen(false)
                  }}
                  className="grid h-11 w-11 place-items-center rounded-full bg-white text-navy shadow-sm transition-[transform,scale] motion-reduce:transition-none"
                >
                  <BellRing size={18} className="text-gold-text" />
                </button>
                {orderWaiterMenuOpen && (
                  <div role="menu" aria-label="Waiter options" className="rngc-popover absolute right-0 top-full z-[60] mt-2 w-52 overflow-hidden rounded-2xl border border-navy/10 bg-white p-2 text-navy shadow-xl">
                    <button type="button" role="menuitem" disabled={orderWaiterBusy} onClick={() => void requestWaiterFromOrder()} className="w-full rounded-xl px-3 py-3 text-left text-sm font-semibold hover:bg-cream disabled:opacity-50">{orderWaiterBusy ? 'Sending…' : 'Call Waiter'}</button>
                    <button type="button" role="menuitem" onClick={() => { setOrderWaiterMenuOpen(false); setOrderInstructionsOpen(true) }} className="w-full rounded-xl px-3 py-3 text-left text-sm font-semibold hover:bg-cream">Add Instructions</button>
                  </div>
                )}
              </div>
            </header>
            {orderInstructionsOpen && (
              <Sheet title="Add Instructions" eyebrow="ORDER HELP" bottomSheet dragToDismiss onClose={() => setOrderInstructionsOpen(false)}>
                <p className="mb-3 text-sm text-ink/70">Send a quick note to the team for this order.</p>
                <div className="mb-4 flex flex-wrap gap-2">
                  {['Extra cutlery', 'No ice', 'Extra sauce'].map((chip) => {
                    const active = orderInstructionChips.includes(chip)
                    return (
                      <button
                        key={chip}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setOrderInstructionChips((current) => active ? current.filter((item) => item !== chip) : [...current, chip])}
                        className={`rounded-full border px-3 py-2 text-xs font-semibold ${active ? 'border-navy bg-navy text-gold' : 'border-navy/15 bg-white text-navy'}`}
                      >
                        {chip}
                      </button>
                    )
                  })}
                </div>
                <textarea
                  value={orderInstructionNote}
                  onChange={(event) => setOrderInstructionNote(event.target.value.slice(0, 160))}
                  rows={3}
                  placeholder="Add a short note"
                  className="w-full resize-none rounded-2xl border border-navy/15 bg-white px-4 py-3 text-sm text-navy placeholder:text-ink/45"
                />
                <button
                  type="button"
                  disabled={orderWaiterBusy || (!orderInstructionChips.length && !orderInstructionNote.trim())}
                  onClick={() => void submitOrderInstructions()}
                  className="mt-4 w-full rounded-full bg-navy px-5 py-3 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {orderWaiterBusy ? 'Sending…' : 'Send to staff'}
                </button>
              </Sheet>
            )}
          </>
        )

        if (done.status === 'New') {
          return (
            <div className="fixed inset-0 z-50 flex min-h-[100dvh] flex-col bg-[#FAF9F6] text-ink">
              <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                {orderHeader(placementSent ? 'Order Confirmed' : 'Sending to the kitchen')}

                <main className="flex flex-1 flex-col items-center justify-center pb-6">
                  <div className="relative grid h-64 w-64 place-items-center sm:h-72 sm:w-72" aria-live="polite" aria-label={placementSent ? 'Order sent to the kitchen' : 'Sending order to the kitchen'}>
                    <div aria-hidden="true" className="absolute inset-0 rounded-full border border-[#C8A24B]/30" />
                    <div aria-hidden="true" className="absolute inset-[1.6rem] rounded-full border border-[#C8A24B]/45" />
                    <div aria-hidden="true" className="absolute inset-[3.2rem] rounded-full border border-[#C8A24B]/60" />
                    <div className="relative grid h-24 w-24 place-items-center rounded-full bg-[#0B2D5B] shadow-sm">
                      <span aria-hidden="true" className={`absolute h-9 w-9 rounded-full border-[3px] border-[#C8A24B]/30 border-t-[#C8A24B] transition-[transform,opacity] duration-300 ease-out motion-reduce:animate-none motion-reduce:transition-none ${placementSent ? 'scale-75 opacity-0' : 'animate-spin scale-100 opacity-100'}`} />
                      <Check size={42} strokeWidth={2.5} aria-hidden="true" className={`text-[#C8A24B] transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none ${placementSent ? 'scale-100 opacity-100' : 'scale-75 opacity-0'}`} />
                    </div>
                  </div>

                  <div className="-mx-5 mt-auto w-[calc(100%+2.5rem)] rounded-t-3xl border-t border-[#C8A24B]/25 bg-white px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-6 text-center shadow-[0_-8px_24px_rgba(11,45,91,0.05)]">
                    <p className="mb-4 text-sm font-semibold text-navy" aria-live="polite">
                      {cancelRequested
                        ? 'Your cancellation request was sent to staff.'
                        : placementSent
                          ? 'Order has been sent to the kitchen'
                          : 'Sending your order to the kitchen…'}
                    </p>
                    <button
                      type="button"
                      disabled={cancelRequested || cancelRequestBusy}
                      onClick={() => void requestOrderCancellation()}
                      className="w-full rounded-full border border-[#0B2D5B]/25 bg-white px-5 py-3.5 text-sm font-semibold text-[#0B2D5B] transition-[transform,scale,opacity] duration-200 disabled:opacity-50 motion-reduce:transition-none"
                    >
                      {cancelRequested ? 'Cancellation Requested' : cancelRequestBusy ? 'Sending request…' : 'Cancel Request'}
                    </button>
                  </div>
                </main>
              </div>
            </div>
          )
        }

        if (done.status === 'Preparing' || done.status === 'Out for Delivery') {
          return (
            <div className="fixed inset-0 z-50 flex flex-col bg-cream text-ink">
              <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
                {orderHeader('Order Confirmed')}

                {/* ETA & Segmented Progress Bar */}
                <div className="px-5 pt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="font-display text-4xl font-bold text-navy">
                      {estArrival}
                    </span>
                    <span className="text-xs font-medium text-ink/70">Estimated arrival</span>
                  </div>

                  <h2 className="mt-3 font-display text-2xl font-bold text-navy">
                    {done.status === 'Preparing'
                      ? 'Preparing your order...'
                      : 'On the way to your table...'}
                  </h2>
                  <p className="mt-0.5 text-xs text-ink/70">
                    Latest arrival by {latestArrival}
                  </p>
                </div>

                {/* Center Royal Illustration */}
                <div className="flex flex-1 items-center justify-center p-6">
                  {done.status === 'Preparing' ? (() => {
                    const variant =
                      done.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 3
                    if (variant === 1) {
                      // Wok over flames with pouring oil bottle & spice bowls (Royal Navy & Gold)
                      return (
                        <svg viewBox="0 0 180 160" className="h-48 w-48" aria-hidden="true">
                          {/* Pouring bottle */}
                          <g transform="rotate(-24 48 48)">
                            <rect x="28" y="30" width="38" height="22" rx="5" fill="#0B2D5B" />
                            <rect x="66" y="36" width="12" height="10" rx="2" fill="#C8A24B" />
                            <rect x="36" y="35" width="18" height="12" rx="2" fill="#C8A24B" opacity="0.85" />
                          </g>
                          {/* Flames */}
                          <path d="M74 92c0-10 8-18 8-18s8 8 8 18c0 5-3 8-8 8s-8-3-8-8Z" fill="#C8A24B" />
                          <path d="M92 92c0-12 9-22 9-22s9 10 9 22c0 6-4 9-9 9s-9-3-9-9Z" fill="#D97706" />
                          <path d="M110 92c0-9 7-16 7-16s7 7 7 16c0 5-3 8-7 8s-7-3-7-8Z" fill="#C8A24B" />
                          {/* Spatula */}
                          <rect x="103" y="42" width="6" height="44" rx="3" transform="rotate(14 103 42)" fill="#0B2D5B" />
                          {/* Wok */}
                          <rect x="34" y="96" width="112" height="8" rx="4" fill="#0B2D5B" />
                          <path d="M46 100h88c-4 22-20 34-44 34s-40-12-44-34Z" fill="#0B2D5B" />
                          {/* Spice bowls */}
                          <path d="M112 128h24c-2 8-6 12-12 12s-10-4-12-12Z" fill="#C8A24B" />
                          <path d="M138 128h24c-2 8-6 12-12 12s-10-4-12-12Z" fill="#173D73" />
                        </svg>
                      )
                    }
                    if (variant === 2) {
                      // Chef's skillet & cloche prep
                      return (
                        <svg viewBox="0 0 160 160" className="h-44 w-44" aria-hidden="true">
                          <path d="M52 44c0-8 8-10 8-18M80 40c0-8 8-10 8-18M108 44c0-8 8-10 8-18" stroke="#C8A24B" strokeWidth="3.5" strokeLinecap="round" fill="none" />
                          <rect x="14" y="88" width="36" height="9" rx="4.5" fill="#C8A24B" />
                          <path d="M46 84h84v14c0 16-14 26-42 26s-42-10-42-26V84Z" fill="#0B2D5B" />
                          <ellipse cx="88" cy="84" rx="42" ry="8" fill="#173D73" />
                          <circle cx="78" cy="76" r="7" fill="#C8A24B" />
                          <circle cx="96" cy="78" r="6" fill="#FAF9F6" />
                        </svg>
                      )
                    }
                    // Default variant 0: Simmering pot
                    return (
                      <svg viewBox="0 0 160 160" className="h-44 w-44" aria-hidden="true">
                        <path d="M58 34c0-8 8-10 8-18M80 30c0-8 8-10 8-18M102 34c0-8 8-10 8-18" stroke="#C8A24B" strokeWidth="3.5" strokeLinecap="round" fill="none" />
                        <rect x="38" y="64" width="84" height="62" rx="10" fill="#0B2D5B" />
                        <rect x="46" y="72" width="12" height="46" rx="4" fill="#173D73" />
                        <rect x="26" y="76" width="12" height="8" rx="4" fill="#C8A24B" />
                        <rect x="122" y="76" width="12" height="8" rx="4" fill="#C8A24B" />
                        <path d="M44 64c6-12 22-18 36-18s30 6 36 18Z" fill="#FAF9F6" stroke="#C8A24B" strokeWidth="3" />
                        <rect x="86" y="34" width="7" height="32" rx="3.5" transform="rotate(22 86 34)" fill="#C8A24B" />
                      </svg>
                    )
                  })() : (() => {
                    const outVariant =
                      done.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 3
                    if (outVariant === 1) {
                      // Serving tray with plate & drink glass in motion
                      return (
                        <svg viewBox="0 0 180 160" className="h-44 w-44" aria-hidden="true">
                          <path d="M22 72h18M16 86h24" stroke="#C8A24B" strokeWidth="3.5" strokeLinecap="round" />
                          <circle cx="84" cy="84" r="24" fill="#FAF9F6" stroke="#0B2D5B" strokeWidth="5" />
                          <circle cx="84" cy="84" r="12" fill="#C8A24B" opacity="0.85" />
                          <path d="M122 54h22l-4 40h-14l-4-40Z" fill="#0B2D5B" />
                          <rect x="120" y="48" width="26" height="6" rx="3" fill="#C8A24B" />
                          <rect x="38" y="108" width="118" height="10" rx="5" fill="#0B2D5B" />
                        </svg>
                      )
                    }
                    if (outVariant === 2) {
                      // Golf club / runner express delivery motion
                      return (
                        <svg viewBox="0 0 180 160" className="h-44 w-44" aria-hidden="true">
                          <path d="M24 66h28M18 82h34M28 98h24" stroke="#C8A24B" strokeWidth="3.5" strokeLinecap="round" />
                          <rect x="64" y="54" width="76" height="54" rx="12" fill="#0B2D5B" />
                          <circle cx="102" cy="81" r="14" fill="#C8A24B" />
                          <path d="M96 81h12M102 75v12" stroke="#0B2D5B" strokeWidth="3" strokeLinecap="round" />
                          <circle cx="80" cy="120" r="10" fill="#0B2D5B" stroke="#C8A24B" strokeWidth="3" />
                          <circle cx="126" cy="120" r="10" fill="#0B2D5B" stroke="#C8A24B" strokeWidth="3" />
                        </svg>
                      )
                    }
                    // Default variant 0: Royal cloche dome
                    return (
                      <svg viewBox="0 0 160 160" className="h-44 w-44" aria-hidden="true">
                        <circle cx="80" cy="48" r="8" fill="#C8A24B" />
                        <path d="M30 106a50 50 0 0 1 100 0Z" fill="#0B2D5B" />
                        <path d="M46 96a36 36 0 0 1 22-30" stroke="#C8A24B" strokeWidth="3.5" strokeLinecap="round" fill="none" />
                        <rect x="20" y="106" width="120" height="10" rx="5" fill="#C8A24B" />
                      </svg>
                    )
                  })()}
                </div>

                {/* Bottom Delivery Details Drawer */}
                <div className="rounded-t-2xl border-t border-gold/40 bg-ivory p-5 shadow-lg">
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-navy/20" />
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl font-bold text-navy">Delivery Details</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setMoveArea(area)
                        setMoveTableNum(table)
                        setMovingTable((v) => !v)
                      }}
                      className="text-xs font-semibold text-gold-text underline underline-offset-2"
                    >
                      {movingTable ? 'Cancel' : 'Moved tables?'}
                    </button>
                  </div>
                  {moveNotice && (
                    <p className="mt-2 rounded-md bg-gold/20 px-2.5 py-1 text-xs font-semibold text-navy">
                      {moveNotice}
                    </p>
                  )}
                  {movingTable && (
                    <div className="mt-3 space-y-2 rounded-xl border border-navy/15 bg-cream p-3">
                      <div className="flex rounded-full bg-navy/10 p-1">
                        {Object.values(SEATING_AREAS).map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              setMoveArea(a.id)
                              if (moveTableNum > a.max) setMoveTableNum(1)
                            }}
                            className={`flex-1 rounded-full py-1 text-xs ${
                              moveArea === a.id
                                ? 'bg-white font-semibold text-navy shadow-sm'
                                : 'text-ink/70'
                            }`}
                          >
                            {a.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-6 gap-1">
                        {Array.from({ length: SEATING_AREAS[moveArea].max }, (_, i) => i + 1).map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => confirmTableMove(moveArea, n)}
                            className={`rounded py-1 text-xs font-semibold ${
                              moveTableNum === n && moveArea === area
                                ? 'bg-navy text-gold'
                                : 'bg-ivory text-navy hover:bg-gold/25'
                            }`}
                          >
                            #{n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        }

        if (done.status === 'Served') return null

        // Fallback for any unrecognized status.
        return (
          <div className="fixed inset-0 z-50 flex flex-col bg-cream text-ink">
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col p-6">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setDone(null)}
                  className="rounded-full p-2 text-navy hover:bg-navy/10"
                >
                  <X size={20} />
                </button>

              </div>

              <h2 className="mt-6 font-display text-4xl font-bold text-navy">
                Enjoy your order!
              </h2>
              <p className="mt-2 text-sm text-ink/75">
                Thank you for dining at Royal Nairobi Golf Club. Let us know how it went.
              </p>

              <div className="flex flex-1 items-center justify-center p-6">
                {(() => {
                  const servedVariant =
                    done.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 3
                  if (servedVariant === 1) {
                    // Plated gourmet dish with fork & knife + gold sparkles
                    return (
                      <svg viewBox="0 0 180 160" className="h-44 w-44" aria-hidden="true">
                        <circle cx="90" cy="86" r="44" fill="#0B2D5B" />
                        <circle cx="90" cy="86" r="32" fill="#FAF9F6" />
                        <circle cx="90" cy="86" r="18" fill="#C8A24B" />
                        <rect x="28" y="48" width="6" height="72" rx="3" fill="#0B2D5B" />
                        <rect x="146" y="48" width="6" height="72" rx="3" fill="#0B2D5B" />
                        <path d="M34 26l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM142 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#C8A24B" />
                      </svg>
                    )
                  }
                  if (servedVariant === 2) {
                    // Two celebratory glasses / drinks toast with gold stars
                    return (
                      <svg viewBox="0 0 180 160" className="h-44 w-44" aria-hidden="true">
                        <g transform="rotate(-10 66 80)">
                          <path d="M48 48h36l-4 42H52l-4-42Z" fill="#0B2D5B" />
                          <rect x="63" y="90" width="6" height="28" fill="#0B2D5B" />
                          <rect x="52" y="116" width="28" height="6" rx="3" fill="#C8A24B" />
                        </g>
                        <g transform="rotate(10 114 80)">
                          <path d="M96 48h36l-4 42h-28l-4-42Z" fill="#C8A24B" />
                          <rect x="111" y="90" width="6" height="28" fill="#0B2D5B" />
                          <rect x="100" y="116" width="28" height="6" rx="3" fill="#0B2D5B" />
                        </g>
                        <path d="M90 22l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#C8A24B" />
                      </svg>
                    )
                  }
                  // Default variant 0: Royal dining bag & gift box with gold ribbon
                  return (
                    <svg viewBox="0 0 160 160" className="h-44 w-44" aria-hidden="true">
                      <path d="M56 58V48a24 24 0 0 1 48 0v10" stroke="#C8A24B" strokeWidth="5" fill="none" strokeLinecap="round" />
                      <rect x="38" y="58" width="84" height="68" rx="10" fill="#0B2D5B" />
                      <rect x="74" y="58" width="12" height="68" fill="#C8A24B" />
                      <circle cx="80" cy="92" r="15" fill="#FAF9F6" />
                      <path d="M74 92l4 4 9-9" stroke="#0B2D5B" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                      <path d="M30 34l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM128 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#C8A24B" />
                    </svg>
                  )
                })()}
              </div>

              <div className="space-y-2.5 pb-4">
                <button
                  type="button"
                  onClick={() => {
                    const current = done
                    setDone(null)
                    setRateOrder(current)
                    setRating(5)
                    setReviewText('')
                    setReviewDone(false)
                    setOpen('rate')
                  }}
                  className="w-full rounded-lg bg-navy py-3.5 text-sm font-semibold text-gold shadow-md transition hover:brightness-110"
                >
                  Rate Order
                </button>
                <button
                  type="button"
                  onClick={() => setDone(null)}
                  className="w-full rounded-lg border border-navy/25 bg-ivory py-3.5 text-sm font-semibold text-navy transition hover:border-gold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

function Sheet({
  title,
  eyebrow,
  onClose,
  children,
  side,
  bottomSheet,
  dragToDismiss,
}: {
  title: string
  eyebrow?: string
  onClose: () => void
  children: ReactNode
  side?: boolean
  bottomSheet?: boolean
  dragToDismiss?: boolean
}) {
  const dragStartY = useRef<number | null>(null)
  const dragYRef = useRef(0)
  const [dragY, setDragY] = useState(0)
  const updateDragY = (value: number) => {
    dragYRef.current = value
    setDragY(value)
  }
  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragToDismiss || event.pointerType === 'mouse') return
    dragStartY.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return
    updateDragY(Math.max(0, event.clientY - dragStartY.current))
  }
  const endDrag = () => {
    if (dragStartY.current === null) return
    const shouldDismiss = dragYRef.current > 96
    dragStartY.current = null
    updateDragY(0)
    if (shouldDismiss) onClose()
  }
  return (
    <div className={`rngc-modal-backdrop fixed inset-0 z-50 flex ${bottomSheet ? 'bg-[#0B2D5B]/40 backdrop-blur-sm' : 'bg-black/50 backdrop-blur-sm'}`} onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={dragToDismiss ? { translate: `0 ${dragY}px` } : undefined}
        className={`rngc-sheet-panel flex w-full flex-col overflow-y-auto bg-cream ${bottomSheet ? 'max-h-[90dvh]' : 'max-h-full'} ${side ? 'rngc-sheet-panel-right' : ''} ${dragToDismiss && dragY === 0 ? 'rngc-drag-resting' : ''} ${
          bottomSheet
            ? 'mt-auto rounded-t-3xl pb-[env(safe-area-inset-bottom,0px)] sm:m-auto sm:max-w-lg sm:self-center sm:rounded-3xl'
            : side
              ? 'ml-auto h-full max-w-md'
              : 'm-auto max-w-lg self-end rounded-t-xl sm:self-center sm:rounded-xl'
        }`}
      >
        {bottomSheet ? (
          <>
            <div
              aria-hidden="true"
              className="mx-auto mt-2 h-1 w-10 touch-none rounded-full bg-navy/20 sm:hidden"
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={() => { dragStartY.current = null; updateDragY(0) }}
            />
            <div className="flex items-start justify-between px-5 pb-3 pt-4">
              <div>
                {eyebrow && <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#C8A24B]">{eyebrow}</p>}
                <h3 className="mt-1 font-display text-2xl font-bold text-[#0B2D5B]">{title}</h3>
              </div>
              <button type="button" aria-label="Close" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-navy shadow-sm">
                <X size={18} />
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between border-b border-gold/40 px-5 py-4">
            <h3 className="font-display text-2xl font-bold text-navy">{title}</h3>
            <button type="button" aria-label="Close" onClick={onClose}>
              <X />
            </button>
          </div>
        )}
        <div className="flex-1 p-5">{children}</div>
      </div>
    </div>
  )
}

const SHOT_VARIANTS: Record<string, { doubleId: string; doubleName: string; doublePrice: number }> = {
  br5: { doubleId: 'br6', doubleName: 'Cappuccino (Double / Large)', doublePrice: 300 },
  br8: { doubleId: 'br9', doubleName: 'Café Mocha (Double / Large)', doublePrice: 380 },
}

function Custom({
  thing,
  onClose,
  onAdd,
}: {
  thing: Item | Deal
  onClose: () => void
  onAdd: (l: Pick, n: number) => void
}) {
  const it = thing as Item
  const deal = 'options' in thing
  const shotVariant = !deal ? SHOT_VARIANTS[thing.id] : undefined
  const fields: Field[] = deal
    ? (thing as Deal).options
    : [
        ...(it.id === 'br1'
          ? [{ key: 'Tea Style', choices: ['Kenyan Style', 'Masala', 'Ginger', 'Lemon', 'English'] }]
          : []),
        ...(it.id === 'br11' ? [{ key: 'Serve', choices: ['Hot', 'Cold'] }] : []),
        ...(shotVariant
          ? [{ key: 'Size / Shots', choices: ['Single (1 Shot · Regular)', 'Double (2 Shots · Large)'] }]
          : []),
        ...(it.tags.includes('Spicy') ? [{ key: 'Spice', choices: ['Mild', 'Medium', 'Hot'] }] : []),
        ...(['Mains: Chicken, Meat & Fish', 'Indian Corner (Veg & Non-Veg)'].includes(it.category)
          ? [{ key: 'Side', choices: ['Chips', 'Ugali', 'Rice', 'Kachumbari'] }]
          : []),
      ]
  const [v, setV] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.choices ? f.choices[0] : '']))
  )
  const [note, setNote] = useState('')
  const [n, setN] = useState(1)

  const isDouble = !!shotVariant && v['Size / Shots']?.startsWith('Double')
  const effectiveId = isDouble ? shotVariant.doubleId : thing.id
  const effectiveName = isDouble
    ? shotVariant.doubleName
    : shotVariant
    ? `${thing.name} (Single / Regular)`
    : thing.name
  const effectivePrice = isDouble ? shotVariant.doublePrice : thing.price

  const notes = [...Object.entries(v), ['Note', note]]
    .filter((e) => e[1])
    .map((e) => e.join(': '))
    .join(', ')

  return (
    <Sheet title="Customize your order" onClose={onClose} side>
      <h4 className="font-display text-2xl font-bold text-navy">{thing.name}</h4>
      <p className="mb-5 mt-1 text-sm text-ink/70">{thing.description}</p>
      {fields.map((f) => (
        <section key={f.key} className="mb-4 overflow-hidden rounded-2xl border border-navy/10 bg-white">
          <div className="flex items-center justify-between border-b border-navy/10 bg-cream px-4 py-3">
            <div><p className="font-semibold text-navy">{f.key}</p><p className="text-xs text-ink/65">{f.choices ? 'Choose one' : 'Optional'}</p></div>
            <span className="text-xs font-semibold text-navy">{f.choices ? 'Required' : 'Optional'}</span>
          </div>
          {f.choices ? (
            <div className="divide-y divide-navy/10 px-4">
              {f.choices.map((c) => {
                const active = v[f.key] === c
                const priceHint =
                  f.key === 'Size / Shots' && shotVariant
                    ? c.startsWith('Double')
                      ? ` · ${kes(shotVariant.doublePrice)}`
                      : ` · ${kes(thing.price)}`
                    : ''
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setV({ ...v, [f.key]: c })}
                    className="flex w-full items-start gap-3 py-3.5 text-left text-sm text-ink"
                  >
                    <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${active ? 'border-navy' : 'border-navy/25'}`}>{active && <span className="h-2.5 w-2.5 rounded-full bg-navy" />}</span>
                    <span className="flex-1">{c}{priceHint && <span className="block pt-1 text-xs text-ink/60">{priceHint.trim()}</span>}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <input
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
              placeholder="For example: Happy birthday, Mum"
              className={inp}
            />
          )}
        </section>
      ))}
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Special instructions (optional)"
        className={inp + ' mb-4 min-h-24 rounded-xl text-base'}
        rows={2}
      />
      <div className="sticky bottom-0 flex items-center gap-4 border-t border-navy/10 bg-cream py-3">
        <div className="flex items-center gap-3 rounded-md border border-navy/20 bg-ivory px-3 py-1.5">
          <button aria-label="Fewer" onClick={() => setN(Math.max(1, n - 1))}>
            <Minus size={16} />
          </button>
          <span key={n} className="rngc-step-number font-semibold">{n}</span>
          <button aria-label="More" onClick={() => setN(n + 1)}>
            <Plus size={16} />
          </button>
        </div>
        <HapticButton
          className={btn + ' flex-1 text-center'}
          onClick={() =>
            onAdd(
              {
                id: effectiveId,
                name: effectiveName,
                price: effectivePrice,
                was: deal ? (thing as Deal).was : effectivePrice,
                notes,
              },
              n
            )
          }
        >
          Add to order · {kes(effectivePrice * n)}
        </HapticButton>
      </div>
    </Sheet>
  )
}

function MemberModal({
  onClose,
  onDone,
}: {
  onClose: () => void
  onDone: (m: Member) => void
}) {
  const [no, setNo] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    setErr('')
    let m: Member | null = null
    if (supabase) {
      try {
        const response = await fetch('/api/member/verify', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberNo: no.trim(), pin }),
        })
        const result = await response.json() as { member?: Member; error?: string }
        if (response.ok) m = result.member || null
        else setErr(result.error || 'Could not verify this Member Card.')
      } catch { setErr('Could not connect to member verification. Please try again.') }
    } else if (no.trim() === '1682' && pin === '1234') {
      m = { member_no: '1682', name: 'Andrew', card_last4: '4417' }
    }
    setBusy(false)
    if (m) onDone(m)
    else {
      setErr((current) => current || 'Those details do not match a member. Check the number and 4-digit PIN.')
      hapticError()
    }
  }
  return (
    <Sheet title="Link Member Card" eyebrow="RNGC ACCOUNT" onClose={onClose} bottomSheet dragToDismiss>
      <button
        onClick={() => {
          setNo('1682')
          setPin('1234')
        }}
        className="rngc-demo-pill mb-5 w-full rounded-full border border-[#C8A24B]/25 bg-[#C8A24B]/[0.12] px-4 py-3 text-sm font-semibold text-navy"
      >
        Demo: Member #1682 · Andrew
      </button>
      <label className="mb-4 block">
        <span className="mb-1.5 ml-1 block text-xs font-semibold text-navy">Member number</span>
        <input
          value={no}
          onChange={(e) => { setNo(e.target.value.replace(/\D/g, '').slice(0, 12)); setErr('') }}
          placeholder="Enter your member number"
          inputMode="numeric"
          autoComplete="username"
          className={`w-full rounded-full border border-navy/15 bg-white px-5 py-3 text-sm text-navy placeholder:text-ink/45 ${err ? 'auth-shake' : ''}`}
        />
      </label>
      <label className="mb-4 block">
        <span className="mb-1.5 ml-1 block text-xs font-semibold text-navy">4-digit PIN</span>
        <input
          value={pin}
          onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 4)); setErr('') }}
          placeholder="Enter your PIN"
          inputMode="numeric"
          type="password"
          autoComplete="current-password"
          className={`w-full rounded-full border border-navy/15 bg-white px-5 py-3 text-sm text-navy placeholder:text-ink/45 ${err ? 'auth-shake' : ''}`}
        />
      </label>
      {err && (
        <p role="alert" className="mb-3 text-sm text-red-700">
          {err}
        </p>
      )}
      <button
        disabled={busy || pin.length < 4 || !no}
        onClick={go}
        className="w-full rounded-full bg-[#0B2D5B] px-5 py-3.5 text-sm font-semibold text-white transition disabled:opacity-40"
      >
        {busy ? 'Checking...' : 'Verify and sign in'}
      </button>
    </Sheet>
  )
}
