import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'

const SEATS: Record<string, number> = { Clubhouse: 20, Poolside: 12 }

export async function PATCH(req: Request) {
  try {
    const body = await req.json() as { id?: string; seating_area?: string; table_no?: number }
    if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id) || !body.seating_area ||
        !SEATS[body.seating_area] || !Number.isInteger(body.table_no) ||
        Number(body.table_no) < 1 || Number(body.table_no) > SEATS[body.seating_area]) {
      return NextResponse.json({ error: 'Invalid table details.' }, { status: 400 })
    }
    const db = getSupabaseAdmin()
    if (!db) return NextResponse.json({ error: 'Order service is unavailable.' }, { status: 503 })
    const { data, error } = await db.from('orders').update({ seating_area: body.seating_area, table_no: body.table_no })
      .eq('id', body.id).eq('paid', true).select('id').maybeSingle()
    if (error) return NextResponse.json({ error: 'Could not update table.' }, { status: 503 })
    if (!data) return NextResponse.json({ error: 'Order not found or payment is still pending.' }, { status: 404 })
    const { error: alertError } = await db.from('waiter_calls').insert({
      seating_area: body.seating_area,
      table_no: body.table_no,
      note: `Moved table. Order ${body.id}`,
      resolved: false,
    })
    return NextResponse.json({ ok: !alertError, moved: true, alerted: !alertError }, { status: alertError ? 503 : 200 })
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
}
