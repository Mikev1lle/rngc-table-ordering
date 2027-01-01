import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { signSessionToken, STAFF_COOKIE } from '@/lib/adminSession'
import { saveOtp, updateStaffPassword, verifyAndConsumeOtp } from '@/lib/staffAuthStore'

export async function POST(req: Request) {
  const ip = getClientIp(req)
  const limit = checkRateLimit(`staff-otp-send:${ip}`, 3, 15 * 60 * 1000) // 3 OTPs / 15 mins
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Too many OTP requests. Wait ${limit.retryAfterSec}s.` },
      { status: 429 }
    )
  }

  const code = String(crypto.randomInt(100000, 999999))

  const managerPhone = process.env.MANAGER_PHONE
  const atKey = process.env.AFRICASTALKING_API_KEY
  const atUser = process.env.AFRICASTALKING_USERNAME

  // Live Kenya SMS via Africa's Talking
  if (managerPhone && atKey && atUser) {
    await saveOtp(code)
    const params = new URLSearchParams({
      username: atUser,
      to: managerPhone,
      message: `Royal Nairobi Golf Club: Your Staff Password Reset OTP is ${code}. Valid for 10 minutes.`,
    })
    const smsRes = await fetch('https://api.africastalking.com/version1/messaging', {
      method: 'POST',
      headers: {
        apiKey: atKey,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    })
    if (!smsRes.ok) {
      return NextResponse.json(
        { ok: false, error: 'Failed to send SMS OTP to manager phone.' },
        { status: 502 }
      )
    }
    const masked = managerPhone.slice(0, 6) + '•••' + managerPhone.slice(-3)
    return NextResponse.json({
      ok: true,
      mode: 'sms',
      message: `6-digit OTP sent to manager phone (${masked}).`,
    })
  }

  // Demo Mode fallback when SMS keys aren't configured yet
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ ok: false, error: 'Password reset SMS is not configured.' }, { status: 503 })
  }
  await saveOtp(code)
  return NextResponse.json({
    ok: true,
    mode: 'demo',
    demo_otp: code,
    message: `Demo Mode (SMS keys not set): Use OTP ${code} to test changing the password.`,
  })
}

export async function PUT(req: Request) {
  const ip = getClientIp(req)
  if (!checkRateLimit(`staff-otp-verify:${ip}`, 10, 15 * 60 * 1000).allowed) {
    return NextResponse.json({ ok: false, error: 'Too many attempts.' }, { status: 429 })
  }

  try {
    const { otp, newPassword } = (await req.json()) as {
      otp?: string
      newPassword?: string
    }
    if (!otp || otp.trim().length !== 6) {
      return NextResponse.json({ ok: false, error: 'Enter the 6-digit OTP.' }, { status: 400 })
    }
    if (!newPassword || newPassword.length < 6) {
      return NextResponse.json(
        { ok: false, error: 'New password must be at least 6 characters.' },
        { status: 400 }
      )
    }

    const check = await verifyAndConsumeOtp(otp.trim())
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 401 })
    }

    await updateStaffPassword(newPassword)

    const token = signSessionToken()
    const res = NextResponse.json({ ok: true })
    res.cookies.set(STAFF_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
    })
    return res
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 })
  }
}
