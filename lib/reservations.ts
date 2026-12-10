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
    try {
      const { data, error } = await supabase
        .from('reservations')
        .insert(payload)
        .select()
        .single()
      if (!error && data) return data as Reservation
    } catch {}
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
    try {
      const { data, error } = await supabase
        .from('reservations')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50)
      if (!error && data) return data as Reservation[]
    } catch {}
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
    const ch = supabase
      .channel('reservations-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, () => cb())
      .subscribe()
    return () => {
      supabase!.removeChannel(ch)
    }
  }
  const h = (e: StorageEvent) => {
    if (e.key === KEY) cb()
  }
  window.addEventListener('storage', h)
  return () => window.removeEventListener('storage', h)
}
