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
    await supabase.from('orders').update({ status }).eq('id', id)
    return
  }
  localStorage.setItem(
    KEY,
    JSON.stringify(local().map((o) => (o.id === id ? { ...o, status } : o)))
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

export async function clearAllOrders(): Promise<void> {
  if (supabase) {
    const { error } = await supabase
      .from('orders')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000')
    if (error) throw error
    return
  }
  localStorage.setItem(KEY, '[]')
}
