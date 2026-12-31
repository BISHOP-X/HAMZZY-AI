import { createHmac, timingSafeEqual } from 'node:crypto'
import { coursePriceNGN } from '../src/course.js'
import { authenticate, ledger } from './ledger.js'

const returnUrl = 'https://hamzzyacademy.com/checkout/?return=card'
const respond = (data,status=200)=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'
}})
const problem = (status,code)=>respond({error:code},status)
const unavailable = ()=>problem(503,'unavailable')
const validText = v=>typeof v==='string' && v.trim().length>0 && v.length<=200 && !/[\x00-\x1f\x7f]/.test(v)
const numberOK = v=>typeof v==='string' && /^\d{10}$/.test(v)
const inviteOK = v=>/^https:\/\/t\.me\/(?:\+|joinchat\/)[\w-]{8,128}$/.test(v)
const currencyOK = v=>v==null || v==='NGN'
const success = v=>typeof v==='string' && ['success','successful','completed','paid'].includes(v.toLowerCase())

function kobo(value) {
  if (!['string','number'].includes(typeof value)) return null
  const parts = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(value))
  return parts ? Number(parts[1])*100 + Number((parts[2]||'').padEnd(2,'0')) : null
}
function details(email,phone) {
  // Only a display label. Neither the label nor the shared contact identifies an order.
  const local=email.split('@')[0].split('+')[0]
  const parts=local.normalize('NFKD').replace(/\p{M}/gu,'').split(/[^a-z0-9]+/i).filter(Boolean)
  const first_name=parts.shift() || 'User'
  const last_name=parts.join(' ') || 'User'
  if (typeof phone!=='string' || !/^0[789]\d{9}$/.test(phone)) return null
  return {first_name,last_name,phone,email}
}

async function send(token,route,body) {
  const response = await fetch('https://api.pocketfi.ng/api/v1/'+route,{
    method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},
    redirect:'error',signal:AbortSignal.timeout(route==='checkout/confirm'?10000:25000),body:JSON.stringify(body)
  })
  if (response.status===422) return {invalid:true}
  if (!response.ok) throw Error('Payment service unavailable')
  return response.json()
}

function validLink(link,id) {
  if (!validText(id) || !/^[A-Za-z0-9_|-]+$/.test(id) || !validText(link)) return false
  try {
    const url=new URL(link)
    return ['https://pocketfi.ng','https://www.pocketfi.ng'].includes(url.origin) &&
      !url.username && !url.password && !url.search && !url.hash &&
      decodeURIComponent(url.pathname)==='/checkout/'+id
  } catch { return false }
}

async function record(db,student,reference,channel,amount,details) {
  // The receipt triggers apply the gross credit and one course debit in the same transaction.
  const receipt=await db.record({student,reference,channel,kobo:amount})
  const fee=kobo(details.fee)
  const net=kobo(details.settlement_amount)
  // Report only the settlement arithmetic, without references or customer details.
  console.info('Payment confirmed', {channel, feeKobo:fee, netKobo:net,
    deductedFromGross:fee!=null && net!=null ? amount===fee+net : null})
  return receipt
}

async function confirmCard(db,order,config,post) {
  const {student,card_id}=order
  if (!card_id || !config.token || !await db.check(student,card_id)) return
  const data = await post(config.token,'checkout/confirm',{payment_id:card_id})
  if (data.payment_id!==card_id || !currencyOK(data.currency) ||
    (data.business_id!=null && String(data.business_id)!==config.business)) throw Error('Invalid confirmation')
  if (success(data.status)) {
    const amount=kobo(data.amount)
    if (!amount || data.refunded || data.reversed) throw Error('Invalid confirmation')
    await record(db,student,card_id,'card',amount,data)
  } else if (!['expired','failed','cancelled'].includes(data.status)) {
    return
  }
  await db.save(student,{card_started:null,card_id:null,card_link:null,card_kobo:null,checked_at:null},{card_id:'eq.'+card_id})
}

function walletFor(order) {
  const {deposited_kobo:deposited,paid_kobo:spent}=order
  if (!Number.isSafeInteger(deposited) || !Number.isSafeInteger(spent) ||
      spent<0 || deposited<spent || (!spent && deposited>=coursePriceNGN*100)) throw Error('Wallet unavailable')
  return {deposited,spent,balance:deposited-spent,due:spent?0:coursePriceNGN*100-deposited}
}

function access(wallet,invite) {
  if (!inviteOK(invite)) return respond({
    state:'paid',wallet,
    classNote:'Your private Telegram class isn’t open yet. Check My account later for access. You won’t need to pay again.'
  })
  return respond({
    state:'paid',wallet,invite,
    classNote:'Join your private Telegram class below. Please keep the link to yourself. You can return here through My account.'
  })
}

export function configuration(env=process.env) {
  return {business:env.POCKETFI_BUSINESS_ID,token:env.POCKETFI_API_TOKEN,secret:env.POCKETFI_SECRET,
    invite:env.CLASS_INVITE,open:env.PAYMENTS_ENABLED==='true',
    advance:env.PAYMENTS_ENABLED==='advance',key:env.ACADEMY_LEDGER_KEY,
    contact:env.CHECKOUT_CONTACT_PHONE?.trim()}
}

