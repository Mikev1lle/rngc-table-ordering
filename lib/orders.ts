import { supabase } from './supabase'

export type Order = {
  id: string
  table_no: number
  seating_area?: string
  member_no: string | null
  method: string
  reference: string
  items: { id?: string; name: string; qty: number; notes: string }[]
  tip_kes?: number
  total: number
  paid: boolean
  status: string
  created_at: string
  split_ways?: number
  cancel_reason?: string | null
}

const KEY = 'rngc-orders'
const local = (): Order[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

export const live = !!supabase

export async function saveOrder(o: Omit<Order, 'id' | 'created_at'>, phone = ''): Promise<Order> {
  if (supabase) {
    if (o.items.some((item) => !item.id)) throw new Error('Order item details are incomplete. Refresh the menu and try again.')
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        table_no: o.table_no,
        seating_area: o.seating_area,
        member_no: o.member_no,
        method: o.method,
        reference: o.reference,
        tip_kes: o.tip_kes || 0,
        phone,
        items: o.items.map((item) => ({ id: item.id, qty: item.qty, notes: item.notes || '' })),
      }),
    })
    const result = await response.json().catch(() => ({})) as { order?: Order; mode?: string; error?: string }
    if (!response.ok) throw new Error(result.error || 'Could not submit order.')
    if (result.order) return result.order
    if (result.mode !== 'demo') throw new Error(result.error || 'Could not submit order.')
  }
  const f: Order = {
    ...o,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  }
  localStorage.setItem(KEY, JSON.stringify([f, ...local()]))
  return f
}

export async function listOrders(): Promise<Order[]> {
  if (supabase) {
    const response = await fetch('/api/staff/orders', { cache: 'no-store' })
    const result = await response.json().catch(() => ({})) as { orders?: Order[]; mode?: string; error?: string }
    if (!response.ok) throw new Error(result.error || 'Could not load live orders.')
    if (result.mode === 'demo') return local()
    if (!result.orders) throw new Error(result.error || 'Could not load live orders.')
    return result.orders
  }
  return local()
}

export async function setStatus(id: string, status: string) {
  if (supabase) {
    const res = await fetch('/api/staff/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    })
    const j = (await res.json().catch(() => ({}))) as { mode?: string; error?: string }
    if (!res.ok) throw new Error(j.error || `Status update failed (${res.status})`)
    if (j.mode === 'demo') {
      localStorage.setItem(KEY, JSON.stringify(local().map((o) => (o.id === id ? { ...o, status } : o))))
    }
    return
  }
  localStorage.setItem(
    KEY,
    JSON.stringify(local().map((o) => (o.id === id ? { ...o, status } : o)))
  )
}

export async function moveOrderTable(id: string, seating_area: string, table_no: number) {
  if (supabase) {
    const response = await fetch('/api/orders/move', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, seating_area, table_no }),
    })
    const result = await response.json().catch(() => ({})) as { mode?: string; error?: string }
    if (!response.ok) throw new Error(result.error || 'Could not move the order.')
    if (result.mode === 'demo') {
      localStorage.setItem(KEY, JSON.stringify(local().map((o) => (o.id === id ? { ...o, seating_area, table_no } : o))))
    }
    return
  }
  localStorage.setItem(
    KEY,
    JSON.stringify(local().map((o) => (o.id === id ? { ...o, seating_area, table_no } : o)))
  )
}

export function subscribe(cb: () => void) {
  if (supabase) {
    const timer = window.setInterval(cb, 4000)
    return () => window.clearInterval(timer)
  }
  const h = (e: StorageEvent) => {
    if (e.key === KEY) cb()
  }
  window.addEventListener('storage', h)
  return () => window.removeEventListener('storage', h)
}

export function subscribeOrder(orderId: string, onUpdate: (o: Partial<Order>) => void) {
  if (supabase) {
    let active = true
    const check = async () => {
      try {
        const response = await fetch(`/api/orders/status?id=${encodeURIComponent(orderId)}`, { cache: 'no-store' })
        const result = await response.json() as { order?: Pick<Order, 'id' | 'paid' | 'status' | 'table_no' | 'seating_area'>; mode?: string }
        if (active && response.ok && result.order) onUpdate(result.order)
        else if (active && response.ok && result.mode === 'demo') {
          const found = local().find((order) => order.id === orderId)
          if (found) onUpdate(found)
        }
      } catch {}
    }
    void check()
    const timer = window.setInterval(check, 4000)
    return () => { active = false; window.clearInterval(timer) }
  }
  const h = (e: StorageEvent) => {
    if (e.key !== KEY) return
    const found = local().find((o) => o.id === orderId)
    if (found) onUpdate(found)
  }
  window.addEventListener('storage', h)
  return () => window.removeEventListener('storage', h)
}

export async function clearAllOrders(password: string): Promise<void> {
  const res = await fetch('/api/staff/orders', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  const j = (await res.json()) as { ok?: boolean; error?: string; mode?: string }
  if (!res.ok || !j.ok) throw new Error(j.error || 'Failed to clear orders')
  if (!supabase || j.mode === 'demo') {
    localStorage.setItem(KEY, '[]')
  }
}
