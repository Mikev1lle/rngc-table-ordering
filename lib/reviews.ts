import { supabase } from './supabase'

export type ServiceReview = {
  id: string
  order_id: string
  seating_area: string
  table_no: number
  rating: number
  comment: string
  created_at: string
}

const KEY = 'rngc-service-reviews'
const readLocal = (): ServiceReview[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]')
  } catch {
    return []
  }
}

export async function saveReview(
  r: Omit<ServiceReview, 'id' | 'created_at'>
): Promise<void> {
  if (supabase) {
    const { error } = await supabase.from('service_reviews').insert(r)
    if (!error) return
  }
  const item: ServiceReview = {
    ...r,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  }
  localStorage.setItem(KEY, JSON.stringify([item, ...readLocal()]))
}

export async function listReviews(): Promise<ServiceReview[]> {
  if (supabase) {
    const { data, error } = await supabase
      .from('service_reviews')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
    if (!error && data) return data as ServiceReview[]
  }
  return readLocal()
}

export function subscribeReviews(cb: () => void): () => void {
  if (supabase) {
    const ch = supabase
      .channel('service-reviews-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_reviews' }, () => cb())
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
