import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

const VALID_STATUS = new Set(['Pending', 'Confirmed', 'Seated', 'Cancelled'])

export async function GET(req: Request) {
  if (!(await isStaffAuthenticated())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  if (!checkRateLimit(`staff-reservations-read:${getClientIp(req)}`, 60, 60 * 1000).allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 })
  }
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: false, error: 'Reservation service is unavailable.' }, { status: 503 })
  const { data, error } = await db.from('reservations')
    .select('id,reference,meal_period,reserve_date,reserve_time,guests,seating_area,guest_name,phone,member_no,notes,status,created_at')
    .order('created_at', { ascending: false }).limit(100)
  if (error) return NextResponse.json({ ok: false, error: 'Could not load reservations.' }, { status: 503 })
  return NextResponse.json({ ok: true, reservations: data || [] }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function PATCH(req: Request) {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const { id, status } = (await req.json()) as { id?: string; status?: string }
  if (!id || !status || !VALID_STATUS.has(status)) {
    return NextResponse.json({ ok: false, error: 'Invalid request' }, { status: 400 })
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: true, mode: 'demo' })

  const { error } = await db.from('reservations').update({ status }).eq('id', id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
