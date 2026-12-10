import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

const VALID_STATUS = new Set(['Pending', 'Confirmed', 'Seated', 'Cancelled'])

export async function PATCH(req: Request) {
  if (!isStaffAuthenticated()) {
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
