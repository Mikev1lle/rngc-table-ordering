import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export async function PATCH(req: Request) {
  if (!isStaffAuthenticated()) {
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
