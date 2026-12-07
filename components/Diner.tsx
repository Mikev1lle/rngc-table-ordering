'use client'
import {useEffect,useState} from 'react'
import type {ReactNode} from 'react'
import {useSearchParams} from 'next/navigation'
import {Search,ShoppingBag,X,Plus,Minus,Sparkles,Clock,Check,BellRing,Star} from 'lucide-react'
import TopBar from './TopBar'
import type {Member} from './TopBar'
import {MENU,DEALS,CATS,SEATING_AREAS,normalizeArea,formatSeat,kes} from '@/lib/data'
import type {Item,Deal,Field,AreaId} from '@/lib/data'
import {supabase} from '@/lib/supabase'
import {saveOrder,subscribeOrder} from '@/lib/orders'
import {fetchMenu,subscribeMenu} from '@/lib/menuStock'
import {sendWaiterCall} from '@/lib/waiterCalls'
import {saveReview} from '@/lib/reviews'
import type {Order} from '@/lib/orders'
import {ask} from '@/lib/concierge'
import type {Reply} from '@/lib/concierge'

type Line={key:string;id:string;name:string;price:number;was:number;qty:number;notes:string}
type Pick={id:string;name:string;price:number;was:number;notes:string}
const btn='rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-navy hover:brightness-110 disabled:opacity-50'
const inp='w-full rounded-lg border border-navy/25 bg-ivory px-3 py-2 text-sm'

