import { supabase } from './supabase'

export type OrderItem = { id?: string; name: string; qty: number; notes: string }

export type Order = {
  id: string
  table_no: number
  seating_area?: string
  member_no?: string | null
  method: string
  reference?: string
  items: OrderItem[]
  tip_kes?: number
  total?: number
  paid: boolean
  status: string
  created_at: string
  phone?: string
  waiter_note?: string | null
  split_ways?: number
  split_phones?: string[]
  cancel_reason?: string | null
  cancelled_at?: string | null
  smsPreview?: { phone: string; message: string }
  smsSent?: boolean
  smsPhone?: string
  smsError?: string
}

const KEY = 'rngc-orders'
const LAST_ORDER_KEY = 'rngc-last-order'

const local = (): Order[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

export const live = !!supabase

export function saveLastOrder(order: Order): void {
  try {
    localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order))
  } catch {}
}

export function loadLastOrder(): Order | null {
  try {
    const raw = localStorage.getItem(LAST_ORDER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Order
    return parsed && Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed : null
  } catch {
    return null
  }
}

export function downloadOrderReceipt(order: Order): void {
  const createdAt = order.created_at ? new Date(order.created_at) : new Date()
  const stamp = new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(createdAt)
  const total = Number(order.total || 0)
  const tip = Number(order.tip_kes || 0)
  const subtotal = Math.max(0, total - tip)
  const seat = `${order.seating_area || 'Clubhouse'} | Table ${order.table_no}`
  const methodLabel = order.method === 'member_account' ? 'Membership Card' : 'M-Pesa'
  const lines = [
    'ROYAL NAIROBI GOLF CLUB',
    'À La Carte Table Ordering Receipt',
    'Off Ngong Road Along Muchai Drive',
    '----------------------------------------',
    `Date:      ${stamp} EAT`,
    `Reference: ${order.reference || order.id}`,
    `Location:  ${seat}`,
    `Payment:   ${methodLabel} (${order.paid ? 'Paid' : 'Pending'})`,
    `Status:    ${order.status}`,
    order.split_ways && order.split_ways > 1 ? `Split:     ${order.split_ways} ways` : '',
    order.waiter_note ? `Waiter:    ${order.waiter_note}` : '',
    '----------------------------------------',
    'ITEMS',
    ...order.items.map((item) =>
      `${item.qty}x ${item.name}${item.notes ? ` (${item.notes})` : ''}`
    ),
    '----------------------------------------',
    `Subtotal:  KES ${subtotal.toLocaleString('en-KE')}`,
    `Tip:       KES ${tip.toLocaleString('en-KE')}`,
    `TOTAL:     KES ${total.toLocaleString('en-KE')}`,
    '----------------------------------------',
    '#KaribuRoyal • #TheRealHomeOfGolf',
  ].filter(Boolean)

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `rngc-receipt-${(order.reference || order.id).replace(/[^a-zA-Z0-9_-]/g, '')}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

export async function saveOrder(o: Omit<Order, 'id' | 'created_at'>): Promise<Order> {
  if (supabase) {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(o),
    })
    const data = (await res.json()) as {
      order?: Order
      error?: string
      smsPreview?: Order['smsPreview']
      smsSent?: boolean
      smsPhone?: string
      smsError?: string
    }
    if (!res.ok) throw new Error(data.error || 'Could not place order')
    if (!data.order) throw new Error('Could not place order')
    const savedOrder: Order = {
      ...data.order,
      smsPreview: data.smsPreview,
      smsSent: data.smsSent,
      smsPhone: data.smsPhone,
      smsError: data.smsError,
    }
    saveLastOrder(savedOrder)
    return savedOrder
  }
  const f: Order = {
    ...o,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  }
  if (f.method === 'member_account') {
    const stamp = new Intl.DateTimeFormat('en-KE', {
      timeZone: 'Africa/Nairobi',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(f.created_at))
    f.smsPreview = {
      phone: f.phone || 'Member phone not provided',
      message: `RNGC Member Card receipt: Ref ${f.reference || f.id}; KES ${f.total || 0}; ${f.seating_area || 'Clubhouse'} #${f.table_no}; ${stamp}.`,
    }
  }
  localStorage.setItem(KEY, JSON.stringify([f, ...local()]))
  saveLastOrder(f)
  return f
}

export async function cancelOrder(id: string, reason = 'Cancelled by diner'): Promise<void> {
  if (supabase) {
    const res = await fetch('/api/orders/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, reason }),
    })
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new Error(data.error || 'Could not cancel this order.')
    return
  }
  const existing = local().find((o) => o.id === id)
  if (!existing) throw new Error('Order not found.')
  if (!['New', 'Awaiting Payment'].includes(existing.status)) {
    throw new Error('The kitchen has already started preparing this order.')
  }
  localStorage.setItem(
    KEY,
    JSON.stringify(
      local().map((o) =>
        o.id === id
          ? { ...o, status: 'Cancelled', cancel_reason: reason, cancelled_at: new Date().toISOString() }
          : o
      )
    )
  )
}

export async function listOrders(): Promise<Order[]> {
  if (supabase) {
    const res = await fetch('/api/staff/orders', { cache: 'no-store' })
    if (!res.ok) return []
    const data = (await res.json()) as { orders?: Order[] }
    return data.orders || []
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

export async function moveOrderTable(
  id: string,
  seating_area: string,
  table_no: number
): Promise<{ alerted: boolean }> {
  if (supabase) {
    const res = await fetch('/api/orders/move', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, seating_area, table_no }),
    })
    const result = (await res.json()) as { error?: string; moved?: boolean; alerted?: boolean }
    if (!res.ok && !result.moved)
      throw new Error(result.error || 'Could not update table. Please ask a waiter for help.')
    return { alerted: !!result.alerted }
  }
  localStorage.setItem(
    KEY,
    JSON.stringify(local().map((o) => (o.id === id ? { ...o, seating_area, table_no } : o)))
  )
  return { alerted: true }
}

export function subscribe(cb: () => void) {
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

export function subscribeOrder(orderId: string, onUpdate: (o: Partial<Order>) => void) {
  if (supabase) {
    let previous = ''
    const refresh = async () => {
      try {
        const response = await fetch(`/api/orders/status?id=${encodeURIComponent(orderId)}`, {
          cache: 'no-store',
        })
        if (!response.ok) return
        const data = (await response.json()) as { order: Partial<Order> }
        const key = `${data.order.paid}:${data.order.status}:${data.order.table_no}:${data.order.seating_area}`
        if (key === previous) return
        previous = key
        onUpdate(data.order)
      } catch {}
    }
    void refresh()
    const timer = window.setInterval(() => {
      void refresh()
    }, 5000)
    return () => window.clearInterval(timer)
  }
  const h = (e: StorageEvent) => {
    if (e.key !== KEY) return
    const found = local().find((o) => o.id === orderId)
    if (found) onUpdate(found)
  }
  window.addEventListener('storage', h)
  return () => window.removeEventListener('storage', h)
}

export async function clearAllOrders(password?: string): Promise<void> {
  const res = await fetch('/api/manager/orders', {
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
