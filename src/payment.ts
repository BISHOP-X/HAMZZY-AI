import type { User } from '@supabase/supabase-js'
import { auth } from './auth'

type Method = 'bank' | 'card'
type Wallet = { deposited:number, spent:number, balance:number, due:number }
type Result = {
  state:'ready'|'closed'|'paid'|'redirect'
  wallet?:Wallet
  staleCard?:boolean
  cardCheckFailed?:boolean
  bank?:{ number:string, bank:string, name:string }
  cardPending?:boolean
  awaitingInvite?:boolean
  preparing?:boolean
  invite?:string
  classNote?:string
  url?:string
  error?:string
}
const el = <T extends HTMLElement = HTMLElement>(id:string)=>document.getElementById(id) as T
const show = (id:string,on:boolean)=>{ el(id).hidden=!on }
const text = (id:string,value:string)=>{ el(id).textContent=value }
const naira=(kobo:number)=>'₦'+(kobo/100).toLocaleString('en-NG',{minimumFractionDigits:kobo%100?2:0,maximumFractionDigits:2})
function renderWallet(wallet?:Wallet) {
  show('price-row',!wallet)
  show('wallet',!!wallet)
  const progress=el<HTMLProgressElement>('funded')
  if (!wallet) {
    progress.value=0
    for (const id of ['wallet-balance','deposited','course-amount','due','wallet-note','send-amount','card-total']) text(id,'')
    return
  }
  const {deposited,spent,balance,due}=wallet
  text('wallet-balance',naira(balance))
  text('deposited',naira(deposited))
  text('course-label',spent?'Paid for class':'Class price')
  text('course-amount',naira(spent || balance+due))
  text('due',naira(due))
  show('due-row',!spent)
  progress.max=spent || balance+due
  progress.value=spent || balance
  text('wallet-note',spent
    ? balance?'Your class is paid for. The extra money stays in your wallet.':''
    :'Your wallet pays for the class automatically when you reach '+naira(balance+due)+'. Any extra stays in your wallet.')
}
const panels=['methods','transfer','pending','check','free','join']
const clear = ()=>panels.forEach(id=>show(id,false))
const links=document.querySelectorAll<HTMLAnchorElement>('.join')
const modal=el<HTMLDialogElement>('success')
const title=el('order-title')
const originalTitle=title.innerHTML
const opener=title.previousElementSibling!
const messages:Record<string,string>={
  session:'Sign in again to check your order.',
  details:'We couldn’t start this payment. Try the other payment method.',
  preparing:'Your payment details are being prepared. Check again shortly.'
}

