// The only cloud substitute is the WeChat gateway. Two actual game bundles
// use real WebSockets with independent identities against the packaged server.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { WebSocket } from 'ws'
import { touchBundle } from './touch-bundle.mjs'
import { bootWx } from './wx-test-host.mjs'

const output='test-results/online'
mkdirSync(output,{recursive:true})
const appId='wx'+'0'.repeat(16), config={env:'test-local',service:'badminton'}
const bundle=await touchBundle('wechat/src/main.ts',['wechat/src/compat.ts'],{__WX_CLOUD__:JSON.stringify(config)})
const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--mute-audio'
]})
const errors=[], processes=[]
async function run(entry,pattern) {
  const proc=spawn(process.execPath,[entry],{env:{...process.env,WECHAT_APPID:appId,HOST:'127.0.0.1',PORT:'0'}})
  processes.push(proc)
  proc.stderr.on('data',chunk=>errors.push(String(chunk)))
  const [chunk]=await once(proc.stdout,'data',{signal:AbortSignal.timeout(6000)})
  return Number(String(chunk).match(pattern)[1])
}

async function device(port,user) {
  const p=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1.5})
  p.on('pageerror',e=>errors.push(e.message))
  const sockets=new Map()
  const calls=[]
  await p.exposeFunction('openRoomSocket',(key,settings)=>{
    calls.push(settings)
    const socket=new WebSocket('ws://127.0.0.1:'+port+settings.path,{headers:{
      'x-wx-appid':appId,'x-wx-openid':'test-player-'+user
    }})
    sockets.set(key,socket)
    const dispatch=(kind,data)=>p.evaluate(([id,kind,data])=>globalThis.notifySocket(id,kind,data),
      [key,kind,data]).catch(e=>{ if(!p.isClosed())errors.push(e.message) })
    socket.on('message',buf=>dispatch('message',buf.toString()))
    socket.on('error',()=>dispatch('error'))
    socket.on('close',()=>{sockets.delete(key);dispatch('close')})
  })
  await p.exposeFunction('roomSend',(key,data)=>sockets.get(key)?.send(data))
  await p.exposeFunction('roomClose',key=>sockets.get(key)?.close())
  await bootWx(p,bundle,async page=>page.evaluate(()=>{
    let next=0
    const listeners=new Map()
    const wx=globalThis.hostArgs[0]
    globalThis.soundClips=0
    wx.createWebAudioContext=()=>{
      const ctx=new AudioContext()
      const create=ctx.createBufferSource.bind(ctx)
      ctx.createBufferSource=()=>{
        const source=create(), start=source.start.bind(source)
        source.start=(...args)=>{
          if(source.buffer?.duration===.25)globalThis.soundClips++
          start(...args)
        }
        return source
      }
      return ctx
    }
    globalThis.notifySocket=(key,type,data)=>{
      listeners.get(key)?.[type]?.({data})
      if(type==='close')listeners.delete(key)
    }
    wx.cloud={
      init(options){globalThis.cloudInit=options},
      async connectContainer(settings) {
        const key=++next, events={}
        listeners.set(key,events)
        void globalThis.openRoomSocket(key,settings)
        return {socketTask:{
          onMessage(f){events.message=f},onClose(f){events.close=f},onError(f){events.error=f},
          send({data}){void globalThis.roomSend(key,data)},close(){void globalThis.roomClose(key)}
        }}
      }
    }
  }))
  const choose=(...words)=>p.evaluate(words=>{for(const name of words)globalThis.probe.choose(name)},words)
  const wait=async word=>{
    try {
      await p.waitForFunction(word=>{
        const g=globalThis.probe
        g.step()
        return g.status().labels.includes(word)
      },word,{timeout:8500,polling:65})
    } catch(e){
      throw Error('Expected '+word+' on '+user+'; got '+JSON.stringify(await p.evaluate(()=>globalThis.probe.status()))+' '+e.message)
    }
  }
  const capture=name=>p.screenshot({path:output+'/'+name+'.png'})
  return {p,choose,wait,capture,calls}
}

