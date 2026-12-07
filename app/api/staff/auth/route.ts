import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  try {
    const { password } = (await req.json()) as { password?: string }
    const expected = process.env.STAFF_ADMIN_PASSWORD || 'RNGC1906'
    if (!password || password !== expected) {
      return NextResponse.json({ ok: false, error: 'Incorrect staff password.' }, { status: 401 })
    }
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 })
  }
}
