import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { preview } from 'vite'
import { checkout, classroom, projects, reviews, trailer } from '../src/course.js'

test('academy preview', async t=>{
  let url = process.env.ACADEMY_URL
  if (!url) {
    const server = await preview({preview:{host:'127.0.0.1',port:5198}})
    t.after(()=>server.close())
    url = server.resolvedUrls.local[0]
  }
  for(const [engine,width,height] of [[chromium,390,844],[webkit,375,812],[chromium,1440,900]]) {
    await t.test(engine.name()+' '+width, async t=>{
      const phone=width<760
      const browser=await engine.launch(engine===chromium && process.env.CHROME_CHANNEL ? {channel:process.env.CHROME_CHANNEL}: {})
      t.after(()=>browser.close())
      const page=await browser.newPage({viewport:{width,height},isMobile:phone,hasTouch:phone,reducedMotion:'reduce'})
      const errors=[]
      page.setDefaultTimeout(6000)
      page.on('pageerror', e=>errors.push(e.message))
      // Keep navigation and payment external. Verify the exact handoff without submitting data.
      await page.route('https://www.youtube-nocookie.com/**',route=>route.fulfill({body:'player fixture',contentType:'text/html'}))
      await page.route('https://nestuge.com/**',route=>route.abort())
      await page.goto(url,{waitUntil:'domcontentloaded', timeout:25000})
      const el = selector=>page.locator(selector)
      const press = async selector=>phone ? el(selector).tap() : el(selector).click()
      await page.waitForFunction(()=>document.querySelector('picture img').naturalWidth>0)
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
      assert.equal(await el('.checkout').getAttribute('href'),checkout)
      assert.equal(await el('.student-login').getAttribute('href'),classroom)
      assert.equal(await el('.chapter li').count(),22)
      assert.equal(await el('.review').count(),5)
      assert.equal(await el('.motion').isVisible(),false)
      await press('.hero .cta')
      await el('.checkout').waitFor()
      assert.equal(new URL(page.url()).hash,'#enroll')
      await page.evaluate(()=>window.scrollTo(0,0))
      if(phone) {
        await press('.hamburger')
        await press('#navigation a[href="#curriculum"]')
        assert.equal(await el('#navigation').isVisible(),false)
        await el('.dock.visible').waitFor()
        await press('.dock .cta')
        await el('.dock.visible').waitFor({state:'hidden'})
      } else {
        await press('.film-controls .next')
        await page.waitForFunction(()=>document.querySelector('.position').textContent==='02')
        await press('.film-controls .prev')
        await page.waitForFunction(()=>document.querySelector('.position').textContent==='01')
      }
      await press('#expand-all')
      assert.equal(await el('.chapter[open]').count(),4)
      await press('#expand-all')
      assert.equal(await el('.chapter[open]').count(),0)
      for (const [i,project] of projects.entries()) {
        await press('[data-project="'+i+'"]')
        assert.equal(await el('#project-name').textContent(),project.title)
        await press('.lesson')
        assert.equal(await el('#module-'+project.module).isVisible(),true)
        assert.equal(new URL(page.url()).hash,'#module-'+project.module)
      }
      for(const id of [trailer,...reviews.map(x=>x.id)]) {
        await press('[data-video="'+id+'"]')
        assert.equal(new URL(await el('iframe').getAttribute('src')).pathname,'/embed/'+id)
        await press('#viewer .close')
        await el('iframe').waitFor({state:'detached'})
      }
      await press('#faq details:last-child summary')
      assert.equal(await el('#faq a[href^="https://t.me/"]').isVisible(),true)
      assert.deepEqual(errors,[])
    })
  }
})
