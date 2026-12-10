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
    const { error } = await supabase
      .from('waiter_calls')
      .insert({ seating_area, table_no, note, resolved: false })
    if (!error) return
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
    const { data, error } = await supabase
      .from('waiter_calls')
      .select('*')
      .eq('resolved', false)
      .order('created_at', { ascending: false })
      .limit(30)
    if (!error && data) return data as WaiterCall[]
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
    const ch = supabase
      .channel('waiter-calls-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'waiter_calls' }, () => cb())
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
