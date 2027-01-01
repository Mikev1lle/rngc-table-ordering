import { supabase } from './supabase'

export type MealPeriod = 'Breakfast' | 'Lunch' | 'Dinner'
export type ReservationStatus = 'Pending' | 'Confirmed' | 'Seated' | 'Cancelled'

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
): Promise<Reservation> {
  const reference = `RES-${Math.floor(1000 + Math.random() * 9000)}`
  const payload = {
    ...input,
    reference,
    status: 'Pending' as ReservationStatus,
  }

  if (supabase) {
    const response = await fetch('/api/reservations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const result = await response.json().catch(() => ({})) as { reservation?: Reservation; error?: string }
    if (!response.ok || !result.reservation) throw new Error(result.error || 'Could not save your reservation.')
    return result.reservation
  }

  const localItem: Reservation = {
    ...payload,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  }
  writeLocal([localItem, ...readLocal()])
  return localItem
}

export async function listReservations(): Promise<Reservation[]> {
  if (supabase) {
    const response = await fetch('/api/staff/reservations', { cache: 'no-store' })
    const result = await response.json().catch(() => ({})) as { reservations?: Reservation[]; error?: string }
    if (!response.ok || !result.reservations) throw new Error(result.error || 'Could not load reservations.')
    return result.reservations
  }
  return readLocal()
}

export async function updateReservationStatus(
  id: string,
  status: ReservationStatus
): Promise<void> {
  if (supabase) {
    const res = await fetch('/api/staff/reservations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    })
    if (!res.ok) {
      const result = await res.json().catch(() => ({})) as { error?: string }
      throw new Error(result.error || `Could not update reservation (${res.status})`)
    }
    return
  }
  writeLocal(readLocal().map((r) => (r.id === id ? { ...r, status } : r)))
}

export function subscribeReservations(cb: () => void): () => void {
  if (supabase) {
    const timer = window.setInterval(cb, 5000)
    return () => window.clearInterval(timer)
  }
  const h = (e: StorageEvent) => {
    if (e.key === KEY) cb()
  }
  window.addEventListener('storage', h)
  return () => window.removeEventListener('storage', h)
}
