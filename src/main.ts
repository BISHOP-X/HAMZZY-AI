import { projects } from './course.js'

function get<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector)
  if (!found) throw new Error('Missing element ' + selector)
  return found
}

const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const mobile = matchMedia('(max-width: 759px)')
const hero = get('.hero')
const picture = get('picture')
const image = get<HTMLImageElement>('picture img')
const source = get<HTMLSourceElement>('picture source')
const portrait = source.srcset
const motion = get('.motion')
let paused = false
let scene = 0

function syncMotion() {
  const stop = paused || reduce.matches
  hero.classList.toggle('paused',stop || document.hidden || !!document.querySelector('dialog[open]'))
  motion.setAttribute('aria-label',stop ? 'Play motion' : 'Pause motion')
}
motion.onclick = () => { paused = !paused; syncMotion() }
reduce.onchange = syncMotion
document.addEventListener('visibilitychange',syncMotion)
syncMotion()

let selection = 0
async function changeScene(direction: number) {
  const attempt = ++selection
  const total = projects.length+1
  const next = mobile.matches ? 0 : (scene + direction + total)%total
  const url = next ? '/art/'+projects[next-1].art+'.webp' : '/art/concert.webp'
  if (next || !mobile.matches) {
    const loader = new Image()
    loader.src = url
    try { await loader.decode() } catch { return }
  }
  if (attempt !== selection) return
  scene = next
  source.srcset = next ? '' : portrait
  image.src = url
  hero.classList.toggle('alternate',!!scene)
  get('.position').textContent = '0'+(next+1)
  get('.meter i').style.width = ((next+1)/total)*100+'%'
  if (!reduce.matches) picture.animate([{opacity:.2,transform:'scale(1.055)'},{opacity:1,transform:'scale(1)'}],{duration:700,easing:'ease-out'})
  syncMotion()
}
get('.film-controls .next').onclick = () => changeScene(1)
get('.film-controls .prev').onclick = () => changeScene(-1)
mobile.onchange = () => { if(mobile.matches) changeScene(0) }

const viewer = get<HTMLDialogElement>('#viewer')
const nav = get<HTMLDialogElement>('#navigation')
const project = get<HTMLDialogElement>('#project-view')
const player = get('.player')

function show(dialog: HTMLDialogElement) {
  dialog.showModal()
  syncMotion()
}
document.querySelectorAll('dialog').forEach(dialog=>{
  dialog.querySelector<HTMLButtonElement>('.close')!.onclick = () => dialog.close()
  dialog.addEventListener('click',event=>{
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close()
  })
  dialog.addEventListener('close',()=>{
    if(dialog === viewer) player.replaceChildren()
    syncMotion()
  })
})
get('.hamburger').onclick = () => show(nav)
nav.querySelectorAll('a').forEach(link=>link.onclick = () => nav.close())

document.querySelectorAll<HTMLButtonElement>('[data-video]').forEach(button=>{
  button.onclick = () => {
    const { video, title } = button.dataset
    const frame = document.createElement('iframe')
    frame.title = title!
    get('#video-name').textContent = title!
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
    frame.allowFullscreen = true
    frame.referrerPolicy = 'strict-origin-when-cross-origin'
    frame.src = 'https://www.youtube-nocookie.com/embed/'+video+'?autoplay=1&playsinline=1&rel=0'
    get<HTMLAnchorElement>('.external').href = 'https://www.youtube.com/watch?v='+video
    show(viewer)
    player.replaceChildren(frame)
  }
})

let current = 0
function displayProject(index: number) {
  current = index
  const item = projects[index]
  const still = new Image()
  still.src = '/art/'+item.art+'.webp'
  still.alt = item.alt
  const title = document.createElement('h2')
  title.id = 'project-name'
  title.textContent = item.title
  const text = document.createElement('p')
  text.textContent = item.description
  get('.feature').replaceChildren(still,title,text)
  const lesson = get<HTMLAnchorElement>('.lesson')
  lesson.textContent = 'Explore module '+String(item.module).padStart(2,'0')
  lesson.href = '#module-'+item.module
}
document.querySelectorAll<HTMLButtonElement>('[data-project]').forEach(button=>{
  button.onclick = () => { displayProject(Number(button.dataset.project)); show(project) }
})
get('#project-view .next').onclick = () => displayProject((current+1)%projects.length)
get('.lesson').onclick = () => {
  project.close()
  openLesson(projects[current].module)
}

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
  all.textContent = chapters.every(ch=>ch.open) ? 'Collapse all modules' : 'Expand all modules'
}
chapters.forEach(chapter=>chapter.addEventListener('toggle',updateAll))
all.onclick = () => {
  const open = chapters.some(ch=>!ch.open)
  chapters.forEach(ch=>ch.open = open)
  updateAll()
}

const reviews = get('.reviews')
const arrows = document.querySelectorAll<HTMLButtonElement>('.rail-controls button')
function updateArrows() {
  arrows[0].disabled = reviews.scrollLeft < 2
  arrows[1].disabled = reviews.scrollLeft + reviews.clientWidth >= reviews.scrollWidth - 2
}
arrows.forEach((button,i)=>button.onclick = () => reviews.scrollBy({left:(i ? 1 : -1)*reviews.clientWidth*.7,behavior:reduce.matches?'instant':'smooth'}))
reviews.onscroll = updateArrows
new ResizeObserver(updateArrows).observe(reviews)
document.querySelectorAll<HTMLImageElement>('.review img').forEach(img=>{
  const hide = () => img.hidden = true
  img.onerror = hide
  if(img.complete && !img.naturalWidth) hide()
})

const dock = get('.dock')
const offer = get('#enroll')
const trailer = get('.trailer')
const dockObserver = new IntersectionObserver(()=>{
  const bounds = offer.getBoundingClientRect()
  const show = trailer.getBoundingClientRect().bottom <= 0 && (bounds.top >= innerHeight || bounds.bottom <= 0)
  dock.classList.toggle('visible',show)
  dock.inert = !show
})
dockObserver.observe(offer)
dockObserver.observe(trailer)

const reveal = new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries) {
    if(!isIntersecting) continue
    reveal.unobserve(target)
    if(!reduce.matches) target.animate([{opacity:.3,transform:'translateY(22px)'},{opacity:1,transform:'none'}],{duration:600,easing:'cubic-bezier(.2,.76,.24,1)'})
  }
},{threshold:.1})
document.querySelectorAll('.reveal').forEach(el=>reveal.observe(el))
