import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { createMemberToken, MEMBER_COOKIE } from '@/lib/memberSession'

const DEMO_MEMBER = {
  member_no: '1682',
  name: 'Andrew',
  card_last4: '4417',
  phone: '254712345678',
}

function setMemberCookie(response: NextResponse, memberNo: string) {
  response.cookies.set(MEMBER_COOKIE, createMemberToken(memberNo), {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 60,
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
    const memberNo = String(body.memberNo || '').trim()
    const pin = String(body.pin || '').trim()
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : null

    if (!/^\d{1,12}$/.test(memberNo) || !/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { ok: false, error: 'Enter a valid Member Number and 4-digit PIN.' },
        { status: 400 }
      )
    }
    if (name && !/^[\p{L} .'-]{1,80}$/u.test(name)) {
      return NextResponse.json({ ok: false, error: 'Enter a valid member name.' }, { status: 400 })
    }

    const isDemoMatch =
      memberNo === DEMO_MEMBER.member_no &&
      pin === '1234' &&
      (!name || name.toLowerCase() === DEMO_MEMBER.name.toLowerCase())

    const db = getSupabaseAdmin()
    if (!db) {
      if (isDemoMatch) {
        return setMemberCookie(
          NextResponse.json({ ok: true, mode: 'demo', member: DEMO_MEMBER }),
          DEMO_MEMBER.member_no
        )
      }
      return NextResponse.json(
        { ok: false, error: 'Demo mode active. Use Member #1682 and PIN 1234.' },
        { status: 401 }
      )
    }

    const { data: existing, error: lookupError } = await db
      .from('members')
      .select('member_no,name')
      .eq('member_no', memberNo)
      .maybeSingle()

    if (lookupError) {
      // Graceful fallback when Supabase members table is unavailable in demo/setup mode
      if (isDemoMatch) {
        return setMemberCookie(
          NextResponse.json({ ok: true, mode: 'demo_fallback', member: DEMO_MEMBER }),
          DEMO_MEMBER.member_no
        )
      }
      return NextResponse.json(
        {
          ok: false,
          error: 'Member records are unavailable. Use Demo Member #1682 (PIN 1234) or contact the club.',
        },
        { status: 503 }
      )
    }

    if (!existing) {
      if (isDemoMatch) {
        return setMemberCookie(
          NextResponse.json({ ok: true, mode: 'demo_fallback', member: DEMO_MEMBER }),
          DEMO_MEMBER.member_no
        )
      }
      return NextResponse.json(
        { ok: false, error: 'Member number not found. Check it or ask the club to add your membership.' },
        { status: 404 }
      )
    }

    const { data, error } = await db.rpc('verify_member', {
      p_no: memberNo,
      p_name: name || existing.name,
      p_pin: pin,
    })
    if (error) {
      if (isDemoMatch) {
        return setMemberCookie(
          NextResponse.json({ ok: true, mode: 'demo_fallback', member: DEMO_MEMBER }),
          DEMO_MEMBER.member_no
        )
      }
      return NextResponse.json(
        { ok: false, error: 'Member verification failed. Please try again.' },
        { status: 503 }
      )
    }

    if (!data?.[0]) {
      const { data: attempt } = await db
        .from('member_auth_attempts')
        .select('blocked_until')
        .eq('member_key', memberNo)
        .maybeSingle()
      if (attempt?.blocked_until && new Date(attempt.blocked_until).getTime() > Date.now()) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Member Card locked after too many incorrect PIN attempts. Try again in 15 minutes or contact the club.',
          },
          { status: 429 }
        )
      }
      return NextResponse.json({ ok: false, error: 'Member number or PIN did not match.' }, { status: 401 })
    }

    const { data: member } = await db
      .from('members')
      .select('member_no,name,card_last4,phone')
      .eq('member_no', memberNo)
      .maybeSingle()

    return setMemberCookie(NextResponse.json({ ok: true, member }), memberNo)
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true })
  response.cookies.set(MEMBER_COOKIE, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
  return response
}
