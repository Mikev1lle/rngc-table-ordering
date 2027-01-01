import { NextResponse } from 'next/server'
import seed from '@/lib/seed.json'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { SEATING_AREAS } from '@/lib/data'
import { getVerifiedMemberNo } from '@/lib/memberSession'
import { normalizeKenyanPhone } from '@/lib/kenyanPhone'
import { sendAfricaTalkingSms, smsConfigured } from '@/lib/africaTalking'

type ItemInput = { id?: string; qty?: number; notes?: string }

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>
    const table = Number(body.table_no)
    const area = body.seating_area
    const items = body.items as ItemInput[]
    const tip = Number(body.tip_kes)
    if (
      !Array.isArray(items) ||
      items.length < 1 ||
      items.length > 30 ||
      typeof area !== 'string' ||
      !Object.values(SEATING_AREAS).some((x) => x.label === area) ||
      !Number.isInteger(table) ||
      table < 1 ||
      table > (area === 'Clubhouse' ? 20 : 12) ||
      !Number.isInteger(tip) ||
      tip < 0 ||
      tip > 50000
    ) {
      return NextResponse.json({ error: 'Invalid order details.' }, { status: 400 })
    }

    const waiterNote = typeof body.waiter_note === 'string' ? body.waiter_note.trim().slice(0, 300) : ''
    const rawSplitWays = Number(body.split_ways ?? 1)
    const splitWays = Number.isInteger(rawSplitWays) && rawSplitWays >= 1 && rawSplitWays <= 6 ? rawSplitWays : 1
    const splitPhones = Array.isArray(body.split_phones)
      ? body.split_phones
          .slice(0, splitWays)
          .map((p) => (typeof p === 'string' ? p.trim().slice(0, 24) : ''))
      : []

    const prices = new Map<string, { name: string; price: number }>()
    for (const row of seed.menu as unknown as unknown[][]) {
      prices.set(String(row[0]), { name: String(row[1]), price: Number(row[3]) })
    }
    for (const deal of seed.deals) {
      prices.set(deal.id, { name: deal.name, price: deal.price })
    }
    const cleanItems: { id: string; name: string; qty: number; notes: string }[] = []
    let subtotal = 0
    for (const item of items) {
      const id = String(item.id || '')
      const product = prices.get(id)
      const qty = Number(item.qty)
      if (!product || !Number.isInteger(qty) || qty < 1 || qty > 20 || typeof item.notes !== 'string' || item.notes.length > 300) {
        return NextResponse.json({ error: 'Invalid or unavailable order item.' }, { status: 400 })
      }
      subtotal += product.price * qty
      cleanItems.push({ id, name: product.name, qty, notes: item.notes })
    }

    const db = getSupabaseAdmin()
    if (!db) return NextResponse.json({ error: 'Order service is unavailable.' }, { status: 503 })

    // Recheck current stock immediately before inserting the order.
    const ids = items.map((x) => String(x.id))
    const { data: stock } = await db.from('menu_items').select('id,available').in('id', ids)
    if (stock?.some((x) => x.available === false)) {
      return NextResponse.json(
        { error: 'An item just sold out. Refresh the menu and update your cart.' },
        { status: 409 }
      )
    }

    const method = body.method === 'member_account' ? 'member_account' : 'mpesa'
    const hasDaraja = Boolean(
      process.env.DARAJA_CONSUMER_KEY &&
        process.env.DARAJA_CONSUMER_SECRET &&
        process.env.DARAJA_SHORTCODE &&
        process.env.DARAJA_PASSKEY &&
        process.env.DARAJA_CALLBACK_URL
    )
    const paystackKey = process.env.PAYSTACK_SECRET_KEY
    const hasPaystack = Boolean(paystackKey && paystackKey.startsWith('sk_') && !paystackKey.includes('xxxx'))
    const simulatedPayment = !hasDaraja && !hasPaystack
    if (method === 'member_account' && !simulatedPayment) {
      return NextResponse.json(
        { error: 'Member Card billing is unavailable with live payment providers. Please choose M-Pesa or ask a waiter.' },
        { status: 409 }
      )
    }

    let memberPhone: string | null = null
    if (method === 'member_account') {
      const verifiedMemberNo = await getVerifiedMemberNo()
      if (!verifiedMemberNo || body.member_no !== verifiedMemberNo) {
        return NextResponse.json(
          { error: 'Member Card session expired. Verify the member details again.' },
          { status: 401 }
        )
      }
      const { data: member, error: memberError } = await db
        .from('members')
        .select('member_no,phone')
        .eq('member_no', verifiedMemberNo)
        .maybeSingle()
      if (memberError || !member) {
        if (simulatedPayment && verifiedMemberNo === '1682') {
          memberPhone =
            normalizeKenyanPhone(typeof body.phone === 'string' ? body.phone : '') ||
            '254712345678'
        } else {
          return NextResponse.json(
            { error: 'Member record not found. Ask the club to check the member account.' },
            { status: 404 }
          )
        }
      } else {
        memberPhone =
          normalizeKenyanPhone(member.phone || '') ||
          normalizeKenyanPhone(typeof body.phone === 'string' ? body.phone : '') ||
          (simulatedPayment && verifiedMemberNo === '1682' ? '254712345678' : null)
        if (!memberPhone) {
          return NextResponse.json(
            { error: 'Add a valid mobile number for the member receipt.' },
            { status: 400 }
          )
        }
      }
    }

    const order = {
      table_no: table,
      seating_area: area,
      member_no: method === 'member_account' && typeof body.member_no === 'string' ? body.member_no : null,
      method,
      reference: typeof body.reference === 'string' ? body.reference.slice(0, 500) : '',
      items: cleanItems,
      tip_kes: tip,
      total: subtotal + tip,
      paid: simulatedPayment,
      status: simulatedPayment ? 'New' : 'Awaiting Payment',
      waiter_note: waiterNote || null,
      split_ways: splitWays,
      split_phones: splitPhones,
    }

    const { data, error } = await db.from('orders').insert(order).select().single()
    if (error || !data) return NextResponse.json({ error: 'Could not save order.' }, { status: 503 })
    if (method !== 'member_account') return NextResponse.json({ order: data }, { status: 201 })

    const stamp = new Intl.DateTimeFormat('en-KE', {
      timeZone: 'Africa/Nairobi',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date())
    const smsMessage = `RNGC Member Card receipt: Ref ${data.reference || data.id}; KES ${data.total}; ${area} #${table}; ${stamp}.`
    if (smsConfigured()) {
      let smsSent = false
      try {
        smsSent = await sendAfricaTalkingSms(memberPhone!, smsMessage)
      } catch {}
      return NextResponse.json(
        {
          order: data,
          smsSent,
          smsPhone: `+${memberPhone}`,
          smsError: smsSent ? undefined : 'Order accepted, but receipt SMS could not be sent.',
        },
        { status: 201 }
      )
    }
    return NextResponse.json(
      { order: data, smsPreview: { phone: `+${memberPhone}`, message: smsMessage } },
      { status: 201 }
    )
  } catch {
    return NextResponse.json({ error: 'Invalid order request.' }, { status: 400 })
  }
}
