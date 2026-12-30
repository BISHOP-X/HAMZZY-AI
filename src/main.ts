import { demos } from './course.js'
import { auth } from './auth'

function get<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error('Missing element ' + selector)
  return found
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)')
auth.onAuthStateChange((_event, session) => {
  document.querySelectorAll<HTMLAnchorElement>('a[href="/checkout/#signin"], a[data-account]').forEach(link=>{
    link.dataset.account = ''
    link.href = session ? '/checkout/' : '/checkout/#signin'
    link.textContent = session ? 'My account' : 'Sign in'
  })
})
const compare = get('.compare')
const wipe = get<HTMLInputElement>('#wipe')
const examples = {
  outfit: ['Hamzzy in a red shirt', 'Hamzzy in a gold shirt'],
  car: ['A white car', 'A red Ferrari'],
  weather: ['A sunny day', 'Snow falling in the same spot']
}
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-compare]')
let selected = 'outfit'
let cue: Animation | undefined

function updateWipe() {
  compare.style.setProperty('--split', wipe.value + '%')
  wipe.setAttribute('aria-valuetext', wipe.value+'% original, '+(100-wipe.valueAsNumber)+'% AI')
}
function demonstrate() {
  cue?.cancel()
  wipe.value = '50'
  updateWipe()
  if(reduce.matches) return
  // Animate both images in sync with the divider. A touch immediately takes over.
  cue = compare.animate([
    {'--split':'50%'}, {'--split':'76%'}, {'--split':'28%'}, {'--split':'50%'}
  ], { duration:1800, delay:250, easing:'ease-in-out' })
}
wipe.oninput = () => {cue?.cancel();updateWipe()}
wipe.onkeydown = () => cue?.cancel()
// Make the whole picture draggable, even when the touch starts off the handle.
function scrub(event: PointerEvent) {
  const box=wipe.getBoundingClientRect()
  wipe.value = String(Math.round(100*(event.clientX-box.left)/box.width))
  updateWipe()
}
wipe.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0) return
  event.preventDefault()
  cue?.cancel()
  wipe.setPointerCapture(event.pointerId)
  scrub(event)
}
wipe.onpointermove = event => {
  if(wipe.hasPointerCapture(event.pointerId)) scrub(event)
}
reduce.onchange = () => cue?.cancel()
demonstrate()

buttons.forEach(button=>button.onclick=async()=>{
  const key = button.dataset.compare as keyof typeof examples
  selected=key
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)))
  const pictures = ['before','after'].map((side,i)=>{
    const image = new Image()
    image.src = '/demos/'+key+'-'+side+'.webp'
    image.alt = examples[key][i]
    image.className=side
    return image
  })
  try {
    await Promise.all(pictures.map(img=>img.decode()))
  } catch {
    if(selected===key) {
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(get<HTMLImageElement>('.before').src.endsWith('/'+b.dataset.compare+'-before.webp'))))
    }
    return
  }
  if(selected!==key) return
  pictures.forEach(img=>get('.compare .'+img.className).replaceWith(img))
  wipe.setAttribute('aria-label','Compare before and after changing the '+key)
  demonstrate()
})

const viewer = get<HTMLDialogElement>('#viewer')
const nav = get<HTMLDialogElement>('#navigation')
const player = get<HTMLVideoElement>('.player')
const fallback = get<HTMLAnchorElement>('.fallback')
const other = get<HTMLButtonElement>('#other')

function show(dialog: HTMLDialogElement) {
  dialog.showModal()
}
document.querySelectorAll('dialog').forEach(dialog=>{
  dialog.querySelector<HTMLButtonElement>('.close')!.onclick = () => dialog.close()
  dialog.addEventListener('click',event=>{
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close()
  })
})
get('.hamburger').onclick = () => show(nav)
nav.querySelectorAll('a').forEach(link=>link.onclick = () => nav.close())

function playDemo(index: number) {
  const { id, title } = demos[index]
  const next = (index+1)%demos.length
  get('#video-name').textContent = title
  player.setAttribute('aria-label',title)
  player.poster = '/demos/'+id+'.webp'
  fallback.hidden = true
  fallback.href = '/demos/'+id+'.mp4'
  player.src = fallback.href
  const track = document.createElement('track')
  track.kind='captions'
  track.srclang='en'
  track.label='English'
  track.src='/demos/'+id+'.vtt'
  player.replaceChildren(track)
  if (!viewer.open) show(viewer)
  other.textContent = next ? 'Next video →' : '← First video'
  other.onclick = () => playDemo(next)
  player.play().catch(()=>{ /* The native controls remain available if autoplay is blocked. */ })
}
document.querySelectorAll<HTMLButtonElement>('[data-video]').forEach(button=>{
  button.onclick = () => playDemo(demos.findIndex(d=>d.id===button.dataset.video))
})
player.onerror = () => { if(viewer.open) fallback.hidden=false }
viewer.querySelector('.video-links a')!.addEventListener('click',()=>viewer.close())
viewer.onclose = () => {
  player.pause()
  player.removeAttribute('src')
  player.replaceChildren()
  player.load()
}
document.addEventListener('visibilitychange',()=>{ if(document.hidden) player.pause() })

const chapters = [...document.querySelectorAll<HTMLDetailsElement>('.chapter')]
function openLesson(number: number) {
  const lesson = document.getElementById('module-'+number)
  if (!lesson) return
  lesson.closest('details')!.open = true
  lesson.tabIndex = -1
  lesson.focus({preventScroll:true})
}
function handleLink() {
  if(location.hash.startsWith('#module-')) openLesson(Number(location.hash.slice(8)))
}
handleLink()
window.addEventListener('hashchange',handleLink)
const all = get('#expand-all')
function updateAll() {
  all.textContent = chapters.every(ch=>ch.open) ? 'Hide all lessons' : 'Show all lessons'
}
chapters.forEach(chapter=>chapter.addEventListener('toggle',updateAll))
all.onclick = () => {
  const open = chapters.some(ch=>!ch.open)
  chapters.forEach(ch=>ch.open = open)
  updateAll()
}

const dock = get('.dock')
const offer = get('.checkout')
const trailer = get('.hero-actions')
const dockObserver = new IntersectionObserver(()=>{
  const bounds = offer.getBoundingClientRect()
  const show = trailer.getBoundingClientRect().bottom <= 0 && (bounds.top >= innerHeight || bounds.bottom <= 0)
  dock.classList.toggle('visible',show)
  dock.inert = !show
})
dockObserver.observe(offer)
dockObserver.observe(trailer)
dockObserver.observe(get('#curriculum'))

const reveal = new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries) {
    if(!isIntersecting) continue
    reveal.unobserve(target)
    if(!reduce.matches) target.animate([{opacity:.3,transform:'translateY(22px)'},{opacity:1,transform:'none'}],{duration:600,easing:'cubic-bezier(.2,.76,.24,1)'})
  }
},{threshold:.1})
document.querySelectorAll('.reveal').forEach(el=>reveal.observe(el))
