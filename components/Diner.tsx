'use client'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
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
  Download,
  RotateCcw,
  Users,
} from 'lucide-react'
import TopBar from './TopBar'
import { ReserveTableModal } from './ReserveTableModal'
import HapticButton from './HapticButton'
import { hapticArm, hapticDoubleConfirm, hapticError, vibrateTap } from '@/lib/haptics'
import type { Member } from './TopBar'
import { MENU, DEALS, CATS, CAT_META, SEATING_AREAS, normalizeArea, formatSeat, kes } from '@/lib/data'
import type { Item, Deal, Field, AreaId } from '@/lib/data'
import { supabase } from '@/lib/supabase'
import { cancelOrder, loadLastOrder, moveOrderTable, saveOrder, subscribeOrder } from '@/lib/orders'
import type { Order } from '@/lib/orders'
import { fetchMenu, subscribeMenu } from '@/lib/menuStock'
import { sendWaiterCall } from '@/lib/waiterCalls'
import { saveReview } from '@/lib/reviews'
import { normalizeKenyanPhone } from '@/lib/kenyanPhone'


type Line = { key: string; id: string; name: string; price: number; was: number; qty: number; notes: string }
type Pick = { id: string; name: string; price: number; was: number; notes: string }
type WaiterState = 'idle' | 'armed' | 'sending' | 'sent' | 'error'

const DIETARY_FILTERS = ['Vegetarian', 'Spicy', 'Gluten-Free', 'Nut-Free'] as const
const btn =
  'rounded-md bg-gold px-5 py-2.5 text-sm font-semibold text-navy hover:brightness-105 disabled:opacity-50 transition'
const inp = 'w-full rounded-md border border-navy/25 bg-ivory px-3 py-2 text-sm'

function printRngcBill() {
  if (typeof window === 'undefined') return
  const cleanup = () => document.body.classList.remove('print-rngc-bill')
  document.body.classList.add('print-rngc-bill')
  window.addEventListener('afterprint', cleanup, { once: true })
  window.setTimeout(cleanup, 60_000)
  window.requestAnimationFrame(() => window.print())
}

function getClubGreeting(firstName?: string): { headline: string; isEvening: boolean; holiday: boolean } {
  const now = new Date()
  const month = now.getMonth() + 1
  const day = now.getDate()
  const hour = now.getHours()
  const isEvening = hour >= 17 || hour < 5

  let base =
    hour >= 5 && hour < 12
      ? 'Good morning'
      : hour >= 12 && hour < 17
      ? 'Good afternoon'
      : 'Good evening'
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
    headline: firstName ? `${base}, ${firstName}` : base,
    isEvening,
    holiday,
  }
}

