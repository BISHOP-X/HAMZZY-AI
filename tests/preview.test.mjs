import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { preview } from 'vite'
import { demos, price, paymentNote, topics } from '../src/course.js'

// No test runner should submit fixture passwords to the live project.
async function stubAuth(page) {
  const calls=[]
  const user={id:'test-user',email:'alex+class@studio.example.com.ng',aud:'authenticated',app_metadata:{},user_metadata:{}}
  const session={access_token:'test-access',refresh_token:'test-refresh',expires_in:3600,token_type:'bearer',user}
  await page.route('https://*.supabase.co/auth/v1/**',async route=>{
    const request=route.request()
    const u=new URL(request.url())
    const action=u.searchParams.get('grant_type') ?? u.pathname.split('/').pop()
    calls.push(action)
    if(action==='logout') return route.fulfill({status:204})
    if(action==='user') return route.fulfill({json:user})
    const body=request.postDataJSON()
    if(action==='password' && body.password==='wrong-password')
      return route.fulfill({status:400,json:{code:400,error_code:'invalid_credentials',msg:'Invalid login credentials'}})
    if(action==='id_token'){
      user.app_metadata.provider='google'
      assert.equal(body.provider,'google')
      assert.equal(body.id_token,'test-google')
      assert.ok(body.nonce)
    }
    return route.fulfill({json:session})
  })
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({
    contentType:'application/javascript',
    body:`window.google={accounts:{id:{
      initialize(options){this.config=options},
      disableAutoSelect(){},
      renderButton(parent,{width}){
        const b=document.createElement('button')
        b.textContent='Continue with Google'
        b.style.width=width+'px'
        b.onclick=()=>this.config.callback({credential:'test-google'})
        parent.append(b)
      }
    }}}`
  }))
  return calls
}

