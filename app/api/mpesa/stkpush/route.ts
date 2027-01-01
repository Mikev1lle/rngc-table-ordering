import { NextResponse } from 'next/server'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import seed from '@/lib/seed.json'

function normalizeKenyanPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10 && (digits.startsWith('07') || digits.startsWith('01'))) {
    return '254' + digits.slice(1)
  }
  if (digits.length === 12 && digits.startsWith('254')) {
    return digits
  }
  if (digits.length === 9 && (digits.startsWith('7') || digits.startsWith('1'))) {
    return '254' + digits
  }
  return null
}

function verifyServerTotal(
  items: { id: string; qty: number }[],
  tipKes: number
): number | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) return null
  const menuMap = new Map<string, number>()
  for (const row of seed.menu as unknown as any[][]) {
    menuMap.set(String(row[0]), Number(row[3]))
  }
  for (const d of seed.deals) {
    menuMap.set(d.id, Number(d.price))
  }
  let sum = 0
  for (const line of items) {
    const unit = menuMap.get(line.id)
    if (unit === undefined || line.qty <= 0 || line.qty > 20 || !Number.isInteger(line.qty)) {
      return null
    }
    sum += unit * line.qty
  }
  const safeTip = Math.max(0, Math.min(50000, Math.round(Number(tipKes) || 0)))
  return sum + safeTip
}

