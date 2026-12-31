import type { User } from '@supabase/supabase-js'
import { auth } from './auth'

type Method = 'bank' | 'card'
type Result = {
  state:'ready'|'closed'|'paid'|'review'|'redirect'
  bank?:{ number:string, bank:string, name:string }
  testTransferNGN?:number
  cardPending?:boolean
  awaitingInvite?:boolean
  preparing?:boolean
  invite?:string
  url?:string
  error?:string
}
const el = <T extends HTMLElement = HTMLElement>(id:string)=>document.getElementById(id) as T
const show = (id:string,on:boolean)=>{ el(id).hidden=!on }
const text = (id:string,value:string)=>{ el(id).textContent=value }
const panels=['methods','transfer','pending','check','free','join','assistance']
const clear = ()=>panels.forEach(id=>show(id,false))
const links=document.querySelectorAll<HTMLAnchorElement>('.join')
const modal=el<HTMLDialogElement>('success')
const title=el('order-title')
const originalTitle=title.innerHTML
const amounts=document.querySelectorAll<HTMLElement>('.total strong, #transfer p strong')
const regularPrice=amounts[0].textContent!
function displayTransferPrice(testPrice?:number) {
  for (const amount of amounts) amount.textContent=testPrice ? '₦'+testPrice.toLocaleString('en-NG') : regularPrice
  show('card',!testPrice)
}
const opener=title.previousElementSibling!
const messages:Record<string,string>={
  session:'Sign in again to check your order.',
  bankOnly:'This test is for bank transfers only. Refresh to see the transfer details.',
  details:'We couldn’t start this payment. Try the other method or message Hamzzy’s team.',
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
    displayTransferPrice(current?.testTransferNGN)
    if (current?.testTransferNGN) text('pay-note','Live bank transfer test · 31 December only (Nigerian time).')
    show('transfer',!!current?.bank)
    show('bank',!current?.bank)
    show('card-total',!current?.bank && !current?.testTransferNGN)
    text('card-label',current?.cardPending?'Continue card payment':'Pay by card')
    text('bank-label','Pay by bank transfer')
    show('pending',pending())
    show('check',pending())
    text('check','Check payment')
    text('pending',current?.preparing?'We’re preparing your payment details. If this takes a while, contact support.':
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
    text('pay-note','')
    if (result.state==='closed') {
      text('payment-title','Payments aren’t open yet')
      text('pay-note','Your account is ready. You’ll be able to pay by bank transfer or card and join the class on Telegram.')
      show('free',true)
      return
    }
    show('assistance',true)
    if (result.state==='review') {
      text('payment-title','We received your payment')
      text('pay-note','The amount differs from the class price. Please contact us before sending any more money.')
      return
    }
    if (result.state==='paid') {
      document.title='My class | Hamzzy AI Academy'
      opener.textContent='Payment confirmed'
      title.innerHTML='My <em>class.</em>'
      document.querySelector<HTMLElement>('.total')!.hidden=true
      text('payment-title',result.invite?'Your class is ready':'Your place is saved')
      text('pay-note',result.invite?'Open the private class on Telegram. You can come back here anytime.':'Your payment is confirmed. Come back to My account for the Telegram link when the class opens. You won’t need to pay again.')
      if (result.invite) {
        for (const link of links) link.href=result.invite
        show('join',true)
        if (announce) modal.showModal()
      }
      return
    }
    text('payment-title',result.bank?'Your transfer details':'How would you like to pay?')
    if (result.awaitingInvite) text('pay-note','Book now. Your Telegram link will appear in My account when the class opens.')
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
    if (stopped || busy || current?.state==='paid') return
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
        body:JSON.stringify({action})})
      const result:Result=await response.json()
      if (stopped) return
      if (!response.ok || !result.state) throw Error(result.error)
      text('pay-error','')
      const manualCheck=action==='status' && !auto && pending()
      render(result)
      if (action==='bank' && result.bank) el('transfer').scrollIntoView({block:'nearest'})
      if (manualCheck && !result.preparing && pending()) {
        text('pending','Still waiting for confirmation. Please don’t pay twice.')
      }
    } catch (error) {
      if (stopped) return
      if (!current) text('payment-title','Couldn’t load your order')
      else if (current.state==='ready') updateMethods()
      text('pay-error',messages[(error as Error).message] || 'We couldn’t confirm your order. Check again before paying.')
      text('check','Check again')
      show('check',true)
      show('assistance',true)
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
    else if (pending()) {retries=0;void request('status',true)}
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
    displayTransferPrice()
    for (const link of links) link.removeAttribute('href')
    for (const id of ['number','holder','bank-name','pay-error','pay-note']) text(id,'')
    text('copy','Copy')
    el('methods').inert=false
    clear()
    current=undefined
    title.innerHTML=originalTitle
    opener.textContent='Checkout'
    document.querySelector<HTMLElement>('.total')!.hidden=false
  }
}
