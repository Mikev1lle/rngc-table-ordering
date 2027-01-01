import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabaseAdmin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { normalizeKenyanPhone } from '@/lib/kenyanPhone'
import { sendAfricaTalkingSms, smsConfigured } from '@/lib/africaTalking'
import { getVerifiedMemberNo } from '@/lib/memberSession'

const MEALS: Record<string, string[]> = {
  Breakfast: ['07:30 AM', '08:30 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM'],
  Lunch: ['12:00 PM', '12:30 PM', '01:00 PM', '01:30 PM', '02:00 PM', '02:30 PM'],
  Dinner: ['06:00 PM', '06:30 PM', '07:00 PM', '07:30 PM', '08:00 PM', '08:30 PM'],
}

function nairobiToday() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const get = (type: string) => p.find((x) => x.type === type)?.value || ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export async function POST(req: Request) {
  const limit = checkRateLimit(`reservation:${getClientIp(req)}`, 5, 60 * 60 * 1000)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many reservation requests. Please try again later.' }, { status: 429 })
  try {
    const input = await req.json() as Record<string, unknown>
    const date = String(input.reserve_date || '')
    const meal = String(input.meal_period || '')
    const time = String(input.reserve_time || '')
    const area = String(input.seating_area || '')
    const name = String(input.guest_name || '').trim()
    const phone = normalizeKenyanPhone(String(input.phone || ''))
    const notes = String(input.notes || '').trim()
    const guests = Number(input.guests)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < nairobiToday() ||
        !MEALS[meal]?.includes(time) || !['Clubhouse', 'Poolside'].includes(area) ||
        !Number.isInteger(guests) || guests < 1 || guests > 16 || name.length < 1 || name.length > 80 ||
        !phone || notes.length > 300) {
      return NextResponse.json({ error: 'Check your reservation details and choose a valid time.' }, { status: 400 })
    }
    const db = getSupabaseAdmin()
    if (!db) return NextResponse.json({ error: 'Reservation service is unavailable.' }, { status: 503 })
    let linkedMemberNo: string | null = null
    if (input.member_no !== undefined && input.member_no !== null && input.member_no !== '') {
      const verifiedMemberNo = await getVerifiedMemberNo()
      if (!verifiedMemberNo || input.member_no !== verifiedMemberNo) return NextResponse.json({ error: 'Member Card session expired. Verify the member details again.' }, { status: 401 })
      linkedMemberNo = verifiedMemberNo
    }
    const code = String(crypto.randomInt(0, 10000)).padStart(4, '0')
    const reservation = {
      reference: `RES-${crypto.randomInt(1000, 10000)}`,
      meal_period: meal, reserve_date: date, reserve_time: time, guests,
      seating_area: area, guest_name: name, phone,
      member_no: linkedMemberNo,
      notes,
      confirmation_hash: crypto.createHash('sha256').update(code).digest('hex'),
      confirmation_attempts: 0,
      confirmation_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      status: 'Pending',
    }
    const { data, error } = await db.from('reservations').insert(reservation)
      .select('id,reference,meal_period,reserve_date,reserve_time,guests,seating_area,guest_name,phone,member_no,notes,status,created_at').single()
    if (error || !data) return NextResponse.json({ error: 'Could not save your reservation.' }, { status: 503 })
    const smsMessage = `RNGC reservation ${data.reference}: confirmation code ${code}. Valid for 24 hours.`
    if (smsConfigured()) {
      let sent = false
      try { sent = await sendAfricaTalkingSms(phone, smsMessage) } catch {}
      if (!sent) {
        await db.from('reservations').update({ status: 'Cancelled', confirmation_hash: null }).eq('id', data.id)
        return NextResponse.json({ error: 'Could not send the confirmation SMS. Please try booking again.' }, { status: 502 })
      }
      return NextResponse.json({ reservation: data, smsSent: true }, { status: 201 })
    }
    return NextResponse.json({ reservation: data, smsPreview: { code, phone }, smsSent: false }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Invalid reservation request.' }, { status: 400 })
  }
}

