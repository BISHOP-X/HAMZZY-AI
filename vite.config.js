import { defineConfig } from 'vite'
import { topics, paymentNote, questions, demos, price } from './src/course.js'

const icon = name => '<svg class="icon" aria-hidden="true"><use href="#' + name + '"/></svg>'
const brand = `<a href="/#top" aria-label="Hamzzy AI Academy home" class="brand">
  <img src="/mark.svg" width="42" height="36" alt=""><span>HAMZZY<small>AI ACADEMY</small></span></a>`
const nav = `<a href="#videos">Watch videos</a><a href="#curriculum">Lessons</a><a href="#faq">FAQs</a>`
const parts = {
  brand, nav, price, paymentNote,
  classAvailability: process.env.PAYMENTS_ENABLED==='advance' && !process.env.CLASS_INVITE
    ? 'Book now. Your Telegram link will appear in My account when the class opens.'
    : 'Lessons are in a private Telegram class.',
  enroll: `<a href="/checkout/" class="cta">Join the class · ${price} ${icon('diagonal')}</a>`,
  videos: demos.map(({id,title,duration})=>`
    <button class="demo" data-video="${id}" aria-label="Watch: ${title}, ${duration}">
      <span class="poster">
        <img src="/demos/${id}.webp" loading="lazy" width="480" height="650" alt="">
        <span class="play">${icon('play')}</span><span class="duration">${duration}</span>
      </span>
      <span class="caption">${title}</span>
    </button>`).join(''),
  curriculum: topics.map(topic=>`<li>${icon('check')}${topic}</li>`).join(''),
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
