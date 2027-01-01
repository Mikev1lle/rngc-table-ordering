import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

export async function POST(req: Request) {
  const limit = checkRateLimit(`order-cancel:${getClientIp(req)}`, 10, 10 * 60 * 1000)
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many cancellation requests.' }, { status: 429 })
  }
  try {
    const body = (await req.json()) as { id?: string; reason?: string }
    const id = String(body.id || '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: 'Invalid order ID.' }, { status: 400 })
    }
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim().slice(0, 200)
        : 'Cancelled by diner'

    const db = getSupabaseAdmin()
    if (!db) return NextResponse.json({ error: 'Order service is unavailable.' }, { status: 503 })

    const { data, error } = await db
      .from('orders')
      .update({
        status: 'Cancelled',
        cancel_reason: reason,
        cancelled_at: new Date().toISOString(),
      })
      .eq('id', id)
      .in('status', ['New', 'Awaiting Payment'])
      .select('id,status')
      .maybeSingle()

    if (error) return NextResponse.json({ error: 'Could not cancel order.' }, { status: 503 })
    if (!data) {
      return NextResponse.json(
        { error: 'The kitchen has already started preparing this order. Please call a waiter.' },
        { status: 409 }
      )
    }

    return NextResponse.json({ ok: true, order: data })
  } catch {
    return NextResponse.json({ error: 'Invalid cancel request.' }, { status: 400 })
  }
}