export async function GET(req: Request) {
  const limit = checkRateLimit(`reservation-lookup:${getClientIp(req)}`, 5, 15 * 60 * 1000)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many lookup attempts. Please try again later.' }, { status: 429 })
  const phone = normalizeKenyanPhone(new URL(req.url).searchParams.get('phone') || '')
  if (!phone) return NextResponse.json({ error: 'Enter a valid Kenyan phone number.' }, { status: 400 })
  const db = getSupabaseAdmin()
  if (!db) return NextResponse.json({ error: 'Reservation service is unavailable.' }, { status: 503 })
  const { data, error } = await db.from('reservations')
    .select('id,reference,meal_period,reserve_date,reserve_time,guests,seating_area,guest_name,notes,status,created_at')
    .eq('phone', phone).in('status', ['Pending', 'Confirmed']).gte('reserve_date', nairobiToday())
    .order('reserve_date', { ascending: true }).order('reserve_time', { ascending: true }).limit(20)
  if (error) return NextResponse.json({ error: 'Could not look up reservations.' }, { status: 503 })
  return NextResponse.json({ reservations: data || [] }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(req: Request) {
  const limit = checkRateLimit(`reservation-cancel:${getClientIp(req)}`, 5, 15 * 60 * 1000)
  if (!limit.allowed) return NextResponse.json({ error: 'Too many cancellation attempts. Please try again later.' }, { status: 429 })
  try {
    const body = await req.json() as { id?: string; phone?: string; action?: string; code?: string }
    const phone = normalizeKenyanPhone(body.phone || '')
    if (!phone || !body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({ error: 'Invalid reservation details.' }, { status: 400 })
    const db = getSupabaseAdmin()
    if (!db) return NextResponse.json({ error: 'Reservation service is unavailable.' }, { status: 503 })
    if (body.action === 'confirm') {
      if (!/^\d{4}$/.test(body.code || '')) return NextResponse.json({ error: 'Enter the 4-digit confirmation code.' }, { status: 400 })
      const { data: booking, error: readError } = await db.from('reservations')
        .select('confirmation_hash,confirmation_attempts,confirmation_expires_at,status')
        .eq('id', body.id).eq('phone', phone).maybeSingle()
      if (readError || !booking) return NextResponse.json({ error: 'Reservation not found.' }, { status: 404 })
      if (booking.status !== 'Pending') return NextResponse.json({ error: 'This reservation is no longer awaiting confirmation.' }, { status: 409 })
      if ((booking.confirmation_attempts || 0) >= 5) return NextResponse.json({ error: 'Too many code attempts. Contact the club for help.' }, { status: 429 })
      if (!booking.confirmation_expires_at || Date.now() > new Date(booking.confirmation_expires_at).getTime()) return NextResponse.json({ error: 'Confirmation code expired. Please contact the club.' }, { status: 410 })
      const submittedHash = crypto.createHash('sha256').update(body.code!).digest('hex')
      const expectedHash = booking.confirmation_hash || ''
      const correct = /^[a-f0-9]{64}$/.test(expectedHash) && crypto.timingSafeEqual(Buffer.from(submittedHash, 'hex'), Buffer.from(expectedHash, 'hex'))
      if (!correct) {
        await db.from('reservations').update({ confirmation_attempts: (booking.confirmation_attempts || 0) + 1 }).eq('id', body.id).eq('phone', phone).eq('status', 'Pending')
        return NextResponse.json({ error: 'That code does not match. Check the SMS and try again.' }, { status: 401 })
      }
      const { data, error } = await db.from('reservations').update({ status: 'Confirmed', confirmation_hash: null })
        .eq('id', body.id).eq('phone', phone).eq('status', 'Pending').select('id').maybeSingle()
      if (error) return NextResponse.json({ error: 'Could not confirm reservation.' }, { status: 503 })
      if (!data) return NextResponse.json({ error: 'Reservation is no longer awaiting confirmation.' }, { status: 409 })
      return NextResponse.json({ ok: true, status: 'Confirmed' })
    }
    const { data, error } = await db.from('reservations').update({ status: 'Cancelled' })
      .eq('id', body.id).eq('phone', phone).in('status', ['Pending', 'Confirmed']).select('id').maybeSingle()
    if (error) return NextResponse.json({ error: 'Could not cancel reservation.' }, { status: 503 })
    if (!data) return NextResponse.json({ error: 'Reservation not found or no longer cancellable.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Invalid cancellation request.' }, { status: 400 })
  }
}
