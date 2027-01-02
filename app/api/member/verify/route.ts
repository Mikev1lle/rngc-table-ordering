import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { createMemberToken, MEMBER_COOKIE } from '@/lib/memberSession'

function demoPaymentMode() {
  const hasDaraja = Boolean(
    process.env.DARAJA_CONSUMER_KEY && process.env.DARAJA_CONSUMER_SECRET &&
    process.env.DARAJA_SHORTCODE && process.env.DARAJA_PASSKEY && process.env.DARAJA_CALLBACK_URL
  )
  const key = process.env.PAYSTACK_SECRET_KEY
  const hasPaystack = Boolean(key && key.startsWith('sk_') && !key.includes('xxxx'))
  return !hasDaraja && !hasPaystack
}

function verifiedResponse(memberNo: string, member: { member_no: string; name: string; card_last4: string; phone?: string | null }) {
  const response = NextResponse.json({ ok: true, member })
  response.cookies.set(MEMBER_COOKIE, createMemberToken(memberNo), {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 30 * 60,
  })
  return response
}

export async function POST(req: Request) {
  const ip = getClientIp(req)
  const limit = checkRateLimit(`member-verify:${ip}`, 5, 15 * 60 * 1000)
  if (!limit.allowed) {
    return NextResponse.json({ ok: false, error: 'Too many attempts. Try again later.' }, { status: 429 })
  }
  try {
    const body = (await req.json()) as { memberNo?: string; name?: string; pin?: string }
    if (!/^\d{1,12}$/.test(body.memberNo || '') || (body.name !== undefined && !/^[\p{L} .'-]{1,80}$/u.test(body.name)) || !/^\d{4}$/.test(body.pin || '')) {
      return NextResponse.json({ ok: false, error: 'Enter a member number and 4-digit PIN.' }, { status: 400 })
    }
    if (demoPaymentMode() && body.memberNo === '1682' && (!body.name || body.name.trim().toLowerCase() === 'andrew') && body.pin === '1234') {
      return verifiedResponse('1682', { member_no: '1682', name: 'Andrew', card_last4: '4417' })
    }
    const db = getSupabaseAdmin()
    if (!db) return NextResponse.json({ ok: false, error: 'Member verification is unavailable.' }, { status: 503 })
    const { data: existing, error: lookupError } = await db.from('members').select('member_no,name').eq('member_no', body.memberNo).maybeSingle()
    if (lookupError) return NextResponse.json({ ok: false, error: 'Member records are unavailable. Please ask the club to check your membership.' }, { status: 503 })
    if (!existing) return NextResponse.json({ ok: false, error: 'Member number not found. Check it or ask the club to add your membership.' }, { status: 404 })
    const { data, error } = await db.rpc('verify_member', {
      p_no: body.memberNo,
      p_name: body.name?.trim() || existing.name,
      p_pin: body.pin,
    })
    if (error) return NextResponse.json({ ok: false, error: 'Member verification failed. Please try again.' }, { status: 503 })
    if (!data?.[0]) {
      const { data: attempt } = await db.from('member_auth_attempts').select('blocked_until').eq('member_key', body.memberNo).maybeSingle()
      if (attempt?.blocked_until && new Date(attempt.blocked_until).getTime() > Date.now()) {
        return NextResponse.json({ ok: false, error: 'Member Card locked after too many incorrect PIN attempts. Try again in 15 minutes or contact the club.' }, { status: 429 })
      }
      return NextResponse.json({ ok: false, error: 'Member number or PIN did not match.' }, { status: 401 })
    }
    const { data: member } = await db.from('members').select('member_no,name,card_last4,phone').eq('member_no', body.memberNo).maybeSingle()
    return verifiedResponse(body.memberNo, member)
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true })
  response.cookies.set(MEMBER_COOKIE, '', { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 0 })
  return response
}
