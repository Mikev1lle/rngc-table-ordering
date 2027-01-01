import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

export async function GET(req: Request) {
  if (!(await isStaffAuthenticated())) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  if (!checkRateLimit(`staff-waiter-read:${getClientIp(req)}`, 60, 60 * 1000).allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 })
  }
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: false, error: 'Staff dispatch is unavailable.' }, { status: 503 })
  const { data, error } = await db.from('waiter_calls').select('*').eq('resolved', false).order('created_at', { ascending: false }).limit(30)
  if (error) return NextResponse.json({ ok: false, error: 'Could not load waiter calls.' }, { status: 503 })
  return NextResponse.json({ ok: true, calls: data || [] }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function PATCH(req: Request) {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const { id } = (await req.json()) as { id?: string }
  if (!id) return NextResponse.json({ ok: false }, { status: 400 })

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: true, mode: 'demo' })

  const { error } = await db.from('waiter_calls').update({ resolved: true }).eq('id', id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
