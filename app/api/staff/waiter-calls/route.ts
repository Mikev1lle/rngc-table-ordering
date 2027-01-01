import { NextResponse } from 'next/server'
import { isStaffAuthenticated } from '@/lib/adminSession'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

export async function GET() {
  if (!(await isStaffAuthenticated())) return NextResponse.json({ ok: false }, { status: 401 })
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ error: 'Staff dispatch is unavailable.' }, { status: 503 })
  const { data, error } = await db.from('waiter_calls').select('*').eq('resolved', false).order('created_at', { ascending: false }).limit(30)
  if (error) return NextResponse.json({ calls: [] }, { status: 503 })
  return NextResponse.json({ calls: data || [] }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(req: Request) {
  if (!(await isStaffAuthenticated())) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }
  const { id } = (await req.json()) as { id?: string }
  if (!id) return NextResponse.json({ ok: false }, { status: 400 })

  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ ok: false, error: 'Staff dispatch is unavailable.' }, { status: 503 })

  const { error } = await db.from('waiter_calls').update({ resolved: true }).eq('id', id)
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