export function startCheckout(user:User) {
  let current:Result|undefined
  let stopped=false, busy=false
  let timer:number|undefined
  let retries=0
  const abort=new AbortController()
  const returning=new URLSearchParams(location.search).get('return')==='card'
  let announce=returning
  if (returning) history.replaceState(null,'',location.pathname)
  clear()
  text('pay-note','')
  text('pay-error','')
  text('payment-title','Checking your order…')
  const pending=()=>Boolean(current?.bank || current?.cardPending || current?.preparing)
  function schedule() {
    clearTimeout(timer)
    if (current?.state!=='ready' || !pending() || document.hidden || retries>=36 || stopped) return
    timer=window.setTimeout(()=>{retries++;void request('status',true)},retries<10?7500:20000)
  }
  function updateMethods() {
    const due=current?.wallet?.due
    const blocked=!!(current?.staleCard || current?.cardCheckFailed)
    show('card',!blocked)
    show('transfer',!!current?.bank)
    show('bank',!current?.bank)
    show('card-total',!current?.bank && !blocked)
    if (due) {
      text('send-amount',naira(due))
      text('card-total','Only approve '+naira(due)+' at checkout.')
    }
    text('card-label',(current?.cardPending?'Continue card payment':'Pay by card')+(due?' · '+naira(due):''))
    text('bank-label','Pay by bank transfer')
    show('pending',pending())
    show('check',pending())
    text('check','Check payment')
    text('pending',current?.cardCheckFailed?'We couldn’t check your card payment. If you paid, check again before sending more.':
      current?.staleCard?'Your balance changed. Don’t use the old card link. If you haven’t paid by card, transfer only the amount left.':
      current?.preparing?'We’re preparing your payment details. Please check again shortly.':
      current?.wallet?.deposited?'If you just sent money, wait for your balance to update before paying again.':
      'Waiting for confirmation. If you’ve paid, don’t pay again.')
  }
  function render(result:Result) {
    if (result.state==='redirect') {
      if (!result.url || !['https://pocketfi.ng','https://www.pocketfi.ng'].includes(new URL(result.url).origin)) throw Error()
      location.assign(result.url)
      return
    }
    const initial=!current
    if (initial || result.state!=='ready') clear()
    current=result
    renderWallet(result.wallet)
    text('pay-note','')
    if (result.state==='closed') {
      text('payment-title','Payments aren’t open yet')
      text('pay-note','Your account is ready. You can watch the free videos for now.')
      show('free',true)
      return
    }
    if (result.state==='paid') {
      document.title='My class | Hamzzy AI Academy'
      opener.textContent='Payment confirmed'
      title.innerHTML='My <em>class.</em>'
      show('price-row',false)
      text('payment-title',result.invite?'Your class is ready':'Class access')
      text('pay-note',result.classNote || 'Your payment is confirmed.')
      if (result.invite) {
        text('success-note',result.classNote || 'Use the link below to join your class.')
        for (const link of links) link.href=result.invite
        show('join',true)
        if (announce && !modal.open) modal.showModal()
      }
      announce=false
      return
    }
    text('payment-title',result.bank?'Your transfer details':'How would you like to pay?')
    if (result.awaitingInvite) text('pay-note','Lessons aren’t available yet.')
    if (result.bank) {
      text('number',result.bank.number)
      text('bank-name',result.bank.bank)
      text('holder',result.bank.name)
    }
    announce=true
    show('methods',true)
    updateMethods()
  }
  async function request(action:Method|'status',auto=false) {
    if (stopped || busy || (current?.state==='paid' && action!=='status')) return
    clearTimeout(timer)
    busy=true
    if (!auto) {
      retries=0
      text('pay-error','')
      if (action==='status') text('check','Checking…')
      else {
        el('methods').inert=true
        el(action).setAttribute('aria-busy','true')
        text(action+'-label',action==='bank'?'Getting account number…':'Opening card payment…')
      }
    }
    try {
      const {data:{session}}=await auth.getSession()
      if (stopped || session?.user.id!==user.id) return
      const response=await fetch('/api/checkout',{method:'POST',cache:'no-store',signal:abort.signal,
        headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({action,expectedKobo:current?.wallet?.due})})
      const result:Result=await response.json()
      if (stopped) return
      if (!response.ok || !result.state) throw Error(result.error)
      text('pay-error','')
      const manualCheck=action==='status' && !auto && pending()
      const unchanged=current?.wallet?.deposited===result.wallet?.deposited
      render(result)
      if (action==='bank' && result.bank) el('transfer').scrollIntoView({block:'nearest'})
      if (manualCheck && unchanged && !result.preparing && !result.staleCard && !result.cardCheckFailed && pending()) {
        text('pending','Still waiting for confirmation. Please don’t pay twice.')
      }
    } catch (error) {
      if (stopped) return
      if (current?.state==='paid' && auto) return
      if (!current) text('payment-title','Couldn’t load your order')
      else if (current.state==='ready') updateMethods()
      text('pay-error',messages[(error as Error).message] || 'We couldn’t confirm your order. Check again before paying.')
      text('check','Check again')
      show('check',true)
    } finally {
      busy=false
      if (!stopped) {
        if (action!=='status') el(action).removeAttribute('aria-busy')
        el('methods').inert=false
        schedule()
      }
    }
  }
  for (const item of ['bank','card'] as const) {
    el(item).removeAttribute('aria-busy')
    el(item).onclick=()=>void request(item)
  }
  el('check').onclick=()=>void request('status')
  el('later').onclick=()=>modal.close()
  el('copy').onclick=async()=>{
    if (!current?.bank) return
    try {
      await navigator.clipboard.writeText(current.bank.number)
      if (stopped) return
      text('copy','Copied')
      window.setTimeout(()=>{if (!stopped) text('copy','Copy')},2000)
    } catch { if (!stopped) text('pay-error','Press and hold the account number to copy it.') }
  }
  const visible=()=>{
    if (document.hidden) clearTimeout(timer)
    else if (pending() || current?.state==='paid') {retries=0;void request('status',true)}
  }
  document.addEventListener('visibilitychange',visible)
  // Leave the auth callback before reading a session or making network calls.
  timer=window.setTimeout(()=>void request('status'),0)
  return ()=>{
    stopped=true
    abort.abort()
    clearTimeout(timer)
    document.removeEventListener('visibilitychange',visible)
    modal.close()
    for (const link of links) link.removeAttribute('href')
    for (const id of ['number','holder','bank-name','pay-error','pay-note','success-note']) text(id,'')
    text('copy','Copy')
    el('methods').inert=false
    clear()
    current=undefined
    title.innerHTML=originalTitle
    opener.textContent='Checkout'
    renderWallet()
    show('card',true)
  }
}
