import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { verifyStoredStaffPassword } from '@/lib/staffAuthStore'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

const ALLOWED_STATUSES = new Set(['New', 'Preparing', 'Out for Delivery', 'Served'])

export async function GET(req: Request) {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  if (!checkRateLimit(`staff-orders-read:${getClientIp(req)}`, 60, 60 * 1000).allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 })
  }
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: true, mode: 'demo', orders: [] }, { headers: { 'Cache-Control': 'private, no-store' } })
  const { data, error } = await db
    .from('orders')
    .select('*')
    .eq('paid', true)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) return NextResponse.json({ ok: false, error: 'Could not load live orders.' }, { status: 503 })
  return NextResponse.json({ ok: true, orders: data || [] }, { headers: { 'Cache-Control': 'private, no-store' } })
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
  if (!db) return NextResponse.json({ ok: true, mode: 'demo' })

  const { error } = await db.from('orders').update({ status }).eq('id', id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: Request) {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const ip = getClientIp(req)
  if (!checkRateLimit(`staff-clear:${ip}`, 5, 10 * 60 * 1000).allowed) {
    return NextResponse.json({ ok: false, error: 'Too many attempts' }, { status: 429 })
  }

  const { password } = (await req.json()) as { password?: string }
  if (!(await verifyStoredStaffPassword(password || ''))) {
    return NextResponse.json(
      { ok: false, error: 'Incorrect password. Order list was NOT cleared.' },
      { status: 401 }
    )
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: true, mode: 'demo' })

  const { error } = await db
    .from('orders')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000')
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