export default function Diner(){
  const sp=useSearchParams()
  const [area,setArea]=useState<AreaId>(normalizeArea(sp.get('area')))
  const [table,setTable]=useState(Number(sp.get('table'))||(normalizeArea(sp.get('area'))==='clubhouse'?6:1))
  const areaLabel=SEATING_AREAS[area].label
  const seatLabel=formatSeat(area,table)
  const changeArea=(next:AreaId)=>{setArea(next);if(table>SEATING_AREAS[next].max)setTable(1)}
  const [member,setMember]=useState<Member|null>(null)
  const [menu,setMenu]=useState<Item[]>(MENU)
  const [deals,setDeals]=useState<Deal[]>(DEALS)
  const [cat,setCat]=useState('All')
  const [q,setQ]=useState('')
  const [pick,setPick]=useState<Item|Deal|null>(null)
  const [cart,setCart]=useState<Line[]>([])
  const [tip,setTip]=useState(0)
  const [open,setOpen]=useState('')
  const [done,setDone]=useState<Order|null>(null)
  const [method,setMethod]=useState<'mpesa'|'member'>('mpesa')
  const [mpesaPhone,setMpesaPhone]=useState('')
  const [stkStatus,setStkStatus]=useState('')
  const [waiterSent,setWaiterSent]=useState(false)
  const [rateOrder,setRateOrder]=useState<Order|null>(null)
  const [rating,setRating]=useState(5)
  const [reviewText,setReviewText]=useState('')
  const [reviewDone,setReviewDone]=useState(false)
  const [busy,setBusy]=useState(false)
  const [err,setErr]=useState('')

  useEffect(()=>{
    try{const savedCart=localStorage.getItem('rngc-cart');if(savedCart)setCart(JSON.parse(savedCart))}catch{}
  },[])
  useEffect(()=>{
    try{localStorage.setItem('rngc-cart',JSON.stringify(cart))}catch{}
  },[cart])
  useEffect(()=>{
    if(!done)return
    return subscribeOrder(done.id,(updated)=>{
      setDone(updated)
      if(updated.status==='Served'){
        setTimeout(()=>{
          setDone(null)
          setRateOrder(updated)
          setRating(5)
          setReviewText('')
          setReviewDone(false)
          setOpen('rate')
        },1200)
      }
    })
  },[done?.id])

  useEffect(()=>{
    const loadMenu=()=>fetchMenu().then(setMenu)
    loadMenu()
    const unsub=subscribeMenu(loadMenu)
    if(supabase){
      supabase.from('deals').select('*').eq('active',true).then(r=>{if(r.data?.length)setDeals(r.data as Deal[])})
    }
    return unsub
  },[])

  const has=(s:string)=>s.toLowerCase().includes(q.toLowerCase())
  const shown=menu.filter(i=>(cat==='All'||i.category===cat)&&has(`${i.name} ${i.description} ${i.tags.join(' ')}`))
  const shownDeals=deals.filter(d=>(cat==='All'||cat==='Deals & Packages')&&has(`${d.name} ${d.description}`))
  const count=cart.reduce((s,l)=>s+l.qty,0)
  const total=cart.reduce((s,l)=>s+l.price*l.qty,0)
  const grandTotal=total+tip
  const saved=cart.reduce((s,l)=>s+(l.was-l.price)*l.qty,0)
  const add=(l:Pick,n=1)=>setCart(c=>{const key=l.id+'|'+l.notes,f=c.find(x=>x.key===key);return f?c.map(x=>x===f?{...x,qty:x.qty+n}:x):[...c,{...l,key,qty:n}]})
  const step=(k:string,d:number)=>setCart(c=>c.map(l=>l.key===k?{...l,qty:l.qty+d}:l).filter(l=>l.qty>0))
  const addMany=(r:Reply)=>r.add?.forEach(a=>{const x=menu.find(i=>i.id===a.id);if(x)add({id:x.id,name:x.name,price:x.price,was:x.price,notes:''},a.qty)})

  const pay=async()=>{
    const soldOutInCart=cart.filter(l=>{const m=menu.find(i=>i.id===l.id);return m&&m.available===false})
    if(soldOutInCart.length){setErr(`Just sold out: ${soldOutInCart.map(x=>x.name).join(', ')}. Please remove before paying.`);return}
    setBusy(true);setErr('');setStkStatus('')
    const m=member?method:'mpesa'
    const finish=(ref:string)=>saveOrder({table_no:table,seating_area:areaLabel,member_no:m==='member'?member!.member_no:null,method:m==='member'?'member_account':'mpesa',reference:ref,paid:true,status:'New',tip_kes:tip,total:grandTotal,items:cart.map(l=>({name:l.name,qty:l.qty,notes:l.notes}))})
      .then(o=>{setDone(o);setCart([]);setTip(0);setMpesaPhone('');setStkStatus('');setOpen('')}).catch(()=>setErr('Payment went through but the order did not send. Show this screen to a waiter.')).finally(()=>setBusy(false))

    if(m==='member'){
      setTimeout(()=>finish('ACCT-'+Date.now().toString().slice(-6)),900)
      return
    }

    try{
      setStkStatus('Sending M-Pesa prompt to your phone...')
      const res=await fetch('/api/mpesa/stkpush',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          phone:mpesaPhone,
          items:cart.map(l=>({id:l.id,qty:l.qty})),
          tip_kes:tip,
          table_no:table,
          seating_area:areaLabel,
        }),
      })
      const data=await res.json() as {ok?:boolean;reference?:string;message?:string;error?:string}
      if(!res.ok||!data.ok){
        setErr(data.error||'Could not send M-Pesa prompt. Check your phone number.')
        setStkStatus('')
        setBusy(false)
        return
      }
      setStkStatus(data.message||'Check your phone and enter your M-Pesa PIN to complete payment...')
      setTimeout(()=>finish(data.reference||'MPESA-'+Date.now().toString().slice(-6)),2000)
    }catch{
      setErr('Network error while contacting M-Pesa. Please try again.')
      setStkStatus('')
      setBusy(false)
    }
  }

  return <div className="min-h-screen pb-24">
        <TopBar area={area} setArea={changeArea} table={table} setTable={setTable} member={member} onMember={()=>setOpen('member')} onGuest={()=>{setMember(null);setMethod('mpesa')}}/>
    <section className="bg-navy px-4 pb-8 pt-6 text-cream"><div className="mx-auto max-w-5xl">
      <h2 className="font-display text-4xl font-bold sm:text-5xl">{seatLabel}, what can we bring you?</h2>
      <p className="mt-2 max-w-xl text-cream/80">Order here, pay securely with M-Pesa PIN prompt or Member Account, and we deliver to your table.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button type="button" disabled={waiterSent} onClick={async()=>{setWaiterSent(true);await sendWaiterCall(areaLabel,table,'Assistance requested');setTimeout(()=>setWaiterSent(false),30000)}} className="inline-flex items-center gap-1.5 rounded-full border border-gold/70 bg-black/20 px-4 py-1.5 text-xs font-semibold text-gold hover:bg-gold hover:text-navy disabled:opacity-60 transition">
          <BellRing size={14}/>{waiterSent?'Waiter Notified ✓':'Call Waiter'}
        </button>
      </div>
      <div className="relative mt-4 max-w-lg"><Search size={16} className="absolute left-3 top-3 text-ink/50"/>
        <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search the menu, for example chicken" aria-label="Search the menu" className="w-full rounded-full bg-ivory py-2.5 pl-9 pr-4 text-ink"/></div>
    </div></section>
    <nav className="mx-auto flex max-w-5xl gap-2 overflow-x-auto px-4 py-4">{CATS.map(c=><button key={c} onClick={()=>setCat(c)} className={`whitespace-nowrap rounded-full border px-4 py-1.5 text-sm ${cat===c?'border-gold bg-gold font-semibold text-navy':'border-navy/30'}`}>{c}</button>)}</nav>
    <main className="mx-auto max-w-5xl px-4">
      {shownDeals.length>0&&<section><h3 className="font-display text-3xl font-bold text-navy">Deals and packages</h3>
        <div className="mt-3 grid gap-4 md:grid-cols-3">{shownDeals.map(d=><button key={d.id} onClick={()=>setPick(d)} className="rounded-xl border-2 border-gold bg-ivory p-5 text-left shadow-md">
          <p className="text-sm font-semibold text-gold">Serves {d.serves}, save {kes(d.was-d.price)}</p>
          <h4 className="mt-1 font-display text-2xl font-bold text-navy">{d.name}</h4><p className="mt-1 text-sm text-ink/75">{d.description}</p>
          <p className="mt-3 flex items-baseline gap-2"><span className="text-xl font-semibold">{kes(d.price)}</span><s className="text-sm opacity-50">{kes(d.was)}</s></p></button>)}</div></section>}
      {shown.length>0&&<section className="mt-8"><h3 className="font-display text-3xl font-bold text-navy">{cat==='All'?'Full menu':cat}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{shown.map(i=>{const out=i.available===false;return <button key={i.id} disabled={out} onClick={()=>!out&&setPick(i)} className={`rounded-lg border p-4 text-left transition ${out?'cursor-not-allowed border-navy/10 bg-ivory/60 opacity-60':'border-navy/15 bg-ivory hover:border-gold'}`}>
          <span className="flex justify-between gap-2"><span className="font-display text-xl font-bold text-navy">{i.name}</span><span className="whitespace-nowrap font-semibold">{out?<span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">Sold Out</span>:kes(i.price)}</span></span>
          <span className="mt-1 block text-sm text-ink/70">{i.description}</span>
          <span className="mt-3 flex flex-wrap items-center gap-2 text-xs"><span className="flex items-center gap-1"><Clock size={12}/>{i.prep_min} min</span>{i.tags.map(t=><span key={t} className="rounded-full bg-navy/10 px-2 py-0.5">{t}</span>)}</span></button>})}</div></section>}
      {!shown.length&&!shownDeals.length&&<p className="py-10 text-center">Nothing matches this search. Clear it or pick another category.</p>}
    </main>

    <footer className="mt-14 border-t border-gold/30 bg-navy px-4 py-8 text-center text-ivory">
      <p className="font-display text-xl font-bold text-gold">Royal Nairobi Golf Club</p>
      <p className="mt-1 text-xs text-ivory/80">#KaribuRoyal • #TheRealHomeOfGolf</p>
      <p className="mt-3 text-xs text-ivory/90">
        Off Ngong Road Along Muchai Drive • +254 718 810 810 / +254 709 034 000
      </p>
      <p className="mt-1 text-xs text-gold">www.royalnairobigc.com • info@royalnairobigc.com</p>
    </footer>

    <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 bg-navy/95 px-4 py-3">
      <button onClick={()=>setOpen('ai')} className="flex items-center gap-2 rounded-full border border-gold px-4 py-2 text-sm text-gold"><Sparkles size={16}/>Table Concierge (AI)</button>
      <button onClick={()=>setOpen('cart')} className={btn+' flex items-center gap-2'}><ShoppingBag size={16}/>{count?`${count} items, ${kes(total)}`:'Your order'}</button></div>

    {pick&&<Custom thing={pick} onClose={()=>setPick(null)} onAdd={(l,n)=>{add(l,n);setPick(null)}}/>}
    {open==='member'&&<MemberModal onClose={()=>setOpen('')} onDone={m=>{setMember(m);setOpen('')}}/>}
    {open==='ai'&&<Concierge menu={menu} deals={deals} onClose={()=>setOpen('')} onAdd={r=>{addMany(r);setOpen('')}}/>}
    {open==='rate'&&rateOrder&&<Sheet title="Rate the Service" onClose={()=>setOpen('')}>
      {reviewDone?<div className="py-6 text-center">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-gold text-navy"><Check size={24}/></div>
        <p className="font-display text-2xl font-bold text-navy">Asante! Thank you for your feedback.</p>
        <p className="mt-1 text-sm text-ink/70">Your review helps Royal Nairobi Golf Club serve you better.</p>
        <button onClick={()=>setOpen('')} className={btn+' mt-5'}>Back to Menu</button>
      </div>:<div>
        <p className="text-sm text-ink/80">Your order at <strong>{rateOrder.seating_area?`${rateOrder.seating_area} #${rateOrder.table_no}`:`Table ${rateOrder.table_no}`}</strong> has been served. How was your experience?</p>
        <div className="my-4 flex justify-center gap-2">
          {[1,2,3,4,5].map(s=><button key={s} type="button" aria-label={`${s} stars`} onClick={()=>setRating(s)} className="p-1 transition hover:scale-110">
            <Star size={34} className={s<=rating?'fill-gold text-gold':'text-navy/25'}/>
          </button>)}
        </div>
        <p className="mb-3 text-center text-xs font-semibold text-navy">{rating===5?'Excellent!':rating===4?'Very Good':rating===3?'Good':rating===2?'Fair — could be better':'Poor — we are sorry'}</p>
        <label className="mb-1 block text-xs font-semibold text-navy">Leave a review (optional — share what you loved or if anything disturbed your experience)</label>
        <textarea value={reviewText} onChange={e=>setReviewText(e.target.value)} rows={3} placeholder="e.g. Fast service at Poolside, or food arrived cold..." className={inp+' mb-4'}/>
        <div className="flex gap-2">
          <button type="button" onClick={()=>setOpen('')} className="flex-1 rounded-full border border-navy/25 py-2.5 text-sm font-semibold text-navy">Skip</button>
          <button type="button" onClick={async()=>{await saveReview({order_id:rateOrder.id,seating_area:rateOrder.seating_area||'Clubhouse',table_no:rateOrder.table_no,rating,comment:reviewText.trim()});setReviewDone(true)}} className={btn+' flex-1'}>Submit Rating</button>
        </div>
      </div>}
    </Sheet>}
    {open==='cart'&&<Sheet side title={`Your order, ${seatLabel}`} onClose={()=>setOpen('')}>
      {!cart.length?<p>Your order is empty. Pick something from the menu or the deals.</p>:<>
        {cart.map(l=><div key={l.key} className="mb-3 flex gap-3 border-b border-navy/10 pb-3"><div className="flex-1"><p className="font-semibold">{l.name}</p>{l.notes&&<p className="text-xs text-ink/60">{l.notes}</p>}<p className="text-sm">{kes(l.price*l.qty)}</p></div>
          <div className="flex items-center gap-2"><button aria-label="Remove one" onClick={()=>step(l.key,-1)}><Minus size={16}/></button>{l.qty}<button aria-label="Add one" onClick={()=>step(l.key,1)}><Plus size={16}/></button></div></div>)}
        {saved>0&&<p className="flex justify-between text-sm text-navy"><span>Deal savings</span><span>-{kes(saved)}</span></p>}
        <div className="my-3 rounded-lg border border-gold/40 bg-ivory p-3">
          <div className="flex items-center justify-between text-sm font-semibold text-navy">
            <span>Tip the servers (optional)</span>
            {tip>0&&<span>{kes(tip)}</span>}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[0,100,200,500].map(amt=><button key={amt} type="button" onClick={()=>setTip(amt)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${tip===amt?'border-gold bg-gold text-navy':'border-navy/25'}`}>{amt===0?'No tip':kes(amt)}</button>)}
            <button type="button" onClick={()=>setTip(Math.round(total*0.1))} className={`rounded-full border px-3 py-1 text-xs font-semibold ${tip>0&&tip===Math.round(total*0.1)?'border-gold bg-gold text-navy':'border-navy/25'}`}>10% ({kes(Math.round(total*0.1))})</button>
          </div>
        </div>
        <p className="mb-4 flex justify-between text-lg font-semibold"><span>Total</span><span>{kes(grandTotal)}</span></p>
        <label className="mb-2 flex items-center gap-2 rounded-lg border border-navy/20 p-3 text-sm"><input type="radio" checked={method==='mpesa'||!member} onChange={()=>setMethod('mpesa')}/>M-Pesa (Prompt my phone for PIN)</label>
        {(!member||method==='mpesa')&&<div className="mb-3 rounded-lg border border-navy/15 bg-ivory p-3">
          <label className="mb-1 block text-xs font-semibold text-navy">Safaricom / M-Pesa Phone Number</label>
          <input type="tel" inputMode="numeric" value={mpesaPhone} onChange={e=>setMpesaPhone(e.target.value)} placeholder="e.g. 0712 345 678" className={inp}/>
          <p className="mt-1.5 text-[11px] text-ink/65">Used only to send the M-Pesa PIN prompt to your phone. Never stored.</p>
        </div>}
        <label className={`mb-3 flex items-center gap-2 rounded-lg border border-navy/20 p-3 text-sm ${member?'':'opacity-50'}`}><input type="radio" disabled={!member} checked={!!member&&method==='member'} onChange={()=>setMethod('member')}/>{member?`Charge to linked member card #${member.member_no}`:'Charge to member card (sign in as a member first)'}</label>
        {stkStatus&&<p className="mb-3 rounded-lg border border-gold bg-gold/15 px-3 py-2 text-xs font-semibold text-navy">{stkStatus}</p>}
        {err&&<p role="alert" className="mb-3 text-sm text-red-700">{err}</p>}
        <button disabled={busy} onClick={pay} className={btn+' w-full'}>{busy?'Processing payment...':`Pay ${kes(grandTotal)}`}</button></>}
    </Sheet>}
    {done&&<div className="fixed inset-0 z-50 grid place-items-center bg-navy p-6 text-center text-cream"><div className="max-w-sm">
      <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-gold text-navy"><Check size={36}/></div>
      <h2 className="font-display text-3xl font-bold">Order Sent to Kitchen & Bar • Paid • Delivering to {done.seating_area ? `${done.seating_area} #${done.table_no}` : `Table ${done.table_no}`}</h2>
      <p className="mt-3 text-cream/80">{kes(done.total)} paid{done.tip_kes ? ` (includes ${kes(done.tip_kes)} server tip)` : ''}. Reference {done.reference}</p>
      <div className="mt-5 flex justify-center gap-2 text-xs">
        {['New','Preparing','Out for Delivery','Served'].map(st=><span key={st} className={`rounded-full px-3 py-1 font-semibold ${done.status===st?'bg-gold text-navy':'bg-white/15 text-cream/70'}`}>{st==='New'?'Paid':st}</span>)}
      </div>
      <button onClick={()=>setDone(null)} className={btn+' mt-6'}>Order something else</button></div></div>}
  </div>
}

function Sheet({title,onClose,children,side}:{title:string;onClose:()=>void;children:ReactNode;side?:boolean}){
  return <div className="fixed inset-0 z-50 flex bg-black/50" onClick={onClose}>
    <div onClick={e=>e.stopPropagation()} className={`flex max-h-full w-full flex-col overflow-y-auto bg-cream ${side?'ml-auto h-full max-w-md':'m-auto max-w-lg self-end rounded-t-2xl sm:self-center sm:rounded-2xl'}`}>
      <div className="flex items-center justify-between border-b border-gold/40 px-5 py-4"><h3 className="font-display text-2xl font-bold text-navy">{title}</h3><button aria-label="Close" onClick={onClose}><X/></button></div>
      <div className="flex-1 p-5">{children}</div></div></div>
}

function Custom({thing,onClose,onAdd}:{thing:Item|Deal;onClose:()=>void;onAdd:(l:Pick,n:number)=>void}){
  const it=thing as Item,deal='options' in thing
  const fields:Field[]=deal?(thing as Deal).options:[...(it.tags.includes('Spicy')?[{key:'Spice',choices:['Mild','Medium','Hot']}]:[]),...(['Mains: Chicken, Meat & Fish','Indian Corner (Veg & Non-Veg)'].includes(it.category)?[{key:'Side',choices:['Chips','Ugali','Rice','Kachumbari']}]:[])]
  const [v,setV]=useState<Record<string,string>>(()=>Object.fromEntries(fields.map(f=>[f.key,f.choices?f.choices[0]:''])))
  const [note,setNote]=useState('')
  const [n,setN]=useState(1)
  const notes=[...Object.entries(v),['Note',note]].filter(e=>e[1]).map(e=>e.join(': ')).join(', ')
  return <Sheet title={thing.name} onClose={onClose}>
    <p className="mb-4 text-sm text-ink/70">{thing.description}</p>
    {fields.map(f=><div key={f.key} className="mb-4"><p className="mb-1 text-sm font-semibold">{f.key}</p>
      {f.choices?<div className="flex flex-wrap gap-2">{f.choices.map(c=><button key={c} onClick={()=>setV({...v,[f.key]:c})} className={`rounded-full border px-3 py-1 text-sm ${v[f.key]===c?'border-gold bg-gold font-semibold text-navy':'border-navy/30'}`}>{c}</button>)}</div>
      :<input value={v[f.key]} onChange={e=>setV({...v,[f.key]:e.target.value})} placeholder="For example: Happy birthday, Mum" className={inp}/>}</div>)}
    <textarea value={note} onChange={e=>setNote(e.target.value)} placeholder="Special instructions (optional)" className={inp+' mb-4'} rows={2}/>
    <div className="flex items-center gap-4"><div className="flex items-center gap-3"><button aria-label="Fewer" onClick={()=>setN(Math.max(1,n-1))}><Minus size={18}/></button>{n}<button aria-label="More" onClick={()=>setN(n+1)}><Plus size={18}/></button></div>
      <button className={btn+' flex-1'} onClick={()=>onAdd({id:thing.id,name:thing.name,price:thing.price,was:deal?(thing as Deal).was:thing.price,notes},n)}>Add to order, {kes(thing.price*n)}</button></div>
  </Sheet>
}

function MemberModal({onClose,onDone}:{onClose:()=>void;onDone:(m:Member)=>void}){
  const [no,setNo]=useState('')
  const [name,setName]=useState('')
  const [pin,setPin]=useState('')
  const [err,setErr]=useState('')
  const [busy,setBusy]=useState(false)
  const go=async()=>{
    setBusy(true);setErr('');let m:Member|null=null
    if(supabase){const r=await supabase.rpc('verify_member',{p_no:no.trim(),p_name:name.trim(),p_pin:pin});m=(r.data as Member[]|null)?.[0]||null}
    else if(no.trim()==='1682'&&name.trim().toLowerCase()==='andrew'&&pin==='1234')m={member_no:'1682',name:'Andrew',card_last4:'4417'}
    setBusy(false);if(m)onDone(m);else setErr('Those details do not match a member. Check the number, name and PIN.')
  }
  return <Sheet title="Member sign-in" onClose={onClose}>
    <button onClick={()=>{setNo('1682');setName('Andrew');setPin('1234')}} className="mb-4 w-full rounded-lg border border-dashed border-gold p-2 text-sm text-gold">Use Demo Member: #1682 - Andrew</button>
    <input value={no} onChange={e=>setNo(e.target.value)} placeholder="Member number" inputMode="numeric" className={inp+' mb-3'}/>
    <input value={name} onChange={e=>setName(e.target.value)} placeholder="Name" className={inp+' mb-3'}/>
    <input value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,4))} placeholder="4-digit PIN" inputMode="numeric" type="password" className={inp+' mb-3'}/>
    {err&&<p role="alert" className="mb-3 text-sm text-red-700">{err}</p>}
    <button disabled={busy||pin.length<4||!no||!name} onClick={go} className={btn+' w-full'}>{busy?'Checking...':'Verify and sign in'}</button>
  </Sheet>
}

