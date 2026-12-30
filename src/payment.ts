import type { User } from '@supabase/supabase-js'
import { auth } from './auth'
import { price } from './course.js'

type Method = 'bank' | 'card'
type Result = {
  state:'ready'|'closed'|'paid'|'review'|'redirect'
  bank?:{ number:string, bank:string, name:string }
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
const field = (id:string)=>el<HTMLInputElement>(id)
const panels=['methods','payer','transfer','resume','pending','check','free','join','assistance']
const clear = ()=>panels.forEach(id=>show(id,false))
const links=document.querySelectorAll<HTMLAnchorElement>('.join')
const modal=el<HTMLDialogElement>('success')
const form=el<HTMLFormElement>('payer')
const title=el('order-title')
const originalTitle=title.innerHTML
const opener=title.previousElementSibling!
const messages:Record<string,string>={
  session:'Sign in again to check your order.',
  details:'Check your first name, last name and Nigerian phone number. If these are correct, contact support.',
  preparing:'Your payment details are being prepared. Check again shortly.'
}

export function startCheckout(user:User) {
  let method:Method='bank'
  let current:Result|undefined
  let stopped=false, busy=false
  let timer:number|undefined
  let retries=0
  const abort=new AbortController()
  const returning=new URLSearchParams(location.search).get('return')==='card'
  let announce=returning
  if (returning) history.replaceState(null,'',location.pathname)
  const metadata=user.user_metadata??{}
  const source=String(metadata.full_name || metadata.name || user.email?.split(/[+@]/)[0] || '')
  const names=source.replace(/[^\p{L}\p{M}'’-]+/gu,' ').trim().split(/\s+/)
  field('first').value=names.shift() || ''
  field('last').value=names.join(' ')
  field('phone').value=''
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
  function choose(next:Method) {
    method=next
    for (const option of ['bank','card']) el(option).setAttribute('aria-pressed',String(next===option))
    const transfer=next==='bank' && !!current?.bank
    const resume=next==='card' && !!current?.cardPending
    show('transfer',transfer)
    show('card-total',next==='card')
    show('resume',resume)
    show('payer',!transfer && !resume)
    text('pay',next==='bank'?'Get my account number':'Pay '+price+' by card ↗')
    show('pending',pending())
    show('check',pending())
    text('check','Check payment')
    text('pending',current?.preparing?'We’re preparing your payment details. If this takes a while, contact support.':
      'Waiting for confirmation. If you’ve paid, don’t pay again.')
  }
  function render(result:Result) {
    if (result.state==='redirect') {
      if (!result.url || new URL(result.url).origin!=='https://pocketfi.ng') throw Error()
      location.assign(result.url)
      return
    }
    const initial=!current
    if (initial && (returning || (result.cardPending && !result.bank))) method='card'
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
    text('payment-title','How would you like to pay?')
    if (result.awaitingInvite) text('pay-note','You’re booking a place in advance. The Telegram link isn’t available yet. It will appear in My account when the class opens.')
    if (result.bank) {
      text('number',result.bank.number)
      text('bank-name',result.bank.bank)
      text('holder',result.bank.name)
    }
    announce=true
    show('methods',true)
    choose(method)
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
        text('pay','One moment…')
      }
    }
    try {
      const {data:{session}}=await auth.getSession()
      if (stopped || session?.user.id!==user.id) return
      const body=action==='status'?{action}:{action,first:field('first').value,last:field('last').value,phone:field('phone').value}
      const response=await fetch('/api/checkout',{method:'POST',cache:'no-store',signal:abort.signal,
        headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify(body)})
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
      else if (current.state==='ready') choose(method)
      text('pay-error',messages[(error as Error).message] || 'We couldn’t confirm your order. Check again before paying.')
      text('check','Check again')
      show('check',true)
      show('assistance',true)
    } finally {
      busy=false
      if (!stopped) {
        el('methods').inert=false
        schedule()
      }
    }
  }
  form.onsubmit=e=>{ e.preventDefault(); void request(method) }
  for (const item of ['bank','card'] as const) el(item).onclick=()=>{text('pay-error','');choose(item)}
  el('check').onclick=()=>void request('status')
  el('resume').onclick=()=>void request('card')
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
    for (const link of links) link.removeAttribute('href')
    for (const id of ['number','holder','bank-name','pay-error','pay-note']) text(id,'')
    text('copy','Copy')
    el('methods').inert=false
    form.reset()
    clear()
    current=undefined
    title.innerHTML=originalTitle
    opener.textContent='Checkout'
    document.querySelector<HTMLElement>('.total')!.hidden=false
  }
}
