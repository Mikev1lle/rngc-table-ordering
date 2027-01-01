import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { getVerifiedMemberNo } from '@/lib/memberSession'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

export async function GET(req: Request) {
  const limit = checkRateLimit(`member-order-history:${getClientIp(req)}`, 20, 15 * 60 * 1000)
  if (!limit.allowed) return NextResponse.json({ error: 'Please wait before checking order history again.' }, { status: 429 })
  const memberNo = await getVerifiedMemberNo()
  if (!memberNo) return NextResponse.json({ error: 'Verify your Member Card to see order history.' }, { status: 401 })
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ error: 'Order history is unavailable.' }, { status: 503 })
  const { data, error } = await db.from('orders').select('items,created_at').eq('member_no', memberNo).eq('paid', true).order('created_at', { ascending: false }).limit(100)
  if (error) return NextResponse.json({ error: 'Could not load order history.' }, { status: 503 })
  const orders = (data || []).map((order) => ({
    created_at: order.created_at,
    items: Array.isArray(order.items) ? order.items.map((item) => ({ name: String(item.name || ''), qty: Math.max(1, Math.min(20, Number(item.qty) || 1)), notes: typeof item.notes === 'string' ? item.notes.slice(0, 300) : '' })) : [],
  }))
  return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'private, no-store' } })
}
