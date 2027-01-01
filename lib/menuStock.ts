import { supabase } from './supabase'
import { MENU } from './data'
import type { Item } from './data'

const SOLD_OUT_KEY = 'rngc-sold-out'

function readSoldOutIds(): string[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(localStorage.getItem(SOLD_OUT_KEY) || '[]')
  } catch {
    return []
  }
}

export async function fetchMenu(): Promise<Item[]> {
  if (supabase) {
    const { data, error } = await supabase.from('menu_items').select('*')
    if (!error && data?.length) {
      return (data as Item[]).map((item) => ({
        ...item,
        available: item.available !== false,
      }))
    }
  }
  const soldOut = new Set(readSoldOutIds())
  return MENU.map((item) => ({
    ...item,
    available: !soldOut.has(item.id),
  }))
}

export async function setItemAvailable(id: string, available: boolean): Promise<void> {
  if (supabase) {
    const res = await fetch('/api/staff/stock', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, available }),
    })
    if (!res.ok) throw new Error('Could not update stock. Check that your staff session is active.')
    return
  }
  const current = new Set(readSoldOutIds())
  if (available) {
    current.delete(id)
  } else {
    current.add(id)
  }
  localStorage.setItem(SOLD_OUT_KEY, JSON.stringify([...current]))
}

export function subscribeMenu(cb: () => void): () => void {
  if (supabase) {
    const ch = supabase
      .channel('menu-stock-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, () => cb())
      .subscribe()
    return () => {
      supabase!.removeChannel(ch)
    }
  }
  const h = (e: StorageEvent) => {
    if (e.key === SOLD_OUT_KEY) cb()
  }
  window.addEventListener('storage', h)
  return () => window.removeEventListener('storage', h)
}