test('academy sign-up and checkout', async t=>{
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
      const calls=await stubAuth(page)
      let checkout={state:'closed'}
      let created=0
      const hosted='https://pocketfi.ng/checkout/PFI|qa-fixture'
      await page.route('https://pocketfi.ng/**',route=>route.fulfill({contentType:'text/html',body:'<p>Hosted checkout fixture</p>'}))
      await page.route('**/api/checkout',route=>{
        const body=route.request().postDataJSON()
        assert.ok(Object.keys(body).every(k=>['action','expectedKobo'].includes(k)))
        assert.equal(route.request().headers().authorization,'Bearer test-access')
        if(body.action==='card') return route.fulfill({json:{state:'redirect',url:hosted}})
        if(body.action==='bank'){
          created++
          checkout={state:'ready',bank:{number:'0123456789',bank:'Demo Bank',name:'Alex Smith'}}
        }
        return route.fulfill({json:checkout})
      })
      const errors=[]
      page.setDefaultTimeout(15000)
      page.on('pageerror', e=>errors.push(e.message))
      const videos = []
      const external = []
      page.on('request',r=>{
        if(r.url().includes('.mp4')) videos.push(r.url())
        const origin=new URL(r.url()).origin
        if(decodeURI(r.url())!==hosted && ![new URL(url).origin,'https://ccwfguuwzdvnchyouvcu.supabase.co','https://accounts.google.com'].includes(origin)) external.push(origin)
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
      assert.equal(await el('.topics li:visible').count(),8)
      assert.deepEqual(await el('.topics li').allTextContents(),topics)
      assert.equal(await el('.price p').first().textContent(),paymentNote)
      assert.doesNotMatch(await el('body').textContent(),/22 (video )?lessons|weather|cartoons|three free tools/i)
      assert.deepEqual(await el('[data-compare]').evaluateAll(els=>els.map(e=>e.dataset.compare)),['identity','car','outfit'])
      assert.equal(await el('[data-compare][aria-pressed=true]').getAttribute('data-compare'),'identity')
      assert.equal(await el('.before').getAttribute('src'),'/demos/identity-before.webp')
      assert.equal(await el('.after').getAttribute('src'),'/demos/identity-after.webp')
      assert.equal(await el('.demo').count(),2)
      assert.equal(await el('iframe').count(),0)
      for(const key of ['car','outfit','identity']) {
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
      await el('#google-button button').waitFor()
      await page.setViewportSize({width:320,height:640})
      await page.waitForFunction(()=>{
        const slot=document.querySelector('#google-button')
        return slot.querySelector('button').offsetWidth===slot.clientWidth && document.body.scrollWidth===320
      })
      await page.setViewportSize({width,height})
      assert.doesNotMatch(await el('body').textContent(),/22 (video )?lessons/i)
      assert.equal(await el('.course p').textContent(),paymentNote)
      assert.equal(await el('#review').isVisible(),false)
      assert.equal(await el('input:visible').count(),3)
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
      const proceed = '#account button[type="submit"]'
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
      assert.deepEqual(calls,[])
      await el('#confirm').fill('example-only')
      await press(proceed)
      await el('.total strong').waitFor()
      assert.equal(await el('.total strong').textContent(),price)
      assert.equal(await el('#google-button button').count(),0)
      await el('#free').waitFor()
      assert.match(await el('#payment-title').textContent(),/aren’t open yet/)
      assert.equal(await el('input:visible, a[href^="http"]:visible, .join[href]').count(),0)
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
      assert.equal(calls[0],'signup')
      await page.reload()
      await el('#identity').waitFor()
      assert.equal(await el('#identity').textContent(),'alex+class@studio.example.com.ng')
      await press('.back')
      await page.getByRole('link',{name:'My account',exact:true}).first().waitFor()
      await press('.mast .sign-in')
      await press('#sign-out')
      await el('#email').waitFor()
      await el('#confirmation').waitFor({state:'hidden'})
      await el('#google-button button').waitFor()
      assert.equal(await el('input:visible').count(),2)
      await el('#email').fill('buyer@example.org')
      await el('#password').fill('wrong-password')
      await press(proceed)
      await el('#auth-error:not(:empty)').waitFor()
      assert.equal(await el('#review').isVisible(),false)
      await el('#password').fill('example-only')
      await press(proceed)
      await el('#review').waitFor()
      await press('#sign-out')
      await press('.switch a')
      await el('#confirm').waitFor()
      await press('#google-button button')
      await el('#review').waitFor()
      assert.ok(calls.includes('id_token'))
      checkout={state:'ready'}
      await page.reload()
      await el('#methods').waitFor()
      assert.equal(await el('#identity').textContent(),'alex+class@studio.example.com.ng')
      assert.equal(await el('#methods input').count(),0)
      assert.match(await el('#card').textContent(),/by card/)
      if(process.env.CAPTURE_QA) await page.screenshot({path:'.qa/form-'+width+'.png',fullPage:true})
      await press('#bank')
      await el('#transfer').waitFor()
      assert.equal(await el('#number').textContent(),'0123456789')
      await page.reload()
      await el('#transfer').waitFor()
      assert.equal(created,1)
      assert.equal(await el('.join[href]').count(),0)
      assert.equal(await el('a[href^="https://t.me/"]').count(),0)
      assert.equal(await el('a[href^="mailto:"]').count(),0)
      assert.doesNotMatch(await el('body').textContent(),/telegram|book now/i)
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width)
      if(process.env.CAPTURE_QA) await page.screenshot({path:'.qa/bank-'+width+'.png',fullPage:true})
      checkout={...checkout,wallet:{deposited:11000,spent:0,balance:11000,due:2989000}}
      await press('#check')
      await page.getByText('₦29,890',{exact:true}).first().waitFor()
      assert.equal(await el('#wallet-balance').textContent(),'₦110')
      assert.equal(await el('#send-amount').textContent(),'₦29,890')
      checkout={state:'paid',invite:'https://t.me/+test_fixture_only',classNote:'Your private Telegram class is ready.',
        wallet:{deposited:3500000,spent:3000000,balance:500000,due:0}}
      await press('#check')
      await el('#success[open]').waitFor()
      assert.equal(await el('#wallet-balance').textContent(),'₦5,000')
      assert.equal(await el('#due-row').isVisible(),false)
      assert.equal(await el('#success-note').textContent(),checkout.classNote)
      if(process.env.CAPTURE_QA) await page.screenshot({path:'.qa/success-'+width+'.png'})
      assert.equal(await el('#success .join').getAttribute('href'),checkout.invite)
      await press('#later')
      await page.reload()
      await el('#join').waitFor()
      assert.equal(await el('#success').isVisible(),false)
      assert.equal(await el('#join').getAttribute('href'),checkout.invite)
      assert.equal(await el('#pay-note').textContent(),checkout.classNote)
      await press('#sign-out')
      await el('#email').waitFor()
      assert.equal(await el('.join[href]').count(),0)
      assert.equal(await el('#wallet-balance').textContent(),'')
      assert.doesNotMatch(await el('body').textContent(),/telegram|book now/i)
      checkout={state:'closed'}
      await press('.back')
      await page.waitForURL(new URL('/#enroll',url).href)
      await press('.mast .sign-in')
      await page.waitForURL(new URL('/checkout/#signin',url).href)
      await el('#google-button button').waitFor()
      assert.equal(await el('#confirmation').isVisible(),false)
      checkout={state:'ready'}
      await press('#google-button button')
      await el('#review').waitFor()
      await el('#card').waitFor()
      await press('#card')
      await page.getByText('Hosted checkout fixture').waitFor()
      checkout={state:'ready',cardPending:true}
      await page.goto(new URL('/checkout/?return=card&status=success',url).href)
      await page.getByRole('button',{name:/Continue card payment/}).waitFor()
      assert.equal(await el('.join[href]').count(),0)
      checkout={state:'paid',invite:'https://t.me/+test_fixture_only'}
      await press('#check')
      await el('#success[open]').waitFor()
      await press('#later')
      await press('#sign-out')
      await el('#account').waitFor()
      await page.goto(new URL('/#videos',url).href)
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
      assert.equal(await el('.topics li:visible').count(),8)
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
      for(const [key,seconds] of [['car',13.8],['outfit',24.3],['identity',35.7]]) {
        await press('[data-compare="'+key+'"]')
        await page.waitForFunction(k=>document.querySelector('.after').src.endsWith(k+'-after.webp'),key)
        await press('.trailer')
        if(await el('video').evaluate(v=>v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'))) {
          await page.waitForFunction(start=>{
            const v=document.querySelector('video')
            return !v.paused && !v.seeking && v.currentTime>start && v.currentTime<start+3
          },seconds)
        }
        if (key!=='identity') await press('#viewer .close')
      }
      await press('#other')
      assert.ok((await el('video').getAttribute('src')).endsWith('photo.mp4'))
      await press('.video-links a')
      await el('#confirm').waitFor()
      await press('.back')
      await page.waitForURL(new URL('/#enroll',url).href)
      await press('#faq details:last-child summary')
      assert.equal(await el('a[href^="mailto:"]').count(),0)
      assert.equal(await el('a[href^="https://t.me/"]').count(),0)
      assert.doesNotMatch(await el('body').textContent(),/telegram|book now/i)
      await press('.checkout')
      await page.waitForURL(new URL('/checkout/',url).href)
      await el('#confirm').waitFor()
      assert.ok(calls.includes('logout'))
      assert.deepEqual(external,[])
      assert.deepEqual(errors,[])
    })
  }
})
