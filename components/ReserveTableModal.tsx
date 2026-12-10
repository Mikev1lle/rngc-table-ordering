'use client'

import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Calendar, Check, Minus, Plus, X } from 'lucide-react'
import { SEATING_AREAS, type AreaId } from '@/lib/data'
import {
  createReservation,
  type MealPeriod,
  type Reservation,
} from '@/lib/reservations'
import HapticButton from './HapticButton'

const TIME_SLOTS: Record<MealPeriod, string[]> = {
  Breakfast: ['07:30 AM', '08:30 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM'],
  Lunch: ['12:00 PM', '12:30 PM', '01:00 PM', '01:30 PM', '02:00 PM', '02:30 PM'],
  Dinner: ['06:00 PM', '06:30 PM', '07:00 PM', '07:30 PM', '08:00 PM', '08:30 PM'],
}

const toLocalIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const prettyDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-KE', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
}

type Props = {
  open: boolean
  onClose: () => void
  defaultArea: AreaId
  defaultName?: string
  defaultPhone?: string
  memberNo?: string | null
}

// The form only exists while the modal is open, so every opening starts fresh
// with the latest member name, phone and seating area from the parent.
export function ReserveTableModal(props: Props) {
  if (!props.open) return null
  return <ReserveTableForm {...props} />
}