export async function checkout(req,config=configuration(),db=ledger(config.key),auth=authenticate,post=send) {
  if (req.method!=='POST') return problem(405,'method')
  try {
    if (!req.headers.get('content-type')?.startsWith('application/json') ||
      Number(req.headers.get('content-length'))>4096) return problem(400,'input')
    const user=await auth(req)
    if (!user) return problem(401,'session')
    const body=await req.json().catch(()=>null)
    const action=body?.action
    if (!['status','bank','card'].includes(action)) return problem(400,'input')
    const student=user.id
    const {business,token,secret,invite}=config
    const ready=inviteOK(invite)
    const enabled=Boolean(((config.open && ready) || (config.advance && (!invite || ready))) && business && secret && token)
    if (!config.key) return enabled ? unavailable() : respond({state:'closed'})
    let order=await db.find(student)
    let cardCheckFailed=false
    if (order?.card_id) {
      // A pending card must never hide an already confirmed transfer.
      try { await confirmCard(db,order,config,post) } catch { cardCheckFailed=true }
      order=await db.find(student)
    }
    if (!enabled && !order) return respond({state:'closed'})
    order ??= await db.open(student)
    const status = ()=>{
      const wallet=walletFor(order)
      if (wallet.spent) return access(wallet,invite)
      if (!enabled) return respond({state:'closed',wallet})
      return respond({
        state:'ready',wallet,awaitingInvite:!ready,
        bank:order.bank_number ? {number:order.bank_number,name:order.holder,bank:order.bank_name} : null,
        cardPending:Boolean(order.card_id),
        staleCard:Boolean(order.card_id && order.card_kobo!==wallet.due),
        cardCheckFailed,
        preparing:Boolean((order.bank_started && !order.bank_number) || (order.card_started && !order.card_id))
      })
    }
    const quoted=walletFor(order)
    if (quoted.spent || !enabled) return status()
    if (action==='status' || (action==='bank' && order.bank_number)) return status()
    if (action==='card' && (cardCheckFailed || (body.expectedKobo ?? coursePriceNGN*100)!==quoted.due)) return status()
    if (action==='card' && order.card_id) {
      if (order.card_kobo!==quoted.due) return status()
      if (!validLink(order.card_link,order.card_id)) return unavailable()
      return respond({state:'redirect',url:order.card_link})
    }
    const common=details(user.email,config.contact)
    if (!common) return unavailable()
    const claimed=await db.claim(student,action)
    if (!claimed) {
      order=await db.find(student)
      return status()
    }
    const bank=action==='bank'
    if (!bank && walletFor(claimed).due!==quoted.due) {
      order=await db.save(student,{card_started:null})
      return status()
    }
    const amount=String(Math.floor(quoted.due/100))+(quoted.due%100?'.'+String(quoted.due%100).padStart(2,'0'):'')
    const result=bank ?
      await post(token,'virtual-accounts/create',{...common,businessId:business,bank:'paga'}) :
      await post(token,'checkout/request',{...common,business_id:business,amount,redirect_link:returnUrl})
    if (result.invalid || result.status===false || result.status==='error') {
      await db.save(student,{[action+'_started']:null})
      return problem(422,'details')
    }
    if (bank) {
      const info=result.banks?.[0]
      if (result.status!==true || String(result.businessId)!==business || !numberOK(info?.accountNumber)
        || !validText(info.accountName) || !validText(info.bankName)) return unavailable()
      order=await db.save(student,{bank_number:info.accountNumber,holder:info.accountName,bank_name:info.bankName})
      if (!order) return unavailable()
      return status()
    }
    if (result.status!=='success'||!validLink(result.payment_link,result.payment_id)) return unavailable()
    order=await db.save(student,{card_id:result.payment_id,card_link:result.payment_link,card_kobo:quoted.due})
    if (!order) return unavailable()
    if (walletFor(order).due!==quoted.due) return status()
    return respond({state:'redirect',url:result.payment_link})
  } catch { return unavailable() }
}

export async function webhook(req,config=configuration(),db=ledger(config.key)) {
  if (req.method==='GET') return respond({status:'ok'})
  if (req.method!=='POST') return problem(405,'method')
  if (!config.secret || !config.business || !config.key) return unavailable()
  const signature=['pocketfi_signature','http_pocketfi_signature','x-pocketfi-signature','pocketfi-signature','x-webhook-signature','x-signature','signature']
    .map(k=>req.headers.get(k)).find(Boolean)
  if (!/^[a-f0-9]{128}$/i.test(signature)) return problem(401,'signature')
  try {
    const mac=createHmac('sha512',config.secret)
    let size=0
    const chunks=[]
    if (!req.body) return problem(400,'empty')
    for await (const chunk of req.body) {
      size+=chunk.length
      if (size>65536) return problem(413,'size')
      mac.update(chunk)
      chunks.push(chunk)
    }
    if (!timingSafeEqual(mac.digest(),Buffer.from(signature,'hex'))) return problem(401,'signature')
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    const {transaction,order,account_number:account}=data
    if (String(data.customer?.businessId)!==config.business) return problem(403,'business')
    // The documented successful bank receipt has no status. Never accept a negative or unknown event.
    if ([data,transaction,order].some(item=>(item?.status!=null && !success(item.status)) ||
      !currencyOK(item?.currency) || item?.reversed || item?.refunded) ||
      (data.event!=null && !['payment.success','transaction.success','payment.completed'].includes(data.event)))
      return respond({status:'ignored'})
    const amount=kobo(order?.amount)
    if (!amount || !validText(transaction?.reference) || !numberOK(account)) return problem(400,'receipt')
    const student=(await db.byNumber(account))?.student
    if (!student) return unavailable()
    await record(db,student,transaction.reference,'bank',amount,order)
    return respond({status:'ok'})
  } catch (err) { return err instanceof SyntaxError ? problem(400,'json') : unavailable() }
}
