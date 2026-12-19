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
import { mockSocial, recordSession } from './test-records.mjs'

const output='test-results/online'
mkdirSync(output,{recursive:true})
const appId='wx'+'0'.repeat(16), config={env:'test-local',service:'badminton'}
const bundle=await touchBundle('wechat/src/main.ts',['wechat/src/compat.ts'],{__WX_CLOUD__:JSON.stringify(config)})
const browser=await chromium.launch({channel:'chrome',headless:true,args:[
  '--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--mute-audio'
]})
const errors=[], processes=[]
async function run(entry,pattern) {
  const proc=spawn(process.execPath,[entry],{env:{WECHAT_APPID:appId,HOST:'127.0.0.1',PORT:'0',RECORDS_DRIVER:'memory',DRAIN_SECONDS:'0'}})
  processes.push(proc)
  proc.stderr.on('data',chunk=>errors.push(String(chunk)))
  const [chunk]=await once(proc.stdout,'data',{signal:AbortSignal.timeout(6000)})
  return Number(String(chunk).match(pattern)[1])
}

async function device(port,user,boot={}) {
  const p=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1.5})
  p.on('pageerror',e=>errors.push(e.message))
  const sockets=new Map()
  const calls=[]
  let looks=[]
  await p.exposeFunction('openRoomSocket',(key,settings)=>{
    calls.push(settings)
    const socket=new WebSocket('ws://127.0.0.1:'+port+settings.path,{headers:{
      'x-wx-appid':appId,'x-wx-openid':'test-player-'+user
    }})
    sockets.set(key,socket)
    const dispatch=(kind,data)=>p.evaluate(([id,kind,data])=>globalThis.notifySocket(id,kind,data),
      [key,kind,data]).catch(e=>{ if(!p.isClosed())errors.push(e.message) })
    socket.on('message',buf=>{
      const msg=JSON.parse(buf.toString())
      if(msg.room?.seats)looks=msg.room.seats.map(s=>s?.outfit)
      dispatch('message',buf.toString())
    })
    socket.on('error',()=>dispatch('error'))
    socket.on('close',()=>{sockets.delete(key);dispatch('close')})
  })
  await p.exposeFunction('roomSend',(key,data)=>sockets.get(key)?.send(data))
  await p.exposeFunction('roomClose',key=>sockets.get(key)?.close())
  await bootWx(p,bundle,async page=>{
    if(boot.social)await mockSocial(page)
    await page.evaluate(({query,marker})=>{
    let next=0
    const listeners=new Map()
    const wx=globalThis.hostArgs[0]
    const report=wx.showModal
    wx.showModal=options=>{
      if(!options.editable)return report(options)
      globalThis.nameDialog=options
    }
    if(query)wx.getLaunchOptionsSync=()=>({query})
    if(marker){
      globalThis.probe.advanceTo(marker.at+700)
      wx.setStorageSync('feather-room-v1',marker)
    }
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
    },boot)
  })
  const choose=(...words)=>p.evaluate(words=>{for(const name of words)globalThis.probe.choose(name)},words)
  if (boot.query || boot.marker) {
    const {labels,data}=await p.evaluate(()=>globalThis.probe.status())
    assert.ok(!labels.includes('更新公告'))
    assert.equal(data['feather-announcement-v1'],undefined)
  } else {
    assert.equal(calls.length,0,'announcements work without a server connection')
    await choose('知道了')
  }
  const wait=async word=>{
    try {
      await p.waitForFunction(word=>{
        const g=globalThis.probe
        g.step()
        return g.status().labels.includes(word)
      },word,{timeout:8500,polling:65})
    } catch(e){
      throw Error('Expected '+word+' on '+user+'; got '+JSON.stringify(await p.evaluate(()=>globalThis.probe.status().labels))+' '+e.message)
    }
  }
  const capture=name=>p.screenshot({path:output+'/'+name+'.png'})
  const edit=async (label,name,expected='')=>{
    await choose(label)
    const initial=await p.evaluate(value=>{
      const dialog=globalThis.nameDialog
      if(!dialog)throw Error('Missing editable nickname dialog')
      globalThis.nameDialog=undefined
      dialog.success(value===null?{confirm:false,cancel:true,content:''}:{confirm:true,content:value})
      return dialog.content
    },name)
    assert.equal(initial,expected)
    await p.evaluate(()=>globalThis.probe.step())
  }
  return {p,choose,wait,capture,calls,edit,looks:()=>looks}
}

