import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export async function PATCH(req: Request) {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const ip = getClientIp(req)
  if (!checkRateLimit(`staff-stock:${ip}`, 60, 60 * 1000).allowed) {
    return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 })
  }

  const { id, available } = (await req.json()) as { id?: string; available?: boolean }
  if (!id || typeof available !== 'boolean') {
    return NextResponse.json({ ok: false, error: 'Invalid stock payload' }, { status: 400 })
  }

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: false, error: 'Stock service is unavailable.' }, { status: 503 })

  const { error } = await db.from('menu_items').update({ available }).eq('id', id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
