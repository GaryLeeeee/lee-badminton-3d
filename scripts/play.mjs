import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
const output='test-results/match'
mkdirSync(output,{recursive:true})
const page=await browser.newPage({viewport:{width:1600,height:960}})
const errors=[]
page.on('pageerror',e=>{errors.push(e);console.error(e)})
let number=0
const snap=async(name)=>page.screenshot({path:output+'/'+name+'.png',timeout:6500})
const click=async(act)=>page.locator('[data-act="'+act+'"]').last().click()
try{
  await page.goto(pathToFileURL('dist/offline.html').href)
  await page.waitForSelector('#loading.done',{state:'attached',timeout:10000})
  await page.waitForTimeout(750)
  await snap('menu')
  await click('mode:1')
  await click('setup');await click('target:0')
  await page.locator('[data-select="localbot:1"]').selectOption('1')
  await page.locator('[data-select="localbot:3"]').selectOption('1')
  await click('start')
  await page.waitForSelector('.service-prompt')
  await snap('intro')
  const saved=new Set()
  await page.exposeFunction('reportKey',async msg=>{
    console.log('Key',msg)
    if(saved.has(msg)||number>=15)return
    saved.add(msg)
    if(!msg.includes('serve')){
      const n=number++
      await page.waitForTimeout(msg.includes('KeyL')?175:350)
      await snap('play'+n).catch(()=>{})
    }
  })
  await page.evaluate(()=>{
    const tap=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
    let hits=0, n=0,ready=true,serve=true
    const tick=()=>{
      const servePrompt=document.querySelector('.service-prompt:not([hidden])')
      const hint=document.querySelector('.swing-tip:not([hidden])')
      if(servePrompt?.textContent.includes('空格') && !servePrompt.textContent.includes('等待') && serve){
        serve=false; n++
        window.reportKey('serve '+n)
        tap('Space',true);tap('Space',false)
      }else if(!servePrompt)serve=true
      if(hint&&ready){
        const key=['KeyL','KeyK','KeyL','KeyJ','KeyL'][hits++%5]
        const side=hits%2?'KeyA':'KeyD'
        ready=false
        window.reportKey(key+' '+hits)
        tap(side,true);tap(key,true);tap(key,false);tap(side,false)
      } else if(!hint)ready=true
      if(!document.querySelector('.result-panel'))requestAnimationFrame(tick)
    }
    tick()
  })
  await page.waitForSelector('.result-panel',{timeout:210000})
  await page.waitForTimeout(450)
  await snap('final')
  console.log(await page.locator('.result-panel').innerText())
  if(errors.length)throw errors[0]
  await click('again');await page.waitForSelector('.service-prompt')
  console.log('MATCH FINISHED')
}finally{await browser.close()}
process.exit(0)
