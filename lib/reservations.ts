import { supabase } from './supabase'
import { normalizeKenyanPhone } from './kenyanPhone'

export type MealPeriod = 'Breakfast' | 'Lunch' | 'Dinner'
export type ReservationStatus = 'Pending' | 'Confirmed' | 'Seated' | 'Cancelled'
export type GuestReservation = Pick<Reservation, 'id' | 'reference' | 'meal_period' | 'reserve_date' | 'reserve_time' | 'guests' | 'seating_area' | 'guest_name' | 'notes' | 'status' | 'created_at'>
export type ReservationSmsPreview = { code: string; phone: string }
export type ReservationCreateResult = { reservation: Reservation; smsPreview?: ReservationSmsPreview; smsSent?: boolean }

export type Reservation = {
  id: string
  reference: string
  meal_period: MealPeriod
  reserve_date: string
  reserve_time: string
  guests: number
  seating_area: string
  guest_name: string
  phone: string
  member_no: string | null
  notes: string
  status: ReservationStatus
  created_at: string
  confirmationCode?: string
}

const KEY = 'rngc-reservations'

const readLocal = (): Reservation[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

const writeLocal = (list: Reservation[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {}
}

export async function createReservation(
  input: Omit<Reservation, 'id' | 'reference' | 'status' | 'created_at'>
): Promise<ReservationCreateResult> {
  const canonicalPhone = normalizeKenyanPhone(input.phone)
  if (!canonicalPhone) throw new Error('Enter a valid Kenyan phone number, such as 0712 345 678.')
  const reference = `RES-${Math.floor(1000 + Math.random() * 9000)}`
  const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0')
  const payload = {
    ...input,
    phone: canonicalPhone,
    reference,
    status: 'Pending' as ReservationStatus,
    confirmationCode: code,
  }

  if (supabase) {
    const response = await fetch('/api/reservations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...input, phone: canonicalPhone }),
    })
    const result = await response.json() as { reservation?: Reservation; smsPreview?: ReservationSmsPreview; smsSent?: boolean; error?: string }
    if (!response.ok || !result.reservation) throw new Error(result.error || 'Could not send your reservation to the club.')
    return { reservation: result.reservation, smsPreview: result.smsPreview, smsSent: result.smsSent }
  }

  const localItem: Reservation = {
    ...payload,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  }
  writeLocal([localItem, ...readLocal()])
  return { reservation: localItem, smsPreview: { code, phone: canonicalPhone }, smsSent: false }
}

export async function confirmGuestReservation(id: string, phone: string, code: string): Promise<void> {
  const canonicalPhone = normalizeKenyanPhone(phone)
  if (!canonicalPhone || !/^\d{4}$/.test(code)) throw new Error('Enter a valid phone number and 4-digit code.')
  if (!supabase) {
    const reservations = readLocal()
    const booking = reservations.find((r) => r.id === id && r.phone === canonicalPhone)
    if (!booking || booking.status !== 'Pending') throw new Error('Reservation not found or not awaiting confirmation.')
    if (booking.confirmationCode !== code) throw new Error('That code does not match. Check the SMS and try again.')
    writeLocal(reservations.map((r) => r.id === id ? { ...r, status: 'Confirmed', confirmationCode: undefined } : r))
    return
  }
  const response = await fetch('/api/reservations', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'confirm', id, phone: canonicalPhone, code }) })
  const result = await response.json() as { error?: string }
  if (!response.ok) throw new Error(result.error || 'Could not confirm reservation.')
}

export async function listGuestReservations(phone: string): Promise<GuestReservation[]> {
  const canonicalPhone = normalizeKenyanPhone(phone)
  if (!canonicalPhone) throw new Error('Enter a valid Kenyan phone number.')
  if (!supabase) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    return readLocal().filter((r) => r.phone === canonicalPhone && ['Pending', 'Confirmed'].includes(r.status) && r.reserve_date >= today)
      .map(({ id, reference, meal_period, reserve_date, reserve_time, guests, seating_area, guest_name, notes, status, created_at }) => ({ id, reference, meal_period, reserve_date, reserve_time, guests, seating_area, guest_name, notes, status, created_at }))
  }
  const response = await fetch(`/api/reservations?phone=${encodeURIComponent(canonicalPhone)}`, { cache: 'no-store' })
  const result = await response.json() as { reservations?: GuestReservation[]; error?: string }
  if (!response.ok) throw new Error(result.error || 'Could not look up reservations.')
  return result.reservations || []
}

export async function cancelGuestReservation(id: string, phone: string): Promise<void> {
  const canonicalPhone = normalizeKenyanPhone(phone)
  if (!canonicalPhone) throw new Error('Enter a valid Kenyan phone number.')
  if (!supabase) {
    const reservations = readLocal()
    if (!reservations.some((r) => r.id === id && r.phone === canonicalPhone && ['Pending', 'Confirmed'].includes(r.status))) {
      throw new Error('Reservation not found or no longer cancellable.')
    }
    writeLocal(reservations.map((r) => r.id === id ? { ...r, status: 'Cancelled' } : r))
    return
  }
  const response = await fetch('/api/reservations', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, phone: canonicalPhone }) })
  const result = await response.json() as { error?: string }
  if (!response.ok) throw new Error(result.error || 'Could not cancel reservation.')
}

export async function listReservations(): Promise<Reservation[]> {
  if (supabase) {
    try {
      const res = await fetch('/api/staff/reservations', { cache: 'no-store' })
      if (res.ok) return ((await res.json()) as { reservations: Reservation[] }).reservations
      return []
    } catch { return [] }
  }
  return readLocal()
}

export async function updateReservationStatus(
  id: string,
  status: ReservationStatus
): Promise<void> {
  const local = readLocal()
  const isLocalBooking = local.some((r) => r.id === id)

  // Bookings saved on this device (Demo Mode, or Supabase table not created yet)
  // are updated locally. Everything else goes through the authenticated API.
  if (supabase && !isLocalBooking) {
    const res = await fetch('/api/staff/reservations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    })
    if (res.ok) return
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(
      res.status === 401
        ? 'Session expired. Please log in again.'
        : data.error || 'Could not update the reservation.'
    )
  }
  writeLocal(local.map((r) => (r.id === id ? { ...r, status } : r)))
}

export function subscribeReservations(cb: () => void): () => void {
  if (supabase) {
    const timer = window.setInterval(cb, 8000)
    return () => window.clearInterval(timer)
  }
  const h = (e: StorageEvent) => {
    if (e.key === KEY) cb()
  }
  window.addEventListener('storage', h)
  return () => window.removeEventListener('storage', h)
}