function ReserveTableForm({
  onClose,
  defaultArea,
  defaultName = '',
  defaultPhone = '',
  memberNo = null,
}: Props) {
  const days = useMemo(() => {
    const out: { iso: string; dayNum: string; month: string; tag: string }[] = []
    for (let i = 0; i < 4; i++) {
      const d = new Date()
      d.setDate(d.getDate() + i)
      const iso = toLocalIso(d)
      const dayNum = String(d.getDate()).padStart(2, '0')
      const month = d.toLocaleDateString('en-KE', { month: 'short' })
      const tag =
        i === 0
          ? 'Today'
          : d.toLocaleDateString('en-KE', { weekday: 'short' })
      out.push({ iso, dayNum, month, tag })
    }
    return out
  }, [])

  const [step, setStep] = useState<'plan' | 'details' | 'done'>('plan')
  const [meal, setMeal] = useState<MealPeriod>('Lunch')
  const [date, setDate] = useState(days[0].iso)
  const [time, setTime] = useState(TIME_SLOTS.Lunch[1])
  const [guests, setGuests] = useState(2)
  const [area, setArea] = useState<AreaId>(defaultArea)
  const [name, setName] = useState(defaultName)
  const [phone, setPhone] = useState(defaultPhone)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [confirmed, setConfirmed] = useState<Reservation | null>(null)
  const submitting = useRef(false)

  const resetAndClose = () => onClose()

  const handleMealChange = (m: MealPeriod) => {
    setMeal(m)
    setTime(TIME_SLOTS[m][1])
  }

  const submitReservation = async () => {
    if (submitting.current) return
    if (!name.trim()) {
      setErr('Please enter your name for the host.')
      return
    }
    if (!phone.trim() && !memberNo) {
      setErr('Please enter a phone number so we can confirm.')
      return
    }
    submitting.current = true
    setBusy(true)
    setErr('')
    try {
      const res = await createReservation({
        meal_period: meal,
        reserve_date: date,
        reserve_time: time,
        guests,
        seating_area: SEATING_AREAS[area].label,
        guest_name: name.trim(),
        phone: phone.trim(),
        member_no: memberNo,
        notes: notes.trim(),
      })
      setConfirmed(res)
      setStep('done')
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not complete reservation')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reserve a table"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-cream shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-navy/10 bg-ivory px-5 py-4">
          <button
            type="button"
            onClick={() => (step === 'details' ? setStep('plan') : resetAndClose())}
            aria-label={step === 'details' ? 'Back' : 'Close'}
            className="flex h-8 w-8 items-center justify-center rounded-full text-navy hover:bg-navy/10"
          >
            {step === 'details' ? <ArrowLeft size={18} /> : <X size={18} />}
          </button>
          <h2 className="font-display text-lg font-bold text-navy">Reserve Table</h2>
          <span className="w-8" />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {step === 'plan' && (
            <div className="space-y-4">
              {/* Breakfast | Lunch | Dinner */}
              <div className="flex rounded-full bg-navy p-1">
                {(['Breakfast', 'Lunch', 'Dinner'] as MealPeriod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleMealChange(m)}
                    className={`flex-1 rounded-full py-2 text-xs font-semibold transition ${
                      meal === m
                        ? 'bg-ivory text-navy shadow-sm'
                        : 'text-ivory/80 hover:text-ivory'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              {/* When are you planning */}
              <div className="rounded-2xl border border-navy/10 bg-ivory p-4">
                <p className="text-sm font-bold text-navy">When are you planning</p>
                <div className="mt-3 grid grid-cols-5 gap-2">
                  {days.map((d) => {
                    const active = date === d.iso
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        onClick={() => setDate(d.iso)}
                        className={`flex flex-col items-center rounded-xl border py-2 text-center transition ${
                          active
                            ? 'border-navy bg-navy/5 ring-1 ring-navy'
                            : 'border-navy/10 bg-cream hover:border-gold'
                        }`}
                      >
                        <span className="text-sm font-bold text-navy">{d.dayNum}</span>
                        <span className="text-[11px] text-ink/70">{d.month}</span>
                        <span
                          className={`mt-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            d.tag === 'Today'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gold/25 text-navy'
                          }`}
                        >
                          {d.tag}
                        </span>
                      </button>
                    )
                  })}
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-navy/10 bg-cream py-2 text-navy hover:border-gold">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy text-gold">
                      <Calendar size={14} />
                    </span>
                    <span className="mt-1 text-[10px] font-semibold">Pick</span>
                    <input
                      type="date"
                      value={date}
                      min={days[0]?.iso}
                      onChange={(e) => e.target.value && setDate(e.target.value)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {/* Select Preferred Time of day */}
              <div className="rounded-2xl border border-navy/10 bg-ivory p-4">
                <p className="text-sm font-bold text-navy">Select Preferred Time of day</p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {TIME_SLOTS[meal].map((slot) => {
                    const active = time === slot
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setTime(slot)}
                        className={`rounded-xl border py-2.5 text-xs font-semibold transition ${
                          active
                            ? 'border-navy bg-navy text-gold shadow-sm'
                            : 'border-navy/15 bg-cream text-navy hover:border-gold'
                        }`}
                      >
                        {slot}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Number of guests */}
              <div className="flex items-center justify-between rounded-2xl border border-navy/10 bg-ivory px-4 py-3.5">
                <span className="text-sm font-bold text-navy">Number of guests</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Decrease guests"
                    onClick={() => setGuests((g) => Math.max(1, g - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-navy/20 text-navy hover:bg-navy/5"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="w-6 text-center text-sm font-bold text-navy">
                    {String(guests).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase guests"
                    onClick={() => setGuests((g) => Math.min(16, g + 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-navy/20 text-navy hover:bg-navy/5"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              {/* Seating Area */}
              <div className="rounded-2xl border border-navy/10 bg-ivory p-4">
                <p className="text-sm font-bold text-navy">Seating Area</p>
                <div className="mt-2.5 flex rounded-full bg-navy/10 p-1">
                  {Object.values(SEATING_AREAS).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setArea(a.id)}
                      className={`flex-1 rounded-full py-1.5 text-xs transition ${
                        area === a.id
                          ? 'bg-white font-semibold text-navy shadow-sm'
                          : 'text-ink/70'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <HapticButton
                type="button"
                onClick={() => setStep('details')}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-gold py-3.5 text-sm font-bold text-navy shadow-md hover:brightness-95"
              >
                <span>Continue</span>
                <ArrowRight size={16} />
              </HapticButton>
            </div>
          )}

          {step === 'details' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-gold/40 bg-ivory p-4 text-xs text-navy">
                <p className="font-bold">
                  {meal} &bull; {SEATING_AREAS[area].label}
                </p>
                <p className="mt-1 text-ink/80">
                  {prettyDate(date)} at {time} &bull; {guests} {guests === 1 ? 'guest' : 'guests'}
                </p>
              </div>

              <div className="space-y-3 rounded-2xl border border-navy/10 bg-ivory p-4">
                <div>
                  <label className="text-xs font-semibold text-navy">Your Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Andrew Kamau"
                    className="mt-1 w-full rounded-xl border border-navy/20 bg-cream px-3 py-2.5 text-sm text-ink outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-navy">Phone Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0712 345 678"
                    className="mt-1 w-full rounded-xl border border-navy/20 bg-cream px-3 py-2.5 text-sm text-ink outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-navy">
                    Occasion or Table Note (optional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Four-ball lunch, terrace shade, birthday"
                    className="mt-1 w-full rounded-xl border border-navy/20 bg-cream px-3 py-2.5 text-sm text-ink outline-none focus:border-navy"
                  />
                </div>
              </div>

              {err && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {err}
                </p>
              )}

              <HapticButton
                type="button"
                disabled={busy}
                onClick={submitReservation}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-navy py-3.5 text-sm font-bold text-gold shadow-md disabled:opacity-60"
              >
                <span>{busy ? 'Reserving...' : 'Reserve Table'}</span>
                <ArrowRight size={16} />
              </HapticButton>
            </div>
          )}

          {step === 'done' && confirmed && (
            <div className="space-y-4 py-4 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <Check size={28} />
              </div>
              <div>
                <h3 className="font-display text-2xl font-bold text-navy">Table Reserved!</h3>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-gold-text">
                  Ref {confirmed.reference}
                </p>
              </div>
              <div className="rounded-2xl border border-navy/10 bg-ivory p-4 text-left text-sm">
                <p className="font-bold text-navy">
                  {confirmed.seating_area} &bull; {confirmed.meal_period}
                </p>
                <p className="mt-1 text-xs text-ink/75">
                  {prettyDate(confirmed.reserve_date)} at {confirmed.reserve_time} &bull;{' '}
                  {confirmed.guests} {confirmed.guests === 1 ? 'guest' : 'guests'}
                </p>
                <p className="mt-2 text-xs text-navy">
                  Reserved for <span className="font-semibold">{confirmed.guest_name}</span>
                  {confirmed.member_no ? ` (Member #${confirmed.member_no})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                className="w-full rounded-full bg-navy py-3 text-sm font-bold text-gold"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
