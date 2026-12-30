import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { preview } from 'vite'
import { demos, price } from '../src/course.js'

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
      page.setDefaultTimeout(15000)
      page.on('pageerror', e=>errors.push(e.message))
      const videos = []
      const external = []
      const submissions = []
      page.on('request',r=>{
        if(r.url().includes('.mp4')) videos.push(r.url())
        if(new URL(r.url()).origin!==new URL(url).origin) external.push(r.url())
        if(r.method()!=='GET' || ['fetch','xhr'].includes(r.resourceType())) submissions.push(r.resourceType())
      })
      await page.goto(url,{waitUntil:'domcontentloaded', timeout:25000})
      const el = selector=>page.locator(selector)
      const press = async selector=>phone ? el(selector).tap() : el(selector).click()
      await page.waitForFunction(()=>document.querySelector('.before').naturalWidth>0)
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
      for (const selector of ['.checkout','.mast .outline','#navigation .cta','.video-links a','.dock .cta','.hero .cta']) {
        assert.equal(await el(selector).getAttribute('href'),'/checkout/')
      }
      for(const selector of ['.hero .cta', '.price strong', '.dock div', '#navigation .cta']) {
        assert.ok((await el(selector).textContent()).includes(price),selector)
      }
      assert.equal(await el('.price s').count(),0)
      assert.equal(await el('.chapter li').count(),22)
      assert.equal(await el('.demo').count(),2)
      assert.equal(await el('iframe').count(),0)
      for(const key of ['car','weather','outfit']) {
        await press('[data-compare="'+key+'"]')
        await page.waitForFunction(k=>document.querySelector('.after').src.endsWith(k+'-after.webp'), key)
        const bounds = await el('#wipe').boundingBox()
        const y = bounds.y+bounds.height/2
        if (phone) await page.touchscreen.tap(bounds.x+bounds.width*.28,y)
        else {
          await page.mouse.move(bounds.x+bounds.width*.5,y)
          await page.mouse.down()
          await page.mouse.move(bounds.x+bounds.width*.28,y,{steps:5})
          await page.mouse.up()
        }
        assert.ok(Math.abs(Number(await el('#wipe').inputValue())-28)<=2)
      }
      assert.deepEqual(videos,[])
      await press('.hero .cta')
      await page.waitForURL(new URL('/checkout/',url).href)
      await el('#google:enabled').waitFor()
      assert.equal(await el('#review').isVisible(),false)
      assert.equal(await el('input:visible').count(),3)
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
      const proceed = 'button[type="submit"]'
      await press(proceed)
      assert.equal(await el('input[aria-invalid="true"]').count(),3)
      await el('#password').fill('example-only')
      await el('#confirm').fill('different')
      for (const invalid of ['missing-at','a@work','a..b@example.com','not valid@example.org']) {
        await el('#email').fill(invalid)
        await press(proceed)
        assert.equal(await el('#email-error').isVisible(),true)
      }
      await el('#email').fill('alex+class@studio.example.com.ng')
      await press(proceed)
      assert.equal(await el('#email-error').isVisible(),false)
      assert.equal(await el('#confirm-error').isVisible(),true)
      assert.equal(await el('#review').isVisible(),false)
      await press('[aria-controls="password"]')
      assert.equal(await el('#password').getAttribute('type'),'text')
      await el('#confirm').fill('example-only')
      await press(proceed)
      await el('.total strong').waitFor()
      assert.equal(await el('.total strong').textContent(),price)
      assert.match(await el('#payment-title').textContent(),/aren’t open yet/)
      assert.equal(await el('input:visible, a[href^="http"]').count(),0)
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
      assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0)
      assert.equal(page.url(),new URL('/checkout/',url).href)
      await press('#edit-account')
      for (const id of ['email','password','confirm']) assert.equal(await el('#'+id).inputValue(),'')
      assert.equal(await el('#password').getAttribute('type'),'password')
      await press('.switch a')
      await el('#confirmation').waitFor({state:'hidden'})
      assert.equal(await el('input:visible').count(),2)
      await el('#email').fill('buyer@example.org')
      await el('#password').fill('example-only')
      await press(proceed)
      await el('#review').waitFor()
      await press('#edit-account')
      await press('.switch a')
      await el('#confirm').waitFor()
      await press('#google')
      assert.match(await el('.preview-status').textContent(),/Google sign-in/)
      await press('.back')
      await page.waitForURL(new URL('/#enroll',url).href)
      await press('.mast .sign-in')
      await page.waitForURL(new URL('/checkout/#signin',url).href)
      await el('#google:enabled').waitFor()
      assert.equal(await el('#confirmation').isVisible(),false)
      await press('#google')
      await press('.payment a')
      await page.waitForURL(new URL('/#videos',url).href)
      await el('.demo').first().waitFor()
      if(phone) {
        await press('.hamburger')
        await press('#navigation a[href="#curriculum"]')
        assert.equal(await el('#navigation').isVisible(),false)
        await el('.dock.visible').waitFor()
        await press('.dock .cta')
        await el('#confirm').waitFor()
        await press('.back')
        await page.waitForURL(new URL('/#enroll',url).href)
      }
      await press('#expand-all')
      assert.equal(await el('.chapter[open]').count(),4)
      await press('#expand-all')
      assert.equal(await el('.chapter[open]').count(),0)
      for (const {id} of demos) {
        await press('.demo[data-video="'+id+'"]')
        await el('#viewer').waitFor()
        assert.equal(new URL(await el('video').getAttribute('src')).pathname,'/demos/'+id+'.mp4')
        assert.equal(await el('track').getAttribute('src'),'/demos/'+id+'.vtt')
        if(await el('video').evaluate(v=>v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'))) {
          await page.waitForFunction(()=>document.querySelector('video').currentTime>0)
          const duration=await el('video').evaluate(v=>v.duration)
          assert.ok(Math.abs(duration-(id==='outfit'?57:85))<1)
        }
        await press('#viewer .close')
        await page.waitForFunction(()=>!document.querySelector('video').hasAttribute('src'))
      }
      await press('.trailer')
      await press('#other')
      assert.ok((await el('video').getAttribute('src')).endsWith('photo.mp4'))
      await press('.video-links a')
      await el('#confirm').waitFor()
      await press('.back')
      await page.waitForURL(new URL('/#enroll',url).href)
      await press('#faq details:last-child summary')
      assert.equal(await el('#faq a[href^="https://t.me/"]').isVisible(),true)
      await press('.checkout')
      await page.waitForURL(new URL('/checkout/',url).href)
      await el('#confirm').waitFor()
      assert.deepEqual(submissions,[])
      assert.deepEqual(external,[])
      assert.deepEqual(errors,[])
    })
  }
})