async function playEleven(a,b,capture){
  await Promise.all([a.wait('单打 · 11 分'),b.wait('单打 · 11 分')])
  const first=await a.p.evaluate(()=>globalThis.probe.status().labels.includes('点击右侧「发球」'))
  const winner=first?a:b,loser=first?b:a
  await winner.capture(capture)
  // No score injection. Each point follows an actual touch, flight and landing.
  for(let i=0;i<11;i++){
    await winner.wait('点击右侧「发球」')
    if(i===5)await winner.wait('5')
    await winner.choose('发球')
    await winner.wait('我方得分  +1')
  }
  await Promise.all([winner.wait('比赛胜利'),loser.wait('再接再厉')])
  await Promise.all([winner.wait('11'),loser.wait('11')])
  return {winner,loser,first}
}

async function arenaSession(port){
  const a=await device(port,'rank-one'), b=await device(port,'rank-two')
  await a.capture('home-v5')
  await a.choose('在线匹配')
  await a.wait('11 分制  ·  轻松热身')
  await a.wait('11 分制  ·  争夺段位')
  await a.capture('arena-quick')
  await a.choose('排位规则')
  await a.wait('王者')
  await a.capture('arena-rules')
  await a.choose('知道了')
  await a.choose('双打  2V2','开始匹配')
  await a.wait('已找到 1 / 4 人')
  await a.capture('arena-queue')
  await a.choose('取消匹配','单打  1V1')
  await b.choose('在线匹配')
  await Promise.all([a.choose('开始匹配'),b.choose('开始匹配')])
  await Promise.all([a.wait('确认参赛'),b.wait('确认参赛')])
  await Promise.all([a.choose('确认参赛'),b.choose('确认参赛')])
  const quick=await playEleven(a,b,'arena-quick-play')
  await Promise.all([a.wait('快速匹配不计积分'),b.wait('快速匹配不计积分')])
  await quick.winner.capture('arena-quick-result')
  await Promise.all([a.choose('返回匹配'),b.choose('返回匹配')])
  await Promise.all([a.wait('开始匹配'),b.wait('开始匹配')])
  console.log('Quick singles: continued beyond 5 points, finished 11-0 without ranked points or record opt-in')
  for(const phone of [a,b]){
    await phone.choose('排位赛')
    await phone.wait('去开启战绩')
    await phone.choose('去开启战绩')
    await phone.wait('仅自己可见')
    await phone.choose('仅自己可见')
    await phone.wait('近 0 场')
    await phone.p.evaluate(()=>globalThis.probe.tap(668,37))
    await phone.wait('1000 分')
    if(phone===a)await a.capture('arena-rank')
    await phone.choose('开始匹配')
  }
  await Promise.all([a.wait('确认参赛'),b.wait('确认参赛')])
  await a.capture('arena-confirm')
  await a.choose('确认参赛')
  await a.wait('已确认 1 / 2 人')
  await b.choose('确认参赛')
  await b.wait('排位赛 · 即将开赛')
  await b.capture('arena-countdown')
  await Promise.all([a.wait('高远'),b.wait('高远')])
  await a.p.evaluate(()=>globalThis.probe.tap(230,31))
  await a.choose('退出比赛')
  await a.capture('arena-quit')
  await a.choose('返回首页')
  await b.wait('其他玩家退赛，你的积分不变')
  await b.capture('arena-result')
  await b.choose('返回匹配')
  await b.wait('1000 分')
  await a.choose('在线匹配')
  await a.wait('984 分')
  await a.capture('arena-rank-change')
  await Promise.all([a.choose('开始匹配'),b.choose('开始匹配')])
  await Promise.all([a.wait('确认参赛'),b.wait('确认参赛')])
  await Promise.all([a.choose('确认参赛'),b.choose('确认参赛')])
  const {winner,loser,first}=await playEleven(a,b,'arena-play')
  const gain=first?17:15
  const winPoints=(first?984:1000)+gain, lossPoints=(first?1000:984)-gain
  await Promise.all([winner.wait('青铜   '+winPoints+' 分    +'+gain),loser.wait('青铜   '+lossPoints+' 分    -'+gain)])
  await winner.capture('arena-win')
  await winner.choose('返回匹配')
  await winner.wait(winPoints+' 分')
  await winner.wait('+'+gain)
  await winner.choose('双打  2V2')
  await winner.wait('1000 分')
  for(const phone of [a,b]){
    assert.deepEqual((await phone.p.evaluate(()=>globalThis.probe.status())).problems,[])
    await phone.p.close()
  }
  console.log('Matchmaking: cancel doubles, private ranked opt-in, both confirm, withdrawal, 11-point singles, Elo and independent doubles ratings OK')
}

