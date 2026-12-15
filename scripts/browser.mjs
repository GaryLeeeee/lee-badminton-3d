import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']})
import {spawn} from 'node:child_process'
let service
async function serve(){
 if(process.env.BASE_URL)return process.env.BASE_URL
 service=spawn(process.execPath,['dist/server.cjs','--port=0','--no-discovery','--parent'],{stdio:['pipe','pipe','inherit']})
 return await new Promise((resolve,reject)=>{
   let text=''
   service.stdout.on('data',buf=>{text+=buf.toString();const m=text.match(/FEATHER_READY (http:\/\/127\.0\.0\.1:\d+\/)/);if(m)resolve(m[1])})
   service.on('exit',()=>reject(Error('Server startup failed')))
 })
}
const base=await serve()
const errors=[]
async function create(url=base,width=1440,height=900){
 const page=await browser.newPage({viewport:{width,height}})
 page.setDefaultTimeout(13000)
 page.on('pageerror',e=>{errors.push(e);console.log('error',e)})
 page.on('console',e=>{if(e.type()!=='log')console.log(e.type(),e.text())})
 await page.goto(url)
 await page.waitForSelector('#loading.done',{state:'attached'})
 await page.evaluate(()=>document.fonts.ready)
 const press=async name=>page.keyboard.press(name)
 const click=async act=>page.locator('[data-act="'+act+'"]').last().click()
 const check=async (selector,timeout=13000)=>page.locator(selector).first().waitFor({state:'visible',timeout})
 const snap=async (file,delay=350)=>{
   await page.waitForTimeout(delay)
   await page.screenshot({path:'test-results/'+file+'.png',timeout:15000})
 }
 return {page,click,snap,press,check}
}
async function local(){
 const {page,click,snap,press,check}=await create()
 await snap('game-home')
 await click('setup');await snap('game-setup')
 await click('mode:1');await click('target:0');await snap('game-setup2')
 await click('second:2');await snap('game-p2');await click('second:0')
 await click('start');await check('.service-prompt');await snap('game-serve')
 await press('Space')
 await check('.speed');await snap('game-shot',50)
 await press('Escape');await snap('game-pause')
 await click('settings');await snap('game-settings')
 const realSwitch=page.locator('[data-act="switch:realHits"]')
 assert.equal(await realSwitch.getAttribute('aria-checked'),'true')
 await click('switch:realHits')
 assert.equal(await realSwitch.getAttribute('aria-checked'),'false')
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('feather.rush.v1')).realHits),false)
 await click('switch:realHits')
 assert.equal(await realSwitch.getAttribute('aria-checked'),'true')
 await click('quality:0')
 await click('dismiss');await click('help');await snap('game-help')
 await click('dismiss');await click('resume')
 await check('.point',22000);await snap('game-point',150)
 await press('Escape');await click('quit');await click('home')
 assert.equal(await page.locator('[data-act="mode:1"]').getAttribute('aria-pressed'),'true')
 await click('mode:0');await click('start');await check('.service-prompt')
 await snap('game-single')
 await press('Space');await check('.speed')
 const count=await page.evaluate(()=>new Promise(res=>{
   const times=[];function frame(t){
     times.push(t);if(t-times[0]>3300)res([times.length,times.slice(0,10)])
     else requestAnimationFrame(frame)
   };requestAnimationFrame(frame)
 }))
 console.log('Frame sample',count)
 await press('Escape');await click('quit');await click('home')
 await click('lan');await snap('game-lan')
 await click('mode:1');await click('create');await check('.lineup')
 await snap('game-lobby')
 await click('fill');await check('.slot-detail')
 await snap('game-lobby2')
 await click('startNet');await check('.service-prompt')
 await press('Space');await check('.speed');await snap('game-net',55)
 await press('Escape');await click('backRoom');await click('resetNet')
 await check('.lineup')
 await click('exitRoom');await check('.home')
}
async function multi(){
 const host=await create(base,1280,720)
 await host.click('mode:1');await host.click('lan')
 await host.click('create');await host.check('.lineup')
 const code=await host.page.locator('.code b').textContent()
 const addr=await host.page.evaluate(()=>document.querySelector('#address')?.value||document.querySelector('.copy-address span').textContent)
 console.log('LAN connection',addr,code)
 const guest=await create('http://'+addr+'/#join='+code,1280,720)
 await guest.page.locator('#name').fill('小橘')
 await guest.snap('lan-invite')
 await guest.click('join');await guest.check('.lineup')
 await host.click('fill')
 await guest.check('.slot-detail')
 await guest.click('ready');await host.check('[data-act="startNet"]:enabled')
 await host.snap('lan-blue');await guest.snap('lan-orange')
 await host.click('startNet');await Promise.all([host.check('.service-prompt'),guest.check('.service-prompt')])
 await guest.snap('lan-receive')
 await host.press('Space');await guest.check('.speed')
 await guest.page.waitForTimeout(710);await guest.press('j')
 await Promise.all([host.snap('lan-game1',150),guest.snap('lan-game2',150)])
 await host.press('Escape');await guest.check('#popup .panel')
 await guest.page.reload();await guest.check('.play-tools');await guest.check('#popup .panel')
 await host.click('resume');await guest.page.locator('#popup .panel').waitFor({state:'hidden'});await guest.check('.play-tools')
 await host.press('Escape');await host.check('[data-act="backRoom"]');await host.click('backRoom');await host.click('resetNet')
 await guest.check('.lineup')
 assert.equal(await guest.page.locator('.slot.self b').textContent(),'小橘我')
 await guest.click('exitRoom');await guest.click('home');await guest.check('.home')
 await host.click('exitRoom');await host.check('.home')
}
async function keyboard(){
 const p=await create(base,1280,800)
 await p.click('settings');await p.click('quality:0');await p.click('dismiss')
 await p.click('setup');await p.click('target:0');await p.click('second:1');await p.click('start')
 await p.check('.service-prompt')
 await p.snap('same-screen')
 await p.press('Space')
 await p.page.waitForFunction(()=>document.querySelector('.swing-tip:not([hidden])')?.textContent.includes('P2'))
 await p.press('Enter')
 await p.page.waitForFunction(()=>document.querySelector('.shots b')?.textContent==='02')
 await p.page.waitForFunction(()=>document.querySelector('.swing-tip:not([hidden])')?.textContent.includes('P1'))
 await p.press('l')
 await p.page.waitForFunction(()=>document.querySelector('.shots b')?.textContent==='03')
 await p.snap('same-kill',32)
 await p.press('Escape');await p.click('quit');await p.click('home')
 await p.click('mode:1')
 await p.click('setup');await p.click('second:2')
 await p.click('start');await p.check('.service-prompt')
 assert.equal(await p.page.locator('.p2-label').textContent(),'P2')
 const p1=await p.page.locator('.my-label').evaluate(el=>parseFloat(el.style.left))
 await p.page.keyboard.down('KeyD');await p.press('Space');await p.check('.speed')
 await p.page.waitForTimeout(420);await p.page.keyboard.up('KeyD')
 const p2=await p.page.locator('.my-label').evaluate(el=>parseFloat(el.style.left))
 assert(p2>p1+41,'WASD should move player 1')
 console.log('Dual controls:',{p1,p2})
 await p.press('Escape');await p.click('quit');await p.click('home')
}
async function four(){
 const h=await create(base,1024,680)
 await h.click('settings');await h.click('quality:0');await h.click('dismiss')
 await h.click('mode:1');await h.click('lan');await h.click('create');await h.check('.lineup')
 const code=await h.page.locator('.code b').textContent()
 const addr=await h.page.evaluate(()=>document.querySelector('#address')?.value||document.querySelector('.copy-address span').textContent)
 const others=await Promise.all([1,2,3].map(i=>create('http://'+addr+'/#join='+code,1024,680)))
 for(const [n,c] of others.entries()){
   await c.page.locator('#name').fill('球手'+(n+2))
   await c.click('join');await c.check('.lineup')
   await c.click('ready')
 }
 await h.check('[data-act="startNet"]:enabled')
 await h.snap('four-lobby')
 await h.click('startNet')
 const all=[h,...others]
 await Promise.all(all.map(c=>c.check('.service-prompt')))
 await h.press('Space')
 await others[0].page.waitForFunction(()=>document.querySelector('.swing-tip:not([hidden])'))
 await others[0].press('j')
 await Promise.all(all.map(c=>c.check('.shots:not([hidden])')))
 await Promise.all(all.map(c=>c.page.waitForFunction(()=>document.querySelector('#side1 b').textContent==='1')))
 const scores=await Promise.all(all.map(c=>c.page.locator('.score-strip b').allTextContents()))
 console.log('Four synchronized scores',scores)
 assert.deepEqual(scores, [['0','1'],['1','0'],['0','1'],['1','0']])
 await h.press('Escape');await h.click('backRoom');await h.click('resetNet')
 await Promise.all(all.map(c=>c.check('.lineup')))
 for (const c of others){await c.click('exitRoom');await c.click('home')}
 await h.click('exitRoom')
}
async function finish(){
 const p=await create(pathToFileURL('dist/offline.html').href,1280,720)
 await p.click('setup');await p.click('target:0');await p.click('start');await p.press('Space')
 await p.check('.speed');await p.check('.point',6000)
 await p.check('.result-panel',55000);await p.snap('game-results',450)
 await p.click('again')
 await p.check('.service-prompt')
 assert.equal((await p.page.locator('#side1 b').textContent()),'0')
}
try{
 await ({local,multi,finish,four,keyboard}[process.argv[2]||'local'])()
 assert.equal(errors.length,0);console.log('ok')
} catch(err){
 for(const [i,c] of browser.contexts().entries())for(const page of c.pages()) {
   await page.screenshot({path:'test-results/issue'+i+'.png',timeout:3500}).catch(()=>{})
   console.log((await page.locator('body').textContent({timeout:1500}).catch(()=>''))?.slice(0,450))
 }
 console.error(err);process.exitCode=1
}finally{await browser.close();service?.kill('SIGTERM')}
process.exit(process.exitCode||0)