export async function POST(req: Request) {
  const ip = getClientIp(req)
  const limit = checkRateLimit(`mpesa-stk:${ip}`, 6, 60 * 1000) // max 6 prompts/min per IP
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many payment requests. Wait ${limit.retryAfterSec}s.` },
      { status: 429 }
    )
  }

  try {
    const body = (await req.json()) as {
      phone?: string
      items?: { id: string; qty: number }[]
      tip_kes?: number
      table_no?: number
      seating_area?: string
      split_ways?: number
      split_index?: number
      _hp?: string
    }
    if (body._hp) {
      return NextResponse.json({ ok: false, error: 'Blocked.' }, { status: 400 })
    }

    const darajaKey = process.env.DARAJA_CONSUMER_KEY
    const darajaSecret = process.env.DARAJA_CONSUMER_SECRET
    const darajaShortcode = process.env.DARAJA_SHORTCODE
    const darajaPasskey = process.env.DARAJA_PASSKEY
    const darajaCallback = process.env.DARAJA_CALLBACK_URL
    const hasDaraja = Boolean(
      darajaKey && darajaSecret && darajaShortcode && darajaPasskey && darajaCallback
    )

    const paystackSecret = process.env.PAYSTACK_SECRET_KEY
    const hasPaystack = Boolean(
      paystackSecret && paystackSecret.startsWith('sk_') && !paystackSecret.includes('xxxx')
    )
    const isLiveMode = hasDaraja || hasPaystack

    const rawPhone = String(body.phone || '').trim()
    const normalizedPhone = normalizeKenyanPhone(rawPhone)
    if (isLiveMode && !normalizedPhone) {
      return NextResponse.json(
        { ok: false, error: 'Enter a valid Safaricom/Kenyan number (e.g. 0712 345 678).' },
        { status: 400 }
      )
    }
    const phone = normalizedPhone || rawPhone.replace(/\D/g, '').slice(0, 12) || '254700000000'

    if (body.tip_kes !== undefined && (!Number.isInteger(body.tip_kes) || body.tip_kes < 0 || body.tip_kes > 50000)) {
      return NextResponse.json({ ok: false, error: 'Invalid tip amount.' }, { status: 400 })
    }
    const fullAmount = verifyServerTotal(body.items || [], body.tip_kes || 0)
    if (!fullAmount || fullAmount <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Invalid order items or amount.' },
        { status: 400 }
      )
    }
    const splitWays = Number(body.split_ways ?? 1)
    const splitIndex = Number(body.split_index ?? 0)
    if (
      !Number.isInteger(splitWays) ||
      splitWays < 1 ||
      splitWays > 6 ||
      !Number.isInteger(splitIndex) ||
      splitIndex < 0 ||
      splitIndex >= splitWays
    ) {
      return NextResponse.json({ ok: false, error: 'Invalid split details.' }, { status: 400 })
    }
    const baseShare = Math.floor(fullAmount / splitWays)
    const remainder = fullAmount - baseShare * splitWays
    const verifiedAmount = splitWays > 1 ? baseShare + (splitIndex < remainder ? 1 : 0) : fullAmount

    // 1. Live Safaricom Daraja M-Pesa STK Push
    if (hasDaraja) {
      const auth = Buffer.from(`${darajaKey}:${darajaSecret}`).toString('base64')
      const base =
        process.env.DARAJA_ENV === 'production'
          ? 'https://api.safaricom.co.ke'
          : 'https://sandbox.safaricom.co.ke'

      const tokenRes = await fetch(`${base}/oauth/v1/generate?grant_type=client_credentials`, {
        headers: { Authorization: `Basic ${auth}` },
      })
      const tokenJson = (await tokenRes.json()) as { access_token?: string }
      if (!tokenJson.access_token) {
        return NextResponse.json(
          { ok: false, error: 'Could not authenticate with M-Pesa Daraja.' },
          { status: 502 }
        )
      }

      const ts = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)
      const password = Buffer.from(`${darajaShortcode}${darajaPasskey}${ts}`).toString('base64')

      const stkRes = await fetch(`${base}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          BusinessShortCode: darajaShortcode,
          Password: password,
          Timestamp: ts,
          TransactionType: 'CustomerPayBillOnline',
          Amount: verifiedAmount,
          PartyA: phone,
          PartyB: darajaShortcode,
          PhoneNumber: phone,
          CallBackURL: darajaCallback,
          AccountReference: `RNGC-${body.seating_area || 'Table'}-${body.table_no || 6}`,
          TransactionDesc: 'Royal Nairobi Golf Club Order',
        }),
      })
      const stkJson = (await stkRes.json()) as {
        ResponseCode?: string
        CheckoutRequestID?: string
        CustomerMessage?: string
        errorMessage?: string
      }
      if (stkJson.ResponseCode !== '0' || !stkJson.CheckoutRequestID) {
        return NextResponse.json(
          {
            ok: false,
            error: stkJson.errorMessage || 'M-Pesa prompt failed. Check your number.',
          },
          { status: 400 }
        )
      }

      return NextResponse.json({
        ok: true,
        mode: 'daraja_stk',
        paid: false,
        reference: stkJson.CheckoutRequestID,
        amount: verifiedAmount,
        message: 'M-Pesa prompt sent to your phone. Enter your M-Pesa PIN to pay.',
      })
    }

    // 2. Paystack M-Pesa Charge (mobile_money ONLY)
    if (hasPaystack) {
      const ref = `RNGC_MPESA_${Date.now()}`
      const chargeRes = await fetch('https://api.paystack.co/charge', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: `table${body.table_no || 6}@royalnairobigc.com`,
          amount: verifiedAmount * 100,
          currency: 'KES',
          reference: ref,
          mobile_money: {
            phone: '+' + phone,
            provider: 'mpesa',
          },
        }),
      })
      const chargeJson = (await chargeRes.json()) as {
        status?: boolean
        message?: string
        data?: { reference?: string; display_text?: string }
      }
      if (!chargeJson.status) {
        return NextResponse.json(
          { ok: false, error: chargeJson.message || 'Paystack M-Pesa prompt failed.' },
          { status: 400 }
        )
      }
      return NextResponse.json({
        ok: true,
        mode: 'paystack_mpesa',
        paid: false,
        reference: chargeJson.data?.reference || ref,
        amount: verifiedAmount,
        message:
          chargeJson.data?.display_text ||
          'M-Pesa prompt sent to your phone. Enter your M-Pesa PIN to pay.',
      })
    }

    // 3. Demo STK Push Simulation (no live credentials — allow demo phone entry & mark paid)
    const maskedPhone =
      phone.length >= 6 ? `+${phone.slice(0, 6)}•••${phone.slice(-3)}` : 'Demo Phone'
    return NextResponse.json({
      ok: true,
      mode: 'demo_stk',
      paid: true,
      reference: `MPESA-${Date.now().toString().slice(-6)}`,
      amount: verifiedAmount,
      message: `Demo M-Pesa payment simulated (${maskedPhone}). Sending order to kitchen...`,
    })
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to initiate M-Pesa payment.' },
      { status: 500 }
    )
  }
}