async function cloudSession() {
  const port=await run('dist/cloudrun/server.cjs',/端口 (\d+)/)
  const base='http://127.0.0.1:'+port
  assert.equal(await (await fetch(base+'/healthz')).text(),'ok')
  assert.equal((await fetch(base+'/healthz')).headers.get('x-badminton-records'),'memory')
  await arenaSession(port)
  await recordSession(port,device)
  const a=await device(port,'home'), b=await device(port,'away')
  await a.choose('装扮','小葵','小麦','夜翼','霓虹','星冠','保存装扮')
  assert.equal(a.calls.length,0,'wardrobe works offline')
  await a.choose('好友对战','双打  2V2','5 分')
  await a.wait('V0.8.0')
  await b.choose('对战设置','操作设置','45 帧','完成','完成')
  await a.capture('create')
  await a.edit('设置昵称','<script>')
  await a.wait('1–8 个汉字、字母或数字，留空自动取名')
  await a.edit('设置昵称','蓝羽')
  await a.edit('蓝羽',null,'蓝羽')
  await a.wait('蓝羽')
  await a.capture('nickname')
  assert.equal(a.calls.length,0)
  await a.choose('创建房间')
  await a.wait('房间码')
  const code=await a.p.evaluate(()=>globalThis.probe.status().labels.find(s=>/^\d{6}$/.test(s)))
  assert.match(code,/^[1-9]\d{5}$/)
  await a.capture('invite')
  await a.choose('邀请好友')
  const card=await a.p.evaluate(()=>globalThis.probe.status().shares[0])
  assert.ok(!JSON.stringify(card).includes('蓝羽'))
  assert.deepEqual(card,await a.p.evaluate(()=>globalThis.probe.fire('ShareAppMessage')))
  assert.equal(card.imageUrl,'share.png')
  assert.match(card.query,/^room=\d{6}&invite=[a-f0-9]{16}$/)
  const query=Object.fromEntries(new URLSearchParams(card.query))
  assert.equal(query.room,code)
  const c=await device(port,'cold',{query})
  await c.wait('准备')
  await c.wait('蓝羽')
  await c.edit('修改昵称','蓝羽')
  await a.wait('蓝羽·2')
  await c.p.evaluate(query=>globalThis.probe.fire('Show',{query}),query)
  assert.equal(c.calls.length,1)
  await c.choose('离开房间')
  await c.p.close()
  await a.wait('等待球友')
  await b.choose('好友对战','2','0','删除','清空',...code)
  await b.capture('join')
  await b.choose('加入房间')
  await b.wait('准备')
  await a.wait('球友1') // The host has a custom name, so 1 is the first free alias.
  await b.edit('修改昵称','小林')
  await a.wait('小林')
  assert.equal(await b.p.evaluate(()=>globalThis.probe.status().data['badminton.touch.v1'].nickname),'小林')
  await b.choose('离开房间')
  await b.p.evaluate(query=>globalThis.probe.fire('Show',{query}),query)
  await b.wait('准备')
  await a.wait('小林')
  await a.choose('机器人补齐')
  await b.wait('小满')
  assert.deepEqual(b.looks()[0],{character:2,tone:2,jersey:3,racket:2,skin:3})
  await b.choose('装扮','夏晴','疾电','青柠','新芽')
  await b.capture('away-preview')
  await b.choose('保存装扮','准备')
  await a.wait('开始比赛')
  await a.capture('room')
  assert.deepEqual(a.looks()[1],{character:1,tone:0,jersey:1,racket:1,skin:1})
  assert.deepEqual(b.looks(),a.looks())
  for(const phone of [a,b]){
    assert.equal(phone.calls.length,phone===a?1:2)
    for(const call of phone.calls)assert.deepEqual(call,{config:{env:config.env},service:config.service,path:'/play'})
    assert.deepEqual(await phone.p.evaluate(()=>globalThis.cloudInit),{env:config.env,traceUser:false})
  }
  await a.choose('开始比赛')
  await Promise.all([a.wait('点击右侧「发球」'),b.wait('准备接发球')])
  await Promise.all([a.wait('小林'),b.wait('蓝羽'),b.wait('我 · 小林')])
  await a.capture('blue')
  await b.capture('orange')
  await a.choose('发球')
  // The receiver already has an action labelled 击球 before service. Its
  // stroke readout only says 发球 once the server has registered contact.
  await Promise.all([a.wait('击球'),b.wait('发球')])
  for (const [i,phone] of [a,b].entries()) {
    const played=await phone.p.evaluate(()=>({count:globalThis.soundClips,labels:globalThis.probe.status().labels}))
    assert.equal(played.count,1,'Audio after serve on phone '+i+' with '+played.labels.join(' / '))
  }
  await a.p.evaluate(()=>globalThis.probe.tap(230,31))
  await b.wait('房主已暂停比赛')
  await a.choose('操作设置','30 帧','完成')
  assert.deepEqual(await a.p.evaluate(()=>globalThis.probe.status().frameRates),[60,30])
  assert.deepEqual(await b.p.evaluate(()=>globalThis.probe.status().frameRates),[60,45])
  for (const phone of [a,b]) assert.equal(await phone.p.evaluate(()=>globalThis.soundClips),1)
  await a.choose('击球音效')
  await a.wait('经典音效')
  await a.choose('经典音效')
  await a.wait('真实挥拍')
  assert.equal(await a.p.evaluate(()=>globalThis.soundClips),2)
  await a.choose('继续比赛')
  await b.wait('高远')
  await b.p.evaluate(()=>globalThis.probe.fire('Hide'))
  await a.wait('等待球友重连')
  await a.capture('waiting')
  await b.p.evaluate(()=>globalThis.probe.fire('Show'))
  for(const n of ['3','2','1']){
    await Promise.all([a.wait(n),b.wait(n)])
    if(n==='3')await Promise.all([a.wait('球友已重连 · 即将继续'),b.wait('已回原位 · 由你操作')])
    if(n==='2')await Promise.all([a.capture('countdown'),b.capture('reclaimed')])
  }
  await Promise.all([a.wait('高远'),b.wait('高远')])
  assert.deepEqual(await b.p.evaluate(()=>globalThis.probe.status().frameRates),[60,45,45])
  assert.equal(b.calls.length,3)
  const marker=await b.p.evaluate(()=>{globalThis.probe.fire('Hide');return globalThis.probe.status().data['feather-room-v1']})
  assert.deepEqual(Object.keys(marker).sort(),['at','code','id'])
  await a.wait('等待球友重连')
  const reboot=await device(port,'away',{marker})
  await Promise.all([a.wait('3'),reboot.wait('3')])
  assert.equal(await reboot.p.evaluate(()=>globalThis.soundClips),0,'a recovered frame must not play the previous contact')
  await Promise.all([a.wait('高远'),reboot.wait('高远')])
  await reboot.wait('我 · 小林')
  await reboot.p.evaluate(()=>globalThis.probe.fire('NetworkStatusChange',{isConnected:false,networkType:'none'}))
  await a.wait('等待球友重连')
  await reboot.p.evaluate(()=>globalThis.probe.fire('NetworkStatusChange',{isConnected:true,networkType:'4g'}))
  await Promise.all([a.wait('3'),reboot.wait('3')])
  await Promise.all([a.wait('高远'),reboot.wait('高远')])
  for (const phone of [a,b,reboot]) {
    assert.deepEqual(await phone.p.evaluate(()=>globalThis.probe.status().problems),[])
    await phone.p.close()
  }
  console.log('Cloud bundle: cold/warm invitations, room code, ready, HUDs, sound, foreground, 3-2-1, cold rejoin and network change OK')
  await nicknameSession(port)
}

