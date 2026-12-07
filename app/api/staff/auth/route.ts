import { NextResponse } from 'next/server'
import {
  isStaffAuthenticated,
  signSessionToken,
  STAFF_COOKIE,
  timingSafeEqualStr,
} from '@/lib/adminSession'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

export async function GET() {
  return NextResponse.json({ ok: isStaffAuthenticated() })
}

export async function POST(req: Request) {
  const ip = getClientIp(req)
  const limit = checkRateLimit(`staff-auth:${ip}`, 5, 10 * 60 * 1000) // 5 tries / 10 mins
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many login attempts. Try again in ${limit.retryAfterSec}s.`,
      },
      { status: 429 }
    )
  }

  try {
    const { password } = (await req.json()) as { password?: string }
    const expected = process.env.STAFF_ADMIN_PASSWORD || 'RNGC1906'
    if (!password || !timingSafeEqualStr(password, expected)) {
      return NextResponse.json(
        { ok: false, error: 'Incorrect staff password.' },
        { status: 401 }
      )
    }

    const token = signSessionToken()
    const res = NextResponse.json({ ok: true })
    res.cookies.set(STAFF_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 12 * 60 * 60,
    })
    return res
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 })
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set(STAFF_COOKIE, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
  return res
}
