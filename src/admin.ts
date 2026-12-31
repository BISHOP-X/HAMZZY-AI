import { auth, readReport } from './auth'

type Overview = {
  users:number,paid:number,partial:number,unpaid:number,tests:number,joined:number,joinedToday:number,
  deposits:number,sales:number,revenue:number,wallets:number,outstanding:number,
  since:string|null,until:string,series:[string,number][]
}
type Student={email:string,joined:string,spent:number,deposited:number,status:string,purchased:string|null}
type Receipt={email:string,received:string,channel:string,kobo:number,reference:string,test:boolean}
type Records={total:number,rows:(Student|Receipt)[]}
const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const report=el('report'), ui=el('ui'), status=el('status'), pages=el('pages')
const period=el<HTMLSelectElement>('period'),category=el<HTMLSelectElement>('category'),search=el<HTMLInputElement>('search')
const prev=el<HTMLButtonElement>('prev'),next=el<HTMLButtonElement>('next')
const tabs=document.querySelectorAll<HTMLButtonElement>('[data-view]')
const labels:Record<string,string>={all:'All students',paid:'Paid',partial:'Part paid',unpaid:'Unpaid',test:'Test',bank:'Bank transfer',card:'Card'}
const money=(k:number)=>'₦'+(k/100).toLocaleString('en-NG',{minimumFractionDigits:k%100?2:0,maximumFractionDigits:2})
const number=(n:number)=>n.toLocaleString('en-NG')
const time=(s:string)=>new Date(s).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Lagos'})
function node(tag:string,cls='',text=''){
  const element=document.createElement(tag)
  element.className=cls
  element.textContent=text
  return element
}
function pair(label:string,value:string,cls=''){
  const item=node('div',cls)
  item.append(node('span','',label),node('strong','',value))
  return item
}
function chart(r:Overview){
  const plot=node('div','plot')
  if(!r.sales){
    plot.append(node('p','','No course sales in this period.'))
    return plot
  }
  const values=new Map(r.series)
  const first=Date.parse(r.since||r.series[0][0]),last=Date.parse(r.until)
  const days=(last-first)/86400000+1, step=Math.max(1,Math.ceil(days/31))
  const groups:{label:string,value:number}[]=[]
  const day=(t:number)=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})
  for(let date=first;date<=last;date+=86400000*step){
    const end=Math.min(last,date+(step-1)*86400000)
    let value=0
    for(let t=date;t<=end;t+=86400000) value+=values.get(new Date(t).toISOString().slice(0,10))||0
    groups.push({label:day(date)+(date===end?'':' – '+day(end)),value})
  }
  const bars=node('div','bars')
  const peak=Math.max(1,...groups.map(g=>g.value))
  const caption=node('p','caption')
  for(const group of groups){
    const button=document.createElement('button')
    const label=group.label+' · '+money(group.value)
    button.setAttribute('aria-label',label)
    const bar=node('span')
    bar.style.height=Math.max(3,group.value/peak*100)+'%'
    button.append(bar)
    const highlight=()=>{
      bars.querySelector('.active')?.classList.remove('active')
      button.classList.add('active')
      caption.textContent=label
    }
    button.onclick=button.onfocus=button.onmouseenter=highlight
    bars.append(button)
    if(group.value) highlight()
  }
  plot.append(bars,caption)
  return plot
}
function overview(r:Overview){
  const top=node('div','summary')
  const revenue=node('section','revenue')
  revenue.append(pair('Course revenue',money(r.revenue),'headline'),
    node('p','sales',number(r.sales)+(r.sales===1?' course sold':' courses sold')+' · Excludes test purchases'),chart(r))
  const activity=node('div','activity')
  activity.append(pair('New sign-ups',number(r.joined)),pair('All deposits',money(r.deposits)),
    node('small','','Deposits include part payments, tests and extra funds.'))
  top.append(revenue,activity)
  const all=node('section','all')
  const heading=node('div','heading')
  heading.append(node('h2','','All students'),node('span','today','+'+number(r.joinedToday)+' today'))
  const metrics=node('div','metrics')
  const conversion=r.users>r.tests?(100*r.paid/(r.users-r.tests)).toLocaleString('en-NG',{maximumFractionDigits:1}):'0'
  metrics.append(pair('Accounts',number(r.users)),pair('Fully paid',number(r.paid)),pair('Part paid',number(r.partial)),pair('Unpaid',number(r.unpaid)))
  const detail=node('div','detail')
  detail.append(pair('Wallet balances',money(r.wallets)),pair('Left on part payments',money(r.outstanding)),
    pair('Paid conversion',conversion+'%'),pair('Test purchases',number(r.tests)))
  all.append(heading,metrics,detail,node('small','','All-time counts. Test purchases are separate from fully paid students and conversion.'))
  report.replaceChildren(top,all)
}
function list(r:Records){
  const head=node('div','heading')
  head.append(node('h2','',number(r.total)+(r.total===1?' result':' results')),node('span','',section==='students'?'By sign-up date':'By payment date'))
  const rows=node('div','rows')
  for(const row of r.rows){
    const item=node('article')
    const who=node('div','who')
    who.append(node('strong','',row.email),node('span','','joined' in row?'Joined '+time(row.joined):time(row.received)))
    if('joined' in row){
      const amounts=node('div','amounts')
      amounts.append(pair('Deposited',money(row.deposited)),pair('Wallet',money(row.deposited-row.spent)))
      if(row.purchased) who.append(node('span','','Purchased '+time(row.purchased)))
      item.append(who,node('span','badge '+row.status,labels[row.status]),amounts)
    }else{
      who.append(node('span','reference',row.reference))
      item.append(who,node('strong','amount',money(row.kobo)),node('span','badge',labels[row.channel]+(row.test?' · Test':'')))
    }
    rows.append(item)
  }
  report.replaceChildren(head,rows)
  if(!r.total) rows.append(node('p','empty','No matching records.'))
  prev.disabled=page===0
  next.disabled=(page+1)*25>=r.total
  pages.hidden=r.total<=25
  el('page').textContent=(page+1)+' / '+Math.ceil(r.total/25)
}
let section='overview', page=0, debounce:number|undefined, request:AbortController|undefined
function clear(){
  request?.abort()
  window.clearTimeout(debounce)
  report.replaceChildren()
  pages.hidden=true
  el('retry').hidden=true
  status.textContent=''
}
function leave(){
  clear()
  search.value=''
  ui.hidden=true
  location.replace('/checkout/#signin')
}
async function refresh(){
  clear()
  const controller=new AbortController()
  request=controller
  status.textContent='Loading…'
  try {
    const result=await readReport({section,period:period.value,search_term:search.value.trim(),category:category.value||'all',page_no:page},controller.signal)
    if(controller.signal.aborted) return
    if(section==='overview') overview(result)
    else list(result)
    ui.hidden=false
    status.textContent=''
    el('local-time').textContent='Updated '+new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Lagos'})+' WAT'
  } catch(error) {
    if(controller.signal.aborted) return
    const code=(error as {code?:string}).code
    if(code==='42501'||code==='PGRST301') return leave()
    status.textContent='Couldn’t load the report. Check your connection and try again.'
    el('retry').hidden=false
  }
}
function reset(){page=0;void refresh()}
for(const button of tabs) button.onclick=()=>{
  const target=button.dataset.view!
  if(section===target) return
  section=target
  for(const tab of tabs) tab.setAttribute('aria-pressed',String(tab===button))
  search.value=''
  search.hidden=category.hidden=section==='overview'
  period.value='all'
  const students=section==='students'
  search.placeholder=students?'Search by email':'Email or payment reference'
  category.replaceChildren(new Option(students?'All students':'All methods','all'))
  for(const key of students?['paid','partial','unpaid','test']:['bank','card']) category.add(new Option(labels[key],key))
  reset()
}
period.onchange=category.onchange=reset
search.oninput=()=>{clear();debounce=window.setTimeout(reset,300)}
prev.onclick=()=>{page--;void refresh();window.scrollTo(0,0)}
next.onclick=()=>{page++;void refresh();window.scrollTo(0,0)}
el('refresh').onclick=el('retry').onclick=()=>void refresh()
let user=''
auth.onAuthStateChange((event,session)=>{
  if(!session || (user && user!==session.user.id)) return leave()
  if(!user||event==='TOKEN_REFRESHED'){
    user=session.user.id
    setTimeout(()=>void refresh(),0)
  }
})
window.addEventListener('pagehide',()=>{clear();search.value='';ui.hidden=true})
window.addEventListener('pageshow',e=>{if(e.persisted) location.reload()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden && user) void refresh()})
