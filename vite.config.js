import { defineConfig } from 'vite'
import { chapters, questions, demos, price } from './src/course.js'

const num = i => String(i).padStart(2, '0')
const icon = name => '<svg class="icon" aria-hidden="true"><use href="#' + name + '"/></svg>'
const brand = `<a href="/#top" aria-label="Hamzzy AI Academy home" class="brand">
  <img src="/mark.svg" width="42" height="36" alt=""><span>HAMZZY<small>AI ACADEMY</small></span></a>`
const nav = `<a href="#videos">Watch videos</a><a href="#curriculum">Lessons</a><a href="#faq">FAQs</a>`
const parts = {
  brand, nav, price,
  enroll: `<a href="/checkout/" class="cta">Join the class · ${price} ${icon('diagonal')}</a>`,
  videos: demos.map(({id,title,duration})=>`
    <button class="demo" data-video="${id}" aria-label="Watch: ${title}, ${duration}">
      <span class="poster">
        <img src="/demos/${id}.webp" loading="lazy" width="480" height="650" alt="">
        <span class="play">${icon('play')}</span><span class="duration">${duration}</span>
      </span>
      <span class="caption">${title}</span>
    </button>`).join(''),
  curriculum: chapters.map(({title, lessons}, i) => {
    const first = 1 + chapters.slice(0, i).flatMap(c => c.lessons).length
    return `<details class="chapter">
      <summary><span><small>Lessons ${num(first)} – ${num(first+lessons.length-1)}</small>${title}</span><i></i></summary>
      <ol start="${first}">${lessons.map(([name, copy], j) => `
        <li id="module-${first+j}"><span>${num(first+j)}</span><div><h3>${name}</h3><p>${copy}</p></div></li>`).join('')}
      </ol></details>`
  }).join(''),
  faq: questions.map(([question,answer])=>`
    <details><summary>${question}<i></i></summary><p>${answer}</p></details>`).join('')
}
export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'checkout/index.html', 'privacy/index.html', 'terms/index.html'] } },
  plugins: [{
    name: 'academy-html',
    transformIndexHtml: { order: 'pre', handler: html => html.replace(/{{(\w+)}}/g, (_,key)=>parts[key] ?? icon(key)) }
  }]
})
