import type { Item, Deal } from './data'

export type Reply = { text: string; add?: { id: string; qty: number }[] }
const kes = (n: number) => 'KES ' + n.toLocaleString('en-KE')

export function ask(raw: string, menu: Item[], deals: Deal[]): Reply {
  const s = raw.toLowerCase()
  const by = (id: string) => menu.find((i) => i.id === id && i.available !== false)
  const bm = s.match(/(?:under|below|within|budget|up to|upto|kes|ksh)\s*(?:of\s*)?(\d[\d,]*)\s*(k)?/)
  const budget = bm ? Number(bm[1].replace(/,/g, '')) * (bm[2] ? 1000 : 1) : 0
  const pm =
    s.match(/(\d+)\s*(?:guys|people|of us|friends|pax|adults|ladies|golfers)/) ||
    s.match(/for\s+(\d+)\b/)
  const people = pm ? Number(pm[1]) : 2

  if (budget || pm || /bundle|combo|recommend|suggest/.test(s)) {
    const parts: [RegExp, [string, number][]][] = [
      [/chicken|wings|schezwan/, [['bb5', 0.5], ['mc3', 0.5]]],
      [/bite|starter|snack|samosa|bhajia/, [['bb11', 0.5], ['bb13', 0.5]]],
      [/drink|juice|passion|mango|smoothie|tea|coffee/, [['j1', 1]]],
      [/curry|main|grill|fish|tilapia|choma|mbuzi/, [['mc20', 0.5], ['in1', 0.5]]],
    ]
    let want = parts.filter(([r]) => r.test(s))
    if (!want.length) want = parts.slice(0, 3)

    const lines = want
      .flatMap(([, l]) => l)
      .map(([id, r]) => ({ id, qty: Math.max(1, Math.ceil(people * r)) }))
      .filter((l) => by(l.id))

    const sum = () => lines.reduce((t, l) => t + (by(l.id)?.price || 0) * l.qty, 0)
    while (budget && sum() > budget) {
      const big = lines
        .filter((l) => l.qty > 1)
        .sort((a, b) => (by(b.id)?.price || 0) - (by(a.id)?.price || 0))[0]
      if (!big) break
      big.qty--
    }

    const list = lines.map((l) => `${l.qty}x ${by(l.id)!.name}`).join(', ')
    const over = budget && sum() > budget
    const tip = deals.find(
      (d) =>
        d.id === 'deal-fourball' &&
        /chicken|wings|bite|drink|juice|round/.test(s) &&
        (!budget || d.price <= budget)
    )
    return {
      text: `For ${people}: ${list}. Total ${kes(sum())}.${
        over ? ` That is slightly above your ${kes(budget)} budget, so trim an item if needed.` : ''
      }${tip ? ` You can also grab the ${tip.name} for ${kes(tip.price)} under Deals.` : ''}`,
      add: lines,
    }
  }

  if (/mild|kid|child|\bnuts?\b|vegetarian|veggie|gluten|spicy|\bhot\b|chicken|fish|beef/.test(s)) {
    let r = menu.filter((i) => i.available !== false)
    if (/mild|kid|child/.test(s)) r = r.filter((i) => i.tags.includes('Mild'))
    if (/\bnuts?\b/.test(s)) r = r.filter((i) => !i.nuts)
    if (/vegetarian|veggie/.test(s)) r = r.filter((i) => i.tags.includes('Vegetarian'))
    if (/gluten/.test(s)) r = r.filter((i) => i.tags.includes('Gluten-Free'))
    if (/spicy|\bhot\b/.test(s)) r = r.filter((i) => i.tags.includes('Spicy'))
    const k = s.match(/chicken|fish|beef/)
    if (k) r = r.filter((i) => (i.name + ' ' + i.description).toLowerCase().includes(k[0]))
    const warn = /\bnuts?\b|gluten/.test(s) ? ' Please confirm allergies with your waiter.' : ''
    return {
      text: r.length
        ? `On the RNGC menu: ${r
            .slice(0, 7)
            .map((i) => `${i.name} (${kes(i.price)})`)
            .join(', ')}.${warn}`
        : 'Nothing on the menu matches that filter. Try a broader question.',
    }
  }

  return {
    text: 'Try: "We are 4 guys after a round, chicken, bites and juices under KES 3,000" or "Any nut-free chicken options?"',
  }
}
