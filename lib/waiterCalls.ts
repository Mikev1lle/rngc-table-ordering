import { supabase } from './supabase'

export type WaiterCall = {
  id: string
  seating_area: string
  table_no: number
  note: string
  resolved: boolean
  created_at: string
}

const KEY = 'rngc-waiter-calls'
const readLocal = (): WaiterCall[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

export async function sendWaiterCall(
  seating_area: string,
  table_no: number,
  note = 'Assistance requested'
): Promise<void> {
  if (supabase) {
    const response = await fetch('/api/waiter-calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seating_area, table_no, note }),
    })
    if (!response.ok) {
      const result = await response.json().catch(() => ({})) as { error?: string }
      throw new Error(result.error || 'Could not reach staff dispatch.')
    }
    return
  }
  const item: WaiterCall = {
    id: crypto.randomUUID(),
    seating_area,
    table_no,
    note,
    resolved: false,
    created_at: new Date().toISOString(),
  }
  localStorage.setItem(KEY, JSON.stringify([item, ...readLocal()]))
}

export async function listWaiterCalls(): Promise<WaiterCall[]> {
  if (supabase) {
    const response = await fetch('/api/staff/waiter-calls', { cache: 'no-store' })
    const result = await response.json().catch(() => ({})) as { calls?: WaiterCall[]; error?: string }
    if (!response.ok || !result.calls) throw new Error(result.error || 'Could not load waiter calls.')
    return result.calls
  }
  return readLocal().filter((c) => !c.resolved)
}

export async function resolveWaiterCall(id: string): Promise<void> {
  if (supabase) {
    const res = await fetch('/api/staff/waiter-calls', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(j.error || `Could not mark attended (${res.status})`)
    }
    return
  }
  localStorage.setItem(
    KEY,
    JSON.stringify(readLocal().map((c) => (c.id === id ? { ...c, resolved: true } : c)))
  )
}

export function subscribeWaiterCalls(cb: () => void): () => void {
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