async function nicknameSession(port) {
  const names=['快乐打球的小飞侠','快乐打球的小飞侠','橙子要打羽毛球呀','一拍定胜负的小熊']
  const devices=[]
  for(const [i,name] of names.entries()){
    const player=await device(port,'nick'+i)
    devices.push(player)
    const looks=[
      ['凌风','暖杏','疾电','青柠','新芽'],['阿焰','棕褐','经典','原装','原色'],
      ['小葵','小麦','逐浪','霓虹','樱花'],['夏晴','浅桃','夜翼','黑金','星冠']
    ]
    await player.choose('装扮',...looks[i],'保存装扮','好友对战')
    await player.edit('设置昵称',name)
  }
  const [a,b,c,d]=devices
  await a.choose('双打  2V2','创建房间')
  await a.wait('房间码')
  const code=await a.p.evaluate(()=>globalThis.probe.status().labels.find(s=>/^\d{6}$/.test(s)))
  for(const player of [b,c,d]){
    await player.choose(...code,'加入房间')
    await player.wait('准备')
    await player.choose('准备')
  }
  await a.wait('开始比赛')
  await b.wait(names[1]+'·2')
  await b.capture('long-lobby')
  for(const p of devices)assert.deepEqual(p.looks().map(o=>o.character),[0,3,2,1])
  await a.choose('开始比赛')
  await Promise.all(devices.map(p=>p.wait('高远')))
  await a.capture('long-blue')
  await b.capture('long-orange')
  for(const [i,player] of devices.entries()){
    const {labels,problems}=await player.p.evaluate(()=>globalThis.probe.status())
    assert.deepEqual(problems,[])
    names.forEach((n,j)=>assert.ok(labels.includes((i===j?'我 · ':'')+n+(j===1?'·2':'')),labels.join(' / ')))
  }
  await Promise.all(devices.map(player=>player.p.close()))
  console.log('Four devices: long nicknames and duplicate suffixes visible from both sides')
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
  await click('知道了')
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