function WaiterControl({
  state,
  onClick,
  full = false,
}: {
  state: WaiterState
  onClick: () => void
  full?: boolean
}) {
  const label =
    state === 'armed'
      ? 'Call waiter?'
      : state === 'sending'
      ? 'Sending…'
      : state === 'sent'
      ? 'Waiter notified'
      : full
      ? 'Call Waiter'
      : ''

  return (
    <button
      type="button"
      data-waiter-control
      aria-label={
        state === 'sent'
          ? 'A waiter is on the way'
          : state === 'sending'
          ? 'Sending waiter request'
          : state === 'armed'
          ? 'Confirm call waiter'
          : 'Call Waiter'
      }
      title={state === 'sent' ? 'A waiter is on the way' : undefined}
      disabled={state === 'sending'}
      onClick={onClick}
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-full border border-gold/60 bg-[#0B2D5B] font-semibold text-ivory shadow-lg transition-transform active:scale-[0.97] disabled:cursor-wait disabled:opacity-80 ${
        full
          ? 'min-w-36 px-5 text-sm'
          : state === 'armed' || state === 'sending'
          ? 'px-4 text-xs'
          : 'w-12'
      }`}
    >
      {state === 'sent' ? (
        <Check size={18} className="text-gold" />
      ) : state === 'sending' ? (
        <Clock size={17} className="text-gold" />
      ) : (
        <BellRing size={18} className="text-gold" />
      )}
      {label && state !== 'sent' && <span className="whitespace-nowrap">{label}</span>}
    </button>
  )
}

export default function Diner() {
  const sp = useSearchParams()
  const [area, setArea] = useState<AreaId>(normalizeArea(sp.get('area')))
  const [table, setTable] = useState(
    Number(sp.get('table')) || (normalizeArea(sp.get('area')) === 'clubhouse' ? 6 : 1)
  )
  const areaLabel = SEATING_AREAS[area].label
  const seatLabel = formatSeat(area, table)
  const changeArea = (next: AreaId) => {
    setArea(next)
    if (table > SEATING_AREAS[next].max) setTable(1)
  }

  const [member, setMember] = useState<Member | null>(null)
  const [menu, setMenu] = useState<Item[]>(MENU)
  const [deals, setDeals] = useState<Deal[]>(DEALS)
  const [cat, setCat] = useState('All')
  const [dietFilter, setDietFilter] = useState<string>('')
  const [q, setQ] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [reserveOpen, setReserveOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const [pick, setPick] = useState<Item | Deal | null>(null)
  const [cart, setCart] = useState<Line[]>([])
  const [tip, setTip] = useState(0)
  const [open, setOpen] = useState('')
  const [done, setDone] = useState<Order | null>(null)
  const [editingTip, setEditingTip] = useState(false)
  const [customTip, setCustomTip] = useState('')
  const [method, setMethod] = useState<'mpesa' | 'member'>('mpesa')
  const [guestName, setGuestName] = useState('')
  const [returningName, setReturningName] = useState('')
  const [mpesaPhone, setMpesaPhone] = useState('')
  const [stkStatus, setStkStatus] = useState('')
  const [waiterState, setWaiterState] = useState<WaiterState>('idle')
  const waiterStateRef = useRef<WaiterState>('idle')
  const [waiterToast, setWaiterToast] = useState('')
  const [waiterErrorToast, setWaiterErrorToast] = useState(false)
  const waiterArmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const waiterCooldownTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const waiterToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const changeWaiterState = (next: WaiterState) => {
    waiterStateRef.current = next
    setWaiterState(next)
  }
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
  const [memShake, setMemShake] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [lastOrder, setLastOrder] = useState<Order | null>(null)
  const [orderAgainNotice, setOrderAgainNotice] = useState('')
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelErr, setCancelErr] = useState('')
  const [detailsExpanded, setDetailsExpanded] = useState(false)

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
      setLastOrder(loadLastOrder())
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
    if (!open && !reserveOpen && !pick && !done) return
    const prevBody = document.body.style.overflow
    const prevHtml = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen('')
        setReserveOpen(false)
        setPick(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevBody
      document.documentElement.style.overflow = prevHtml
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, reserveOpen, pick, done])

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
    return has(`${i.name} ${i.description} ${i.tags.join(' ')}`)
  })
  const shownDeals = deals.filter(
    (d) => (cat === 'All' || cat === 'Deals & Packages') && !dietFilter && has(`${d.name} ${d.description}`)
  )

  const menuCategoriesInView =
    cat === 'All'
      ? CATS.filter((c) => c !== 'All' && c !== 'Deals & Packages' && shown.some((i) => i.category === c))
      : [cat].filter((c) => c !== 'Deals & Packages' && shown.length > 0)

  const count = cart.reduce((s, l) => s + l.qty, 0)
  const total = cart.reduce((s, l) => s + l.price * l.qty, 0)
  const grandTotal = total + tip
  const saved = cart.reduce((s, l) => s + (l.was - l.price) * l.qty, 0)

  const add = (l: Pick, n = 1) =>
    setCart((c) => {
      const key = l.id + '|' + l.notes
      const f = c.find((x) => x.key === key)
      return f ? c.map((x) => (x === f ? { ...x, qty: x.qty + n } : x)) : [...c, { ...l, key, qty: n }]
    })
  const step = (k: string, d: number) =>
    setCart((c) => c.map((l) => (l.key === k ? { ...l, qty: l.qty + d } : l)).filter((l) => l.qty > 0))

  const showWaiterToast = (message: string, isError = false) => {
    if (waiterToastTimer.current) clearTimeout(waiterToastTimer.current)
    setWaiterToast(message)
    setWaiterErrorToast(isError)
    waiterToastTimer.current = setTimeout(() => setWaiterToast(''), 3600)
  }

  const triggerWaiterCall = async () => {
    const currentState = waiterStateRef.current
    if (currentState === 'sending') return
    if (currentState === 'sent') {
      showWaiterToast('A waiter is on the way')
      return
    }
    if (currentState !== 'armed') {
      hapticArm()
      changeWaiterState('armed')
      setWaiterToast('')
      setWaiterErrorToast(false)
      if (waiterArmTimer.current) clearTimeout(waiterArmTimer.current)
      waiterArmTimer.current = setTimeout(() => {
        if (waiterStateRef.current === 'armed') changeWaiterState('idle')
      }, 5000)
      return
    }

    if (waiterArmTimer.current) clearTimeout(waiterArmTimer.current)
    changeWaiterState('sending')
    try {
      await sendWaiterCall(areaLabel, table, 'Assistance requested')
      hapticDoubleConfirm()
      changeWaiterState('sent')
      showWaiterToast('Waiter notified')
      if (waiterCooldownTimer.current) clearTimeout(waiterCooldownTimer.current)
      waiterCooldownTimer.current = setTimeout(() => {
        if (waiterStateRef.current === 'sent') changeWaiterState('idle')
      }, 60_000)
    } catch (e) {
      changeWaiterState('error')
      showWaiterToast(e instanceof Error ? e.message : 'Could not reach staff. Please try again.', true)
      if (waiterArmTimer.current) clearTimeout(waiterArmTimer.current)
      waiterArmTimer.current = setTimeout(() => {
        if (waiterStateRef.current === 'error') changeWaiterState('idle')
      }, 3600)
    }
  }

  useEffect(() => {
    if (waiterArmTimer.current) clearTimeout(waiterArmTimer.current)
    if (waiterStateRef.current === 'armed') changeWaiterState('idle')
  }, [open, reserveOpen, pick])

  useEffect(() => {
    if (waiterState !== 'armed') return
    const onOutsidePress = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Element && target.closest('[data-waiter-control]')) return
      if (waiterArmTimer.current) clearTimeout(waiterArmTimer.current)
      changeWaiterState('idle')
    }
    document.addEventListener('pointerdown', onOutsidePress, true)
    return () => document.removeEventListener('pointerdown', onOutsidePress, true)
  }, [waiterState])

  useEffect(() => () => {
    if (waiterArmTimer.current) clearTimeout(waiterArmTimer.current)
    if (waiterCooldownTimer.current) clearTimeout(waiterCooldownTimer.current)
    if (waiterToastTimer.current) clearTimeout(waiterToastTimer.current)
  }, [])

  const handleOrderAgain = () => {
    if (!lastOrder || !lastOrder.items.length) return
    const added: string[] = []
    const skipped: string[] = []
    for (const prev of lastOrder.items) {
      const matchMenu = menu.find((i) => (prev.id && i.id === prev.id) || i.name === prev.name)
      const matchDeal = deals.find((d) => (prev.id && d.id === prev.id) || d.name === prev.name)
      if (matchMenu) {
        if (matchMenu.available === false) {
          skipped.push(prev.name)
          continue
        }
        const cleanedNotes = (prev.notes || '')
          .split('•')
          .map((x) => x.trim())
          .filter((x) => x && !/^For:/i.test(x) && !/^Waiter:/i.test(x))
          .join(' • ')
        add(
          {
            id: matchMenu.id,
            name: matchMenu.name,
            price: matchMenu.price,
            was: matchMenu.price,
            notes: cleanedNotes,
          },
          Math.max(1, prev.qty || 1)
        )
        added.push(`${prev.qty}x ${matchMenu.name}`)
      } else if (matchDeal) {
        add(
          {
            id: matchDeal.id,
            name: matchDeal.name,
            price: matchDeal.price,
            was: matchDeal.was,
            notes: prev.notes || '',
          },
          Math.max(1, prev.qty || 1)
        )
        added.push(`${prev.qty}x ${matchDeal.name}`)
      } else {
        skipped.push(prev.name)
      }
    }
    if (added.length === 0) {
      setOrderAgainNotice(
        `Items from your last order are currently unavailable: ${skipped.join(', ')}.`
      )
      return
    }
    setOrderAgainNotice(
      skipped.length
        ? `Added to ${areaLabel} | Table ${table}: ${added.join(', ')}. Skipped unavailable: ${skipped.join(', ')}.`
        : `Re-added for ${areaLabel} | Table ${table}: ${added.join(', ')}.`
    )
    setOpen('cart')
  }


  const verifyInlineMember = async () => {
    setMemBusy(true)
    setMemErr('')
    let found: Member | null = null
    let failureMessage = ''
    if (supabase) {
      try {
        const r = await fetch('/api/member/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberNo: memNo.trim(), pin: memPin }),
        })
        const data = (await r.json()) as { member?: Member | null; error?: string }
        found = r.ok ? data.member || null : null
        if (!r.ok) failureMessage = data.error || 'Could not verify this Member Card.'
      } catch {
        failureMessage = 'Network error verifying Member Card. Please try again.'
      }
    } else if (
      memNo.trim() === '1682' &&
      memPin === '1234'
    ) {
      found = { member_no: '1682', name: 'Andrew', card_last4: '4417', phone: null }
    }
    setMemBusy(false)
    if (found) {
      setMember(found)
      setMethod('member')
      try {
        localStorage.setItem('rngc-guest-name', found.name)
        if (found.phone) {
          setMpesaPhone(found.phone)
          localStorage.setItem('rngc-guest-phone', found.phone)
        }
      } catch {}
      setReturningName(found.name)
      setMemNo('')
      setMemName('')
      setMemPin('')
    } else {
      hapticError()
      setMemErr(failureMessage || 'Those details do not match a member. Check your Member No. and 4-digit PIN.')
      setMemShake(false)
      window.requestAnimationFrame(() => setMemShake(true))
      window.setTimeout(() => setMemShake(false), 360)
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
    if (method === 'member') {
      const receiptPhone = normalizeKenyanPhone(member?.phone || mpesaPhone)
      if (receiptPhone) {
        setMpesaPhone(receiptPhone)
      } else if (supabase && member?.member_no !== '1682') {
        setErr('Add a valid Kenyan mobile number for the Member Card receipt.')
        return
      }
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
        paid: !supabase,
        status: supabase ? 'Awaiting Payment' : 'New',
        tip_kes: tip,
        total: grandTotal,
        phone: m === 'member' ? (normalizeKenyanPhone(member?.phone || mpesaPhone) || mpesaPhone) : mpesaPhone,
        waiter_note: waiterNote.trim() || null,
        split_ways: splitWays,
        split_phones: splitWays > 1 ? splitPhones.slice(0, splitWays) : [],
        items: orderItems,
      })
        .then((o) => {
          setDone(o)
          setLastOrder(o)
          setDetailsExpanded(false)
          setCancelErr('')
          setCart([])
          setTip(0)
          setWaiterNote('')
          setSplitWays(1)
          setEditingSplit(false)
          setSplitPhones(['', ''])
          setStkStatus('')
          setOpen('')
        })
        .catch((e) => setErr(e instanceof Error ? e.message : 'Could not send your order. Your payment status has not been confirmed. Please ask a waiter for help.'))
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
            if (refs.length > 0) {
              await finish(`SPLIT-PARTIAL-${refs.join(',')}`)
            }
            setErr(`Share ${i + 1}: ${data.error || 'Could not send M-Pesa prompt.'}`)
            setStkStatus('')
            setBusy(false)
            return
          }
          if (data.reference) refs.push(data.reference)
        }
        setStkStatus(`Payment prompts sent. Waiting for payment confirmation before dispatch.`)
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
    <div className="min-h-[100dvh] bg-[#FAF9F6] pb-[calc(7rem+env(safe-area-inset-bottom))]">

      <TopBar
        area={area}
        setArea={changeArea}
        table={table}
        setTable={setTable}
        member={member}
        guestName={returningName}
        onMember={() => setOpen('member')}
        onGuest={() => {
          void fetch('/api/member/verify', { method: 'DELETE' }).catch(() => {})
          setMember(null)
          setMemNo('')
          setMemName('')
          setMemPin('')
          setMethod('mpesa')
        }}
        onLogout={() => {
          void fetch('/api/member/verify', { method: 'DELETE' }).catch(() => {})
          setMember(null)
          setMemNo('')
          setMemName('')
          setMemPin('')
          setGuestName('')
          setReturningName('')
          setMpesaPhone('')
          setMethod('mpesa')
          try {
            localStorage.removeItem('rngc-guest-name')
            localStorage.removeItem('rngc-guest-phone')
          } catch {}
        }}
        onOpenReserve={() => setReserveOpen(true)}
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
        {(() => {
          const first = (member?.name || returningName || '').trim().split(' ')[0]
          const greet = getClubGreeting(first || undefined)
          return (
            <>
              <div
                aria-hidden="true"
                className={`absolute inset-0 ${
                  greet.isEvening
                    ? 'bg-gradient-to-r from-[#061833]/95 via-navy/85 to-navy/60'
                    : 'bg-gradient-to-r from-navy/95 via-navy/75 to-navy/50'
                }`}
              />
              <div className="relative mx-auto max-w-5xl">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold drop-shadow-sm">
                    {seatLabel}
                  </p>
                  <h2 className="mt-1 font-display text-4xl font-bold drop-shadow-sm sm:text-5xl">
                    {greet.holiday ? '✦ ' : ''}
                    {greet.headline}
                  </h2>
                  <p className="mt-1.5 max-w-md text-xs sm:text-sm text-cream/90 drop-shadow-sm">
                    Order &amp; pay from your {area === 'poolside' ? 'lounger' : 'table'} via M-Pesa or Member Card.
                  </p>
                  <button
                    type="button"
                    onClick={() => setReserveOpen(true)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-gold/60 bg-navy-dark/75 px-3.5 py-1.5 text-xs font-semibold text-gold backdrop-blur-sm transition hover:bg-gold hover:text-navy"
                  >
                    <Calendar size={13} />
                    Reserve Table
                  </button>
                </div>

                {(searchOpen || q.length > 0) && (
                  <div className="relative mt-4 max-w-lg">
                    <Search size={16} className="absolute left-3.5 top-3 text-ink/50" />
                    <input
                      ref={searchRef}
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search dishes, e.g. chicken, tilapia, dawa..."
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
            </>
          )
        })()}
      </section>

      {/* Overhead Category Picture Strip */}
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
                  className={`h-16 w-16 overflow-hidden rounded-full border-2 p-0.5 transition ${
                    active
                      ? 'border-navy bg-gold/20 shadow-md scale-105'
                      : 'border-navy/15 bg-cream group-hover:border-gold'
                  }`}
                >
                  <img
                    src={meta.img}
                    alt={meta.short}
                    className="h-full w-full rounded-full object-cover"
                  />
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

      {/* Understated Dietary Filter Strip */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 pt-4">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink/60">
          Dietary:
        </span>
        {DIETARY_FILTERS.map((df) => {
          const active = dietFilter === df
          return (
            <button
              key={df}
              type="button"
              aria-pressed={active}
              onClick={() => setDietFilter(active ? '' : df)}
              className={`action-chip text-xs ${
                active
                  ? ''
                  : 'hover:border-navy/40'
              }`}
            >
              {df}
            </button>
          )
        })}
        {dietFilter && (
          <button
            type="button"
            onClick={() => setDietFilter('')}
            className="text-xs font-medium text-gold-text underline underline-offset-2"
          >
            Clear
          </button>
        )}
      </div>

      {(lastOrder || orderAgainNotice) && (
        <div className="mx-auto mt-4 max-w-5xl px-4">
          {lastOrder && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/50 bg-ivory px-4 py-2.5 shadow-sm">
              <div className="min-w-0">
                <p className="text-xs font-bold text-navy">
                  Order again for {areaLabel} | Table {table}
                </p>
                <p className="truncate text-[11px] text-ink/70">
                  Last order: {lastOrder.items.map((x) => `${x.qty}x ${x.name}`).join(', ')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOrderAgain}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-navy px-3.5 py-1.5 text-xs font-semibold text-gold hover:brightness-110"
              >
                <RotateCcw size={13} />
                Order Again
              </button>
            </div>
          )}
          {orderAgainNotice && (
            <p className="mt-2 rounded-lg border border-navy/15 bg-gold/15 px-3 py-2 text-xs font-medium text-navy">
              {orderAgainNotice}
            </p>
          )}
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 pt-6">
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
              <div className="grid gap-3 sm:grid-cols-2">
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
                        <p className="mt-1 text-sm text-ink/70">{i.description}</p>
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
        defaultPhone={member?.phone || mpesaPhone}
        memberNo={member?.member_no || null}
      />

      {/* Centered dock: cart action beside a detached two-step waiter bell. */}
      {!open && !reserveOpen && !pick && !done && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4 pb-[env(safe-area-inset-bottom)]">
          <div className="relative flex w-full items-center justify-center gap-2.5">
          {count > 0 && (
            <HapticButton
              onClick={() => {
                if (waiterArmTimer.current) clearTimeout(waiterArmTimer.current)
                if (waiterStateRef.current === 'armed') changeWaiterState('idle')
                setOpen('cart')
              }}
              className="pointer-events-auto inline-flex h-12 min-w-0 max-w-[calc(100vw-6rem)] items-center justify-center gap-2.5 rounded-full border border-gold/50 bg-[#0B2D5B] px-5 text-sm font-semibold tracking-wide text-ivory shadow-2xl transition hover:brightness-110"
            >
              <ShoppingCart size={17} className="text-gold" />
              <span className="truncate">View cart &bull; {count}</span>
            </HapticButton>
          )}

          <div className="pointer-events-auto">
            <WaiterControl state={waiterState} onClick={triggerWaiterCall} />
          </div>
          </div>
        </div>
      )}

      {waiterToast && (
        <div className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+4.25rem)] z-[60] flex justify-center">
          <p
            role={waiterErrorToast ? 'alert' : 'status'}
            aria-live={waiterErrorToast ? 'assertive' : 'polite'}
            className={`max-w-sm rounded-full px-4 py-2 text-center text-xs font-semibold shadow-xl ${
              waiterErrorToast ? 'bg-red-50 text-red-800' : 'bg-[#0B2D5B] text-ivory'
            }`}
          >
            {waiterToast}
          </p>
        </div>
      )}

      {pick && (
        <Custom
          thing={pick}
          onClose={() => setPick(null)}
          waiterState={waiterState}
          onCallWaiter={triggerWaiterCall}
          onAdd={(l, n) => {
            add(l, n)
            setPick(null)
          }}
        />
      )}
      {open === 'member' && (
        <MemberModal
          onClose={() => setOpen('')}
          onCallWaiter={triggerWaiterCall}
          waiterState={waiterState}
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
          <div className="rngc-rating-no-print">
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
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={printRngcBill}
                  className="inline-flex items-center gap-1.5 rounded-md border border-navy/25 bg-ivory px-4 py-2.5 text-sm font-semibold text-navy hover:border-gold"
                >
                  <Download size={15} />
                  Download Bill
                </button>
                <button type="button" onClick={() => setOpen('')} className={btn}>
                  Back to menu
                </button>
              </div>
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
              <div className="mb-2 flex gap-2">
                <button
                  type="button"
                  onClick={printRngcBill}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-navy/25 bg-ivory py-2.5 text-xs font-semibold text-navy hover:border-gold"
                >
                  <Download size={14} />
                  Download Bill
                </button>
                <button
                  type="button"
                  onClick={() => setOpen('')}
                  className="flex-1 rounded-md border border-navy/25 bg-ivory py-2.5 text-xs font-semibold text-navy hover:border-gold"
                >
                  Back to menu
                </button>
              </div>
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
          </div>
          <div className="rngc-rating-print rngc-rating-print-only" aria-hidden="true">
            <header className="rngc-bill-header">
              <p className="rngc-bill-brand">RNGC</p>
              <p>Royal Nairobi Golf Club</p>
              <h1>Order Receipt</h1>
            </header>
            <section className="rngc-bill-summary">
              <p><strong>Table:</strong> {rateOrder.seating_area || 'Clubhouse'} #{rateOrder.table_no}</p>
              <p><strong>Order:</strong> {rateOrder.reference || rateOrder.id}</p>
              <p><strong>Date:</strong> {new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(rateOrder.created_at))} EAT</p>
              <p><strong>Payment:</strong> {rateOrder.method === 'member_account' ? 'Membership Card' : 'M-Pesa'} — {rateOrder.paid ? 'Paid' : 'Pending'}</p>
            </section>
            <h2>Order items</h2>
            <ul className="rngc-bill-items">
              {rateOrder.items.map((item, index) => (
                <li key={`${item.id || item.name}-${index}`}>
                  <span>{item.qty} × {item.name}{item.notes ? ` (${item.notes})` : ''}</span>
                </li>
              ))}
            </ul>
            <footer className="rngc-bill-total">
              <span>Total amount</span>
              <strong>{kes(rateOrder.total || 0)}</strong>
            </footer>
          </div>
        </Sheet>
      )}
      {open === 'cart' && (
        <div className="fixed inset-0 z-50 flex overscroll-contain bg-[#071F40]/55 backdrop-blur-sm" onClick={() => setOpen('')}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="ml-auto flex h-full w-full max-w-md flex-col overflow-hidden bg-[#FAF9F6] text-ink shadow-2xl"
          >
            {/* Checkout Header (<-  Checkout) */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-navy/10 bg-[#FAF9F6] px-4 pb-3 pt-[calc(0.875rem+env(safe-area-inset-top))]">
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

            <div className="flex-1 overflow-y-auto overscroll-contain bg-[#FAF9F6] p-5">
              {!cart.length ? (
                <p className="py-10 text-center text-sm text-ink/70">
                  Your basket is empty. Add a dish or drink from the menu.
                </p>
              ) : (
                <>
                  {/* Pay with Accordion Dropdowns (open only when selected) */}
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-navy/75">
                    Pay with
                  </p>
                  <div className="space-y-2.5">
                    {/* M-Pesa Accordion */}
                    <div
                      className={`overflow-hidden rounded-xl border transition ${
                        method === 'mpesa' ? 'border-navy bg-ivory shadow-sm' : 'border-navy/15 bg-ivory'
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={method === 'mpesa'}
                        onClick={() => {
                          setMethod('mpesa')
                          setErr('')
                        }}
                        className="flex w-full items-center justify-between px-4 py-3 text-left"
                      >
                        <span className="flex items-center gap-2.5 text-sm font-semibold text-navy">
                          <Smartphone size={16} className="text-navy" />
                          M-Pesa (Mobile Money)
                        </span>
                        <ChevronRight
                          size={16}
                          className={`text-navy/60 transition ${method === 'mpesa' ? 'rotate-90' : ''}`}
                        />
                      </button>
                      {method === 'mpesa' && (
                        <div className="space-y-2.5 border-t border-navy/10 px-4 pb-4 pt-3">
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-navy">
                              Waiter Name / Your Name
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
                              placeholder="e.g. James (for the waiter)"
                              className={inp}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-navy">
                              M-Pesa Phone Number (KE)
                            </label>
                            <div className="flex overflow-hidden rounded-md border border-navy/25 bg-ivory">
                              <span className="flex items-center border-r border-navy/15 bg-[#F3EFE6] px-2.5 text-xs font-bold text-navy">
                                KE +254
                              </span>
                              <input
                                type="tel"
                                inputMode="numeric"
                                value={mpesaPhone}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setMpesaPhone(val)
                                  try {
                                    if (val.trim()) localStorage.setItem('rngc-guest-phone', val.trim())
                                  } catch {}
                                }}
                                placeholder="712 345 678"
                                className="min-w-0 flex-1 bg-ivory px-3 py-2 text-sm outline-none"
                              />
                            </div>
                          </div>
                          <p className="text-[11px] text-ink/65">
                            We&apos;ll send an M-Pesa PIN prompt directly to your phone.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Membership Card Accordion */}
                    <div
                      className={`overflow-hidden rounded-xl border transition ${
                        method === 'member' ? 'border-navy bg-ivory shadow-sm' : 'border-navy/15 bg-ivory'
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={method === 'member'}
                        onClick={() => {
                          setMethod('member')
                          setErr('')
                        }}
                        className="flex w-full items-center justify-between px-4 py-3 text-left"
                      >
                        <span className="flex items-center gap-2.5 text-sm font-semibold text-navy">
                          <CreditCard size={16} className="text-navy" />
                          Membership Card
                        </span>
                        <ChevronRight
                          size={16}
                          className={`text-navy/60 transition ${method === 'member' ? 'rotate-90' : ''}`}
                        />
                      </button>
                      {method === 'member' && (
                        <div className="space-y-2.5 border-t border-navy/10 px-4 pb-4 pt-3">
                          {member ? (
                            <div className="space-y-3 rounded-lg border border-gold/60 bg-gold/10 p-3">
                              <div className="flex items-center justify-between">
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-navy">
                                    Member Card Linked
                                  </p>
                                  <p className="text-sm font-semibold text-navy">
                                    #{member.member_no} ({member.name}) •••• {member.card_last4}
                                  </p>
                                </div>
                                <Check size={18} className="text-navy" />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-semibold text-navy">
                                  Receipt phone (KE +254)
                                </label>
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  value={mpesaPhone}
                                  onChange={(e) => setMpesaPhone(e.target.value)}
                                  placeholder="0712 345 678"
                                  className={inp}
                                />
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center justify-between">
                                <p className="text-xs font-semibold text-navy">
                                  Member No. &amp; PIN
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMemNo('1682')
                                    setMemPin('1234')
                                  }}
                                  className="text-[11px] font-semibold text-gold-text underline"
                                >
                                  Use Demo (#1682)
                                </button>
                              </div>
                              <div className={`grid grid-cols-2 gap-2 ${memShake ? 'rngc-auth-shake' : ''}`}>
                                <input
                                  value={memNo}
                                  onChange={(e) => setMemNo(e.target.value)}
                                  placeholder="Member No."
                                  inputMode="numeric"
                                  className={inp}
                                />
                                <input
                                  value={memPin}
                                  onChange={(e) => setMemPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                  placeholder="4-digit PIN"
                                  inputMode="numeric"
                                  type="password"
                                  className={inp}
                                />
                              </div>
                              {memErr && (
                                <p role="alert" className="text-xs font-semibold text-red-700">
                                  {memErr}
                                </p>
                              )}
                              <button
                                type="button"
                                disabled={memBusy || memPin.length < 4 || !memNo}
                                onClick={verifyInlineMember}
                                className="w-full rounded-md bg-navy py-2 text-xs font-semibold text-gold disabled:opacity-50"
                              >
                                {memBusy ? 'Verifying...' : 'Link Member Card'}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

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
                          <span className="w-4 text-center font-semibold">{l.qty}</span>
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

                  {/* Tip Selector: minimalist hairline segmented track */}
                  <div className="my-4">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-navy/75">
                      <span>Tip the servers</span>
                      <span className="font-mono tabular-nums text-gold-text">
                        {tip > 0 ? kes(tip) : 'Optional'}
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label="Choose a tip"
                      className="no-scrollbar flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-full border border-navy/15 bg-ivory p-0.5 pr-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          vibrateTap(10)
                          setTip(0)
                          setEditingTip(false)
                        }}
                        className={`min-w-14 shrink-0 whitespace-nowrap rounded-full px-2 py-2 text-center text-[11px] transition ${
                          tip === 0 && !editingTip
                            ? 'bg-[#0B2D5B] font-semibold text-gold'
                            : 'font-medium text-ink/70 hover:text-navy'
                        }`}
                      >
                        Off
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
                            className={`flex min-w-14 shrink-0 flex-col items-center justify-center whitespace-nowrap rounded-full px-2 py-1.5 text-center transition ${
                              active
                                ? 'bg-[#0B2D5B] text-gold'
                                : 'text-navy hover:bg-navy/5'
                            }`}
                          >
                            <span className="text-[11px] font-bold leading-none">{pct}%</span>
                            <span
                              className={`mt-0.5 font-mono text-[9px] tabular-nums leading-none ${
                                active ? 'text-ivory/85' : 'text-ink/55'
                              }`}
                            >
                              {amt.toLocaleString('en-KE')}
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
                        className={`min-w-12 shrink-0 whitespace-nowrap rounded-full px-2 py-2 text-center text-[11px] transition ${
                          editingTip
                            ? 'bg-[#0B2D5B] font-semibold text-gold'
                            : 'font-medium text-ink/70 hover:text-navy'
                        }`}
                      >
                        Edit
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
                          className={inp + ' font-mono tabular-nums'}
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
                  {err && (
                    <p role="alert" className="mb-3 text-sm text-red-700">
                      {err}
                    </p>
                  )}
                </>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-navy/10 bg-[#FAF9F6] px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
                <div className="flex items-center gap-2.5">
                  <HapticButton
                    disabled={busy}
                    onClick={pay}
                    className="flex h-12 flex-1 items-center justify-center rounded-full bg-[#0B2D5B] px-4 text-sm font-semibold text-gold shadow-md transition hover:brightness-110 disabled:opacity-50"
                  >
                    {busy
                      ? 'Processing...'
                      : splitWays > 1
                      ? `Pay Now · ${kes(grandTotal)} (${splitWays}x)`
                      : `Pay Now · ${kes(grandTotal)}`}
                  </HapticButton>
                  <WaiterControl state={waiterState} onClick={triggerWaiterCall} />
                </div>
              </div>
            )}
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
        const seatText = `${done.seating_area || 'Clubhouse'} | Table ${done.table_no}`
        const stepIdx = ['New', 'Preparing', 'Out for Delivery', 'Served'].indexOf(done.status)
        const handleCancelRequest = async () => {
          setCancelBusy(true)
          setCancelErr('')
          try {
            await cancelOrder(done.id, 'Cancelled by diner')
            setDone((cur) => (cur ? { ...cur, status: 'Cancelled', cancel_reason: 'Cancelled by diner' } : cur))
          } catch (e) {
            setCancelErr(e instanceof Error ? e.message : 'Could not cancel this order.')
          } finally {
            setCancelBusy(false)
          }
        }
        const confirmTableMove = async (nextArea: AreaId, nextNum: number) => {
          const newLabel = SEATING_AREAS[nextArea].label
          const newSeatText = `${newLabel} #${nextNum}`
          let alerted = true
          try {
            const moveResult = await moveOrderTable(done.id, newLabel, nextNum)
            alerted = moveResult.alerted
            if (!supabase) await sendWaiterCall(newLabel, nextNum, `Moved table: ${seatText} → ${newSeatText} (Ref ${done.reference})`)
            setArea(nextArea)
            setTable(nextNum)
            setDone((cur) => (cur ? { ...cur, seating_area: newLabel, table_no: nextNum } : cur))
          } catch {
            setMoveNotice('Could not update your table. Please ask a waiter for help.')
            return
          }
          setMovingTable(false)
          setMoveNotice(alerted ? `Staff notified: moved to ${newSeatText}` : `Table updated to ${newSeatText}; please tell a waiter that the alert did not send.`)
          setTimeout(() => setMoveNotice(''), 6000)
        }

        if (done.status === 'Cancelled') {
          return (
            <div className="fixed inset-0 z-50 flex flex-col overscroll-contain bg-[#FAF9F6] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-ink">
              <div className="mx-auto flex w-full max-w-md flex-1 flex-col p-6">
                <h2 className="font-display text-3xl font-bold text-navy">Order cancelled</h2>
                <p className="mt-3 text-sm text-ink/80">
                  Your order for <strong>{seatText}</strong> was cancelled before kitchen prep began.
                </p>
                <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
                  Reference {done.reference || done.id}
                </p>
                <button
                  type="button"
                  onClick={() => setDone(null)}
                  className="mt-auto w-full rounded-full bg-navy py-3 text-sm font-semibold text-gold"
                >
                  Back to menu
                </button>
              </div>
            </div>
          )
        }

        if (done.status === 'Awaiting Payment') {
          return (
            <div className="fixed inset-0 z-50 flex flex-col overscroll-contain bg-[#FAF9F6] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-ink">
              <div className="mx-auto flex w-full max-w-md flex-1 flex-col p-6">
                <h2 className="font-display text-3xl font-bold text-navy">Payment pending</h2>
                <p className="mt-3 text-sm text-ink/80">
                  Your order is saved, but the kitchen will receive it after payment is confirmed.
                </p>
                <p className="mt-4 rounded-xl border border-gold/40 bg-gold/15 p-4 text-sm font-semibold text-navy">
                  {seatText} • Reference {done.reference || done.id}
                </p>
                {cancelErr && (
                  <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {cancelErr}
                  </p>
                )}
                <div className="mt-auto space-y-2.5">
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={handleCancelRequest}
                    className="w-full rounded-full border border-red-300 bg-red-50 py-3 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    {cancelBusy ? 'Cancelling...' : 'Cancel Order'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDone(null)}
                    className="w-full rounded-full bg-navy py-3 text-sm font-semibold text-gold"
                  >
                    Back to menu
                  </button>
                </div>
              </div>
            </div>
          )
        }

        if (done.status === 'New') {
          return (
            <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-[#FAF9F6] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-ink">
              <div className="h-1.5 w-full bg-[#0B2D5B]" />
              <div className="mx-auto flex w-full max-w-md flex-1 flex-col p-6">
                <div className="flex items-center justify-between gap-3 pt-2">
                  <h2 className="font-display text-2xl font-bold leading-tight text-navy">
                    Placing your order with the kitchen...
                  </h2>
                  <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-gold/30 border-t-navy" />
                </div>

                {done.method === 'member_account' && (done.smsSent || done.smsPreview || done.smsError) && (
                  <div role="status" className="mt-4 rounded-2xl border border-gold/50 bg-gold/15 p-4 text-sm text-navy">
                    <p className="font-bold">{done.smsSent ? 'SMS Sent to Member Phone' : done.smsPreview ? 'Demo Member Card Receipt' : 'Member Card Receipt SMS'}</p>
                    {done.smsSent && <p className="mt-1 text-xs">Sent to {done.smsPhone || 'the member phone'}.</p>}
                    {done.smsPreview && <><p className="mt-1 text-xs">Demo SMS preview for {done.smsPreview.phone}</p><p className="mt-2 rounded-lg bg-cream/80 p-2 text-xs">{done.smsPreview.message}</p></>}
                    {done.smsError && <p className="mt-1 text-xs text-red-800">{done.smsError}</p>}
                  </div>
                )}

                <div className="mt-6 divide-y divide-navy/10 border-t border-navy/10">
                  <div className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3.5">
                        <Check size={18} className="mt-0.5 shrink-0 text-navy" />
                        <div>
                          <p className="text-sm font-semibold text-navy">{seatText}</p>
                          <p className="text-xs text-ink/70">Deliver directly to your table</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMoveArea(area)
                          setMoveTableNum(table)
                          setMovingTable((v) => !v)
                        }}
                        className="text-xs font-semibold text-gold-text underline underline-offset-2"
                      >
                        {movingTable ? 'Close' : 'Change location'}
                      </button>
                    </div>
                    {moveNotice && (
                      <p className="mt-2 rounded-md bg-gold/20 px-2.5 py-1 text-xs font-semibold text-navy">
                        {moveNotice}
                      </p>
                    )}
                    {movingTable && (
                      <div className="mt-3 space-y-2 rounded-xl border border-navy/15 bg-ivory p-3">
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
                                  : 'bg-cream text-navy hover:bg-gold/25'
                              }`}
                            >
                              #{n}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-start gap-3.5 py-4">
                    <Check size={18} className="mt-0.5 shrink-0 text-navy" />
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-navy">
                        Your order{done.member_no ? `, Member #${done.member_no}` : ''}
                      </p>
                      <div className="mt-2.5 space-y-2">
                        {done.items.map((item, idx) => (
                          <div key={idx} className="flex items-center gap-2.5 text-sm">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-navy/20 bg-ivory text-xs font-bold text-navy">
                              {item.qty}
                            </span>
                            <span className="text-ink">{item.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3.5 py-4">
                    <Check size={18} className="mt-0.5 shrink-0 text-navy" />
                    <div>
                      <p className="text-sm font-semibold text-navy">
                        Table Service &bull; {done.paid ? 'Paid' : 'Payment pending'} ({kes(done.total)})
                      </p>
                      <p className="text-xs text-ink/70">
                        Ref {done.reference}
                        {done.tip_kes ? ` • Includes ${kes(done.tip_kes)} server tip` : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-auto space-y-2.5 pb-4 text-center">
                  <p className="rounded-full border border-gold/50 bg-gold/15 px-4 py-2 text-xs font-semibold text-navy">
                    Waiting for kitchen &amp; bar staff to confirm...
                  </p>
                  {cancelErr && (
                    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      {cancelErr}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={handleCancelRequest}
                    className="w-full rounded-full border border-red-300 bg-red-50 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    {cancelBusy ? 'Cancelling...' : 'Cancel Order'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDone(null)}
                    className="w-full rounded-full border border-navy/20 bg-ivory py-3 text-sm font-semibold text-navy"
                  >
                    Back to menu
                  </button>
                </div>
              </div>
            </div>
          )
        }

        if (done.status === 'Preparing' || done.status === 'Out for Delivery') {
          return (
            <div className="fixed inset-0 z-50 flex flex-col overflow-hidden overscroll-contain bg-[#FAF9F6] pt-[env(safe-area-inset-top)] text-ink">
              <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
                {/* Top bar: X & Call Waiter */}
                <div className="flex items-center justify-between px-5 pt-5">
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setDone(null)}
                    className="rounded-full p-2 text-navy hover:bg-navy/10"
                  >
                    <X size={20} />
                  </button>

                </div>

                {/* ETA & Segmented Progress Bar */}
                <div className="px-5 pt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="font-display text-4xl font-bold text-navy">
                      {estArrival}
                    </span>
                    <span className="text-xs font-medium text-ink/70">Estimated arrival</span>
                  </div>

                  <div className="mt-3 grid grid-cols-4 gap-1.5">
                    {['Received', 'Preparing', 'On the way', 'Served'].map((label, idx) => (
                      <div key={label} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full transition-all ${
                            idx < stepIdx
                              ? 'bg-navy'
                              : idx === stepIdx
                              ? 'bg-gold animate-pulse'
                              : 'bg-navy/15'
                          }`}
                        />
                        <p
                          className={`text-center text-[10px] font-semibold ${
                            idx <= stepIdx ? 'text-navy' : 'text-ink/45'
                          }`}
                        >
                          {label}
                        </p>
                      </div>
                    ))}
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

                {/* Pull-up Order & Delivery Details Drawer */}
                <div className="max-h-[55dvh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-gold/40 bg-ivory px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 shadow-lg">
                  <button
                    type="button"
                    onClick={() => setDetailsExpanded((v) => !v)}
                    aria-expanded={detailsExpanded}
                    className="mx-auto mb-2 flex w-full flex-col items-center py-1"
                  >
                    <span className="h-1 w-10 rounded-full bg-navy/25" />
                    <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-ink/55">
                      {detailsExpanded ? 'Hide details' : 'Pull up order & delivery details'}
                    </span>
                  </button>
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl font-bold text-navy">Order &amp; Delivery Details</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setMoveArea(area)
                        setMoveTableNum(table)
                        setMovingTable((v) => !v)
                      }}
                      className="text-xs font-semibold text-gold-text underline underline-offset-2"
                    >
                      {movingTable ? 'Close' : 'Change location'}
                    </button>
                  </div>
                  <p className="mt-1 text-sm font-medium text-navy">
                    {seatText} &bull; Ref {done.reference || done.id}
                  </p>
                  {detailsExpanded && (
                    <div className="mt-3 space-y-2 border-t border-navy/10 pt-3 text-xs">
                      {done.items.map((item, idx) => (
                        <div key={idx} className="flex justify-between gap-2 text-navy">
                          <span className="font-semibold">
                            {item.qty}x {item.name}
                          </span>
                          {item.notes && <span className="truncate text-ink/60">{item.notes}</span>}
                        </div>
                      ))}
                      {done.waiter_note && (
                        <p className="rounded bg-amber-50 px-2.5 py-1.5 font-medium text-amber-900">
                          Waiter note: {done.waiter_note}
                        </p>
                      )}
                      {done.split_ways && done.split_ways > 1 && (
                        <p className="text-ink/75">Split bill: {done.split_ways} ways</p>
                      )}
                      <div className="flex justify-between border-t border-navy/10 pt-2 font-bold text-navy">
                        <span>Total{done.tip_kes ? ` (incl. ${kes(done.tip_kes)} tip)` : ''}</span>
                        <span>{kes(Number(done.total || 0))}</span>
                      </div>
                    </div>
                  )}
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

        // Stage 3: Served -> "Enjoy your order!" (matches image_545206.png)
        return (
          <div className="fixed inset-0 z-50 flex flex-col overscroll-contain bg-[#FAF9F6] pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-ink">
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
  onClose,
  children,
  side,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  side?: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 flex overscroll-contain bg-[#071F40]/55 backdrop-blur-sm" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col overflow-y-auto overscroll-contain bg-[#FAF9F6] pb-[env(safe-area-inset-bottom)] ${
          side
            ? 'ml-auto h-full max-h-full max-w-md'
            : 'm-auto max-w-lg self-end rounded-t-xl sm:self-center sm:rounded-xl'
        }`}
      >
        <div className="flex items-center justify-between border-b border-gold/40 px-5 py-4">
          <h3 className="font-display text-2xl font-bold text-navy">{title}</h3>
          <button aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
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
  onCallWaiter,
  waiterState,
}: {
  thing: Item | Deal
  onClose: () => void
  onAdd: (l: Pick, n: number) => void
  onCallWaiter: () => void
  waiterState: WaiterState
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
    <Sheet title={thing.name} onClose={onClose}>
      <p className="mb-4 text-sm text-ink/70">{thing.description}</p>
      {fields.map((f) => (
        <div key={f.key} className="mb-4">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-navy">
            {f.key}
          </p>
          {f.choices ? (
            <div className="flex flex-wrap gap-2">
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
                    onClick={() => setV({ ...v, [f.key]: c })}
                    className={`rounded-full border px-3.5 py-1.5 text-xs sm:text-sm transition ${
                      active
                        ? 'border-navy bg-navy font-semibold text-gold shadow-sm'
                        : 'border-navy/25 bg-ivory text-navy hover:border-gold'
                    }`}
                  >
                    {c}
                    {priceHint}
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
        </div>
      ))}
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Special instructions (optional)"
        className={inp + ' mb-4'}
        rows={2}
      />
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-3 rounded-md border border-navy/20 bg-ivory px-3 py-1.5">
          <button aria-label="Fewer" onClick={() => setN(Math.max(1, n - 1))}>
            <Minus size={16} />
          </button>
          <span className="font-semibold">{n}</span>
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
      <div className="mt-3 flex justify-end pb-safe">
        <WaiterControl state={waiterState} onClick={onCallWaiter} full />
      </div>
    </Sheet>
  )
}

function MemberModal({
  onClose,
  onDone,
  onCallWaiter,
  waiterState,
}: {
  onClose: () => void
  onDone: (m: Member) => void
  onCallWaiter: () => void
  waiterState: WaiterState
}) {
  const [no, setNo] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [shake, setShake] = useState(false)

  const fail = (message: string) => {
    hapticError()
    setErr(message)
    setShake(false)
    window.requestAnimationFrame(() => setShake(true))
    window.setTimeout(() => setShake(false), 360)
  }

  const go = async () => {
    setBusy(true)
    setErr('')
    let m: Member | null = null
    if (supabase) {
      try {
        const res = await fetch('/api/member/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberNo: no.trim(), pin }),
        })
        const data = (await res.json()) as { member?: Member | null; error?: string }
        if (res.ok && data.member) {
          m = data.member
        } else {
          fail(data.error || 'Member number or PIN did not match.')
        }
      } catch {
        fail('Network error verifying member card. Please try again.')
      }
    } else if (no.trim() === '1682' && pin === '1234') {
      m = { member_no: '1682', name: 'Andrew', card_last4: '4417' }
    } else {
      fail('Member number or PIN did not match.')
    }
    setBusy(false)
    if (m) onDone(m)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-[#071F40]/55 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm rounded-t-2xl border border-gold/40 bg-[#FAF9F6] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1 text-navy/70 hover:bg-navy/10"
        >
          <X size={20} />
        </button>

        <div className="mb-5 text-center">
          <img
            src="/rngc-logo.svg"
            alt="Royal Nairobi Golf Club Crest"
            className="mx-auto h-16 w-16"
          />
          <h3 className="mt-2 font-display text-2xl font-bold text-navy">
            Member Card Login
          </h3>
          <p className="mt-0.5 text-xs text-ink/70">
            Enter your Member No. and 4-digit PIN
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setNo('1682')
            setPin('1234')
          }}
          className="mb-4 w-full rounded-md border border-dashed border-gold-text bg-ivory p-2 text-xs font-semibold text-gold-text hover:bg-gold/10"
        >
          Use Demo Member: #1682
        </button>

        <div className={`space-y-3 ${shake ? 'rngc-auth-shake' : ''}`}>
          <div>
            <label className="mb-1 block text-xs font-semibold text-navy">Member No.</label>
            <input
              value={no}
              onChange={(e) => setNo(e.target.value)}
              placeholder="e.g. 1682"
              inputMode="numeric"
              className={inp}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-navy">4-digit PIN</label>
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              inputMode="numeric"
              type="password"
              className={inp}
            />
          </div>
        </div>

        {err && (
          <p role="alert" className="mt-3 text-xs font-semibold text-red-700">
            {err}
          </p>
        )}

        <button
          type="button"
          disabled={busy || pin.length < 4 || !no.trim()}
          onClick={go}
          className={btn + ' mt-4 w-full'}
        >
          {busy ? 'Checking...' : 'Verify and sign in'}
        </button>

        {/* Bottom-right Call Waiter bell (no speech bubble) */}
        <div className="mt-4 flex justify-end">
          <WaiterControl state={waiterState} onClick={onCallWaiter} full />
        </div>
      </div>
    </div>
  )
}