function Concierge({menu,deals,onAdd,onClose}:{menu:Item[];deals:Deal[];onAdd:(r:Reply)=>void;onClose:()=>void}){
  const [msgs,setMsgs]=useState<{me?:boolean;text:string;r?:Reply}[]>([{text:"Tell me who is at the table and a budget, or ask about ingredients. I only use what is on the menu right now."}])
  const [t,setT]=useState('')
  const send=(x:string)=>{if(!x.trim())return;setMsgs(m=>[...m,{me:true,text:x},{text:'',r:ask(x,menu,deals)}]);setT('')}
  const tips=['We are 4 guys after a round, mix of chicken, bites and drinks under KES 5,000','Which dishes are mild for kids?','Any nut-free chicken options?']
  return <Sheet title="Table Concierge (AI)" onClose={onClose}>
    <div className="mb-4 space-y-3">{msgs.map((m,i)=><div key={i} className={`max-w-[90%] rounded-2xl px-4 py-2 text-sm ${m.me?'ml-auto bg-navy text-cream':'bg-ivory'}`}>{m.r?.text??m.text}
      {m.r?.add&&<button onClick={()=>onAdd(m.r)} className={btn+' mt-2 block'}>Add all to my order</button>}</div>)}</div>
    <div className="mb-3 flex flex-wrap gap-2">{tips.map(x=><button key={x} onClick={()=>send(x)} className="rounded-full border border-gold px-3 py-1 text-left text-xs">{x}</button>)}</div>
    <div className="flex gap-2"><input value={t} onChange={e=>setT(e.target.value)} onKeyDown={e=>e.key==='Enter'&&send(t)} placeholder="Ask the concierge" className={inp}/><button onClick={()=>send(t)} className={btn}>Send</button></div>
  </Sheet>
}
