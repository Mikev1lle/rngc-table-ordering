import { supabase } from './supabase'

export type Order = {
  id: string
  table_no: number
  seating_area?: string
  member_no: string | null
  method: string
  reference: string
  items: { name: string; qty: number; notes: string }[]
  tip_kes?: number
  total: number
  paid: boolean
  status: string
  created_at: string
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

export async function saveOrder(o: Omit<Order, 'id' | 'created_at'>): Promise<Order> {
  if (supabase) {
    const { data, error } = await supabase.from('orders').insert(o).select().single()
    if (error && (error.message?.includes('seating_area') || error.message?.includes('tip_kes'))) {
      const { seating_area: _a, tip_kes: _t, ...legacy } = o
      const retry = await supabase.from('orders').insert(legacy).select().single()
      if (retry.error) throw retry.error
      return retry.data as Order
    }
    if (error) throw error
    return data as Order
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
    const { data } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
    return (data || []) as Order[]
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
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(j.error || `Status update failed (${res.status})`)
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
    const { error } = await supabase
      .from('orders')
      .update({ seating_area, table_no })
      .eq('id', id)
    if (error && error.message?.includes('seating_area')) {
      const retry = await supabase.from('orders').update({ table_no }).eq('id', id)
      if (retry.error) throw retry.error
      return
    }
    if (error) throw error
    return
  }
  localStorage.setItem(
    KEY,
    JSON.stringify(local().map((o) => (o.id === id ? { ...o, seating_area, table_no } : o)))
  )
}

export function subscribe(cb: () => void) {
  if (supabase) {
    const ch = supabase
      .channel('orders-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => cb())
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

export function subscribeOrder(orderId: string, onUpdate: (o: Order) => void) {
  if (supabase) {
    const ch = supabase
      .channel(`order-${orderId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${orderId}` },
        (payload) => onUpdate(payload.new as Order)
      )
      .subscribe()
    return () => {
      supabase!.removeChannel(ch)
    }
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
