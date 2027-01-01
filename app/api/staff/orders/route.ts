import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

const ALLOWED_STATUSES = new Set(['New', 'Preparing', 'Out for Delivery', 'Served'])

// Operational-only projection for /staff: no revenue totals, no full tip pool, no voids/refunds history.
export async function GET() {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ error: 'Order service is unavailable.' }, { status: 503 })

  const { data, error } = await db
    .from('orders')
    .select('id,table_no,seating_area,method,items,paid,status,created_at,waiter_note,split_ways')
    .neq('status', 'Cancelled')
    .neq('status', 'Awaiting Payment')
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) return NextResponse.json({ orders: [] }, { status: 503 })
  return NextResponse.json({ orders: data || [] }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(req: Request) {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const ip = getClientIp(req)
  if (!checkRateLimit(`staff-orders:${ip}`, 60, 60 * 1000).allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 })
  }

  const { id, status } = (await req.json()) as { id?: string; status?: string }
  if (!id || !status || !ALLOWED_STATUSES.has(status)) {
    return NextResponse.json({ ok: false, error: 'Invalid status update' }, { status: 400 })
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: false, error: 'Order service is unavailable.' }, { status: 503 })

  const { data, error } = await db
    .from('orders')
    .update({ status })
    .eq('id', id)
    .eq('paid', true)
    .neq('status', 'Cancelled')
    .select('id')
    .maybeSingle()

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  if (!data) {
    return NextResponse.json(
      { ok: false, error: 'Only confirmed active orders can be dispatched.' },
      { status: 409 }
    )
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE() {
  return NextResponse.json(
    { ok: false, error: 'Forbidden. Clearing orders requires Manager authorization.' },
    { status: 403 }
  )
}
