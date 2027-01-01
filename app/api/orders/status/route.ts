import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

export async function GET(req: Request) {
  const limit = checkRateLimit(`order-status:${getClientIp(req)}`, 60, 60 * 1000)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 })
  const id = new URL(req.url).searchParams.get('id') || ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Invalid order.' }, { status: 400 })
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ mode: 'demo' }, { headers: { 'Cache-Control': 'no-store' } })
  const { data, error } = await db.from('orders').select('id,paid,status,table_no,seating_area').eq('id', id).maybeSingle()
  if (error || !data) return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  return NextResponse.json({ order: data }, { headers: { 'Cache-Control': 'no-store' } })
}
