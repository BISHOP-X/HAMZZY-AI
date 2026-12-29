import { defineConfig } from 'vite'
import { chapters, questions, reviews, projects, trailer, checkout, classroom } from './src/course.js'

const num = i => String(i).padStart(2, '0')
const icon = name => '<svg class="icon" aria-hidden="true"><use href="#' + name + '"/></svg>'
const brand = `<a href="#top" aria-label="Hamzzy AI Academy home" class="brand">
  <img src="/mark.svg" width="42" height="36" alt=""><span>HAMZZY<small>AI ACADEMY</small></span></a>`
const nav = `<a href="#top">Masterclass</a><a href="#curriculum">Curriculum</a><a href="#reviews">Reviews</a><a href="#faq">FAQ</a>`
const parts = {
  brand, nav, trailer, classroom, checkout: checkout.replaceAll('&','&amp;'),
  enroll: `<a href="#enroll" class="cta">Enroll for ₦6,000 ${icon('diagonal')}</a>`,
  projects: projects.map(({art, title, alt}, i) => `
    <button class="project" data-project="${i}">
      <span class="still"><img loading="lazy" width="832" height="466" src="/art/${art}.webp" alt="${alt}"><span class="inset">${icon('expand')}</span></span>
      <span class="caption">${title} ${icon('diagonal')}</span>
    </button>`).join(''),
  curriculum: chapters.map(({title, lessons}, i) => {
    const first = 1 + chapters.slice(0, i).flatMap(c => c.lessons).length
    return `<details class="chapter">
      <summary><span><small>Modules ${num(first)} – ${num(first+lessons.length-1)}</small>${title}</span><i></i></summary>
      <ol start="${first}">${lessons.map(([name, copy], j) => `
        <li id="module-${first+j}"><span>${num(first+j)}</span><div><h3>${name}</h3><p>${copy}</p></div></li>`).join('')}
      </ol></details>`
  }).join(''),
  reviews: reviews.map(({name,id})=>`
    <button class="review" data-video="${id}" aria-label="Watch ${name}’s review" data-title="${name}’s review">
      <img loading="lazy" src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" width="480" height="360" alt="">
      <span class="inset">${icon('play')}</span><span class="student">${name}</span>
    </button>`).join(''),
  faq: questions.map(([question,answer])=>`
    <details><summary>${question}<i></i></summary><p>${answer}</p></details>`).join('')
}
export default defineConfig({
  plugins: [{
    name: 'academy-html',
    transformIndexHtml: { order: 'pre', handler: html => html.replace(/{{(\w+)}}/g, (_,key)=>parts[key] ?? icon(key)) }
  }]
})
