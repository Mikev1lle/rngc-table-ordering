import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

export async function POST(req: Request) {
  const limit = checkRateLimit(`waiter-call:${getClientIp(req)}`, 5, 10 * 60 * 1000)
  if (!limit.allowed) return NextResponse.json({ error: 'Please wait before requesting assistance again.' }, { status: 429 })
  try {
    const input = await req.json() as { seating_area?: string; table_no?: number; note?: string }
    const max = input.seating_area === 'Clubhouse' ? 20 : input.seating_area === 'Poolside' ? 12 : 0
    if (!max || !Number.isInteger(input.table_no) || Number(input.table_no) < 1 || Number(input.table_no) > max ||
        typeof input.note !== 'string' || input.note.length > 200) {
      return NextResponse.json({ error: 'Invalid table details.' }, { status: 400 })
    }
    const db = getSupabaseAdmin()
    if (!db) return NextResponse.json({ error: 'Staff dispatch is unavailable.' }, { status: 503 })
    const { error } = await db.from('waiter_calls').insert({ seating_area: input.seating_area, table_no: input.table_no, note: input.note, resolved: false })
    if (error) return NextResponse.json({ error: 'Could not reach staff dispatch.' }, { status: 503 })
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
}
