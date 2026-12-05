import {NextResponse} from 'next/server'
export async function GET(req:Request){
  const p=new URL(req.url).searchParams,ref=p.get('reference'),amount=Number(p.get('amount')),sk=process.env.PAYSTACK_SECRET_KEY
  if(!ref||!sk) return NextResponse.json({ok:false},{status:400})
  const r=await fetch('https://api.paystack.co/transaction/verify/'+encodeURIComponent(ref),{headers:{Authorization:'Bearer '+sk}})
  const j=await r.json()
  return NextResponse.json({ok:j?.data?.status==='success'&&j.data.amount===amount*100})
}