async function cloudSession() {
  const port=await run('dist/cloudrun/server.cjs',/端口 (\d+)/)
  const base='http://127.0.0.1:'+port
  assert.equal(await (await fetch(base+'/healthz')).text(),'ok')
  const a=await device(port,'home'), b=await device(port,'away')
  await a.choose('好友对战','双打  2V2','5 分')
  await a.capture('create')
  assert.equal(a.calls.length,0)
  await a.choose('创建房间')
  await a.wait('房间码')
  const code=await a.p.evaluate(()=>globalThis.probe.status().labels.find(s=>/^\d{6}$/.test(s)))
  assert.match(code,/^[1-9]\d{5}$/)
  await b.choose('好友对战','2','0','删除','清空',...code)
  await b.capture('join')
  await b.choose('加入房间')
  await b.wait('准备')
  await a.wait('球友2')
  await a.choose('机器人补齐')
  await b.wait('小满')
  await b.choose('准备')
  await a.wait('开始比赛')
  await a.capture('room')
  for(const phone of [a,b]){
    assert.deepEqual(phone.calls,[{config:{env:config.env},service:config.service,path:'/play'}])
    assert.deepEqual(await phone.p.evaluate(()=>globalThis.cloudInit),{env:config.env,traceUser:false})
  }
  await a.choose('开始比赛')
  await Promise.all([a.wait('点击右侧「发球」'),b.wait('准备接发球')])
  await b.capture('orange')
  await a.choose('发球')
  await Promise.all([a.wait('击球'),b.wait('击球')])
  await a.p.evaluate(()=>globalThis.probe.tap(668,32))
  await b.wait('房主已暂停比赛')
  for (const phone of [a,b]) assert.equal(await phone.p.evaluate(()=>globalThis.soundClips),1)
  await a.choose('击球音效')
  await a.wait('经典音效')
  await a.choose('经典音效')
  await a.wait('真实挥拍')
  assert.equal(await a.p.evaluate(()=>globalThis.soundClips),2)
  await a.choose('继续比赛')
  await b.wait('冲刺')
  await b.p.evaluate(()=>globalThis.probe.fire('Hide'))
  await a.wait('等待球友重连')
  await b.p.evaluate(()=>globalThis.probe.fire('Show'))
  await a.wait('冲刺')
  await b.wait('冲刺')
  assert.equal(b.calls.length,2)
  for (const phone of [a,b]) {
    assert.deepEqual(await phone.p.evaluate(()=>globalThis.probe.status().problems),[])
    await phone.p.close()
  }
  console.log('Cloud bundle: two wx clients, room code, ready, opposite HUDs, sound, pause and resume OK')
}

async function previewWindow(port) {
  const p=await browser.newPage({viewport:{width:740,height:360},isMobile:true,hasTouch:true})
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>{
    const context=CanvasRenderingContext2D.prototype
    const text=context.fillText, clear=context.clearRect
    globalThis.buttons={}
    context.clearRect=function(...args){globalThis.buttons={};return clear.apply(this,args)}
    context.fillText=function(value,x,y,...args){
      const m=this.getTransform()
      globalThis.buttons[value]=[(m.a*x+m.c*y+m.e)*innerWidth/this.canvas.width,(m.b*x+m.d*y+m.f)*innerHeight/this.canvas.height]
      return text.call(this,value,x,y,...args)
    }
  })
  await p.goto('http://127.0.0.1:'+port+'/')
  const wait=text=>p.waitForFunction(label=>!!globalThis.buttons[label],text,{timeout:8000})
  const click=async text=>{
    await wait(text)
    await p.touchscreen.tap(...await p.evaluate(label=>globalThis.buttons[label],text))
  }
  await click('好友对战')
  return {p,click,wait}
}
async function previewSession() {
  const port=await run('dist/preview.cjs',/127\.0\.0\.1:(\d+)/)
  const a=await previewWindow(port), b=await previewWindow(port)
  await a.click('双打  2V2')
  await a.click('创建房间')
  await a.wait('房间码')
  const code=await a.p.evaluate(()=>Object.keys(globalThis.buttons).find(k=>/^\d{6}$/.test(k)))
  assert.match(code,/^[1-9]\d{5}$/)
  for (const digit of code) await b.click(digit)
  await b.click('加入房间')
  await a.wait('球友2')
  await a.click('加机器人')
  await a.click('高手')
  await a.wait('小满')
  await a.click('机器人补齐')
  await b.wait('晴川')
  await b.click('准备')
  await a.click('开始比赛')
  await Promise.all([a.wait('发球'),b.wait('准备接发球')])
  await a.p.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await a.click('发球')
  await b.wait('击球')
  for(const {p} of [a,b]){
    assert.equal(await p.locator('output').innerText(),'')
    await p.close()
  }
  console.log('Loopback preview: two windows, live touch, choose bot skill, blur and serve OK')
}
try {
  await cloudSession()
  await previewSession()
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  for(const child of processes) {
    if(child.exitCode!==null)continue
    const exited=once(child,'exit')
    child.kill('SIGTERM')
    await exited
  }
  if(errors.length)console.error(errors)
}
