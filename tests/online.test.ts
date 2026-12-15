import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { startOnline } from '../src/server/online'
import { TouchGame } from '../src/touch/game'
import { Layout, type Control } from '../src/touch/layout'
import { emptyInput } from '../src/game/model'
import { canStart, friendCodePattern, type ServerMessage } from '../src/game/protocol'
import { FriendClient, type Connector } from '../src/online/client'

const appId='wx'+'0'.repeat(16)
const phone=new Layout({width:780,height:390,pixelRatio:2})
const headers=(name:string)=>({'x-wx-appid':appId,'x-wx-openid':'fake-player-'+name})
const blank={read:()=>undefined,save:()=>{}}
const url=(port:number)=>'ws://127.0.0.1:'+port+'/play'
async function until(what:string, test:()=>boolean, ms=3600) {
  const stop=Date.now()+ms
  while (!test()) {
    if (Date.now()>stop) throw Error('Timeout: '+what)
    await delay(8)
  }
}
function mobile(port:number, name:string) {
  const messages:ServerMessage[]=[]
  const rooms:Connector={
    connect(events){
      const socket=new WebSocket(url(port),{headers:headers(name)})
      socket.on('error',events.closed)
      socket.on('close',events.closed)
      socket.on('message',buf=>{
        messages.push(JSON.parse(buf.toString()))
        events.message(buf.toString())
      })
      return {send:data=>socket.send(data),close:()=>socket.close()}
    }
  }
  const game=new TouchGame({...blank,rooms})
  game.act('friends')
  const tap=(action:Control)=>{
    const {x,y}=phone.pads.find(p=>p.action===action)!
    const contact={id:1,x,y}
    game.touch('start',[contact],phone,[])
    game.touch('end',[contact],phone,[])
  }
  const join=(code:string)=>{
    game.act('clear-code')
    for(const digit of code) game.act(`digit-${Number(digit)}`)
    game.act('join')
  }
  return {game,net:game.net,tap,join,messages}
}
function denied(port:number,options:WebSocket.ClientOptions,expected=403) {
  return new Promise<void>((resolve,reject)=>{
    const socket=new WebSocket(url(port),options)
    socket.once('open',()=>{socket.close();reject(Error('unexpected connection'))})
    socket.once('error',e=>String(e).includes(String(expected))?resolve():reject(e))
  })
}

test('cloud entry requires the configured app and WeChat identity, LAN and preview remain isolated',async t=>{
  await assert.rejects(startOnline({port:0,appId:''}),/WECHAT_APPID/)
  const cloud=await startOnline({port:0,loopback:true,appId})
  const preview=await startOnline({port:0,preview:'preview'})
  t.after(()=>Promise.all([cloud.close(),preview.close()]))
  const base='http://127.0.0.1:'+cloud.port
  assert.equal((await fetch(base+'/')).status,404)
  assert.equal(await (await fetch(base+'/healthz')).text(),'ok')
  assert.equal(await (await fetch('http://127.0.0.1:'+preview.port)).text(),'preview')
  await denied(cloud.port,{})
  await denied(cloud.port,{headers:{'x-wx-appid':appId}})
  await denied(cloud.port,{headers:{...headers('a'),'x-wx-appid':'invalid'}})
  await denied(preview.port,{origin:'http://localhost:10000'})
  const a=mobile(cloud.port,'one')
  a.game.act('create')
  await until('room created',()=>a.game.page==='lobby')
  assert.deepEqual(a.messages[0],{type:'hello',v:1,online:true,local:false,addresses:[]})
  assert.ok(!JSON.stringify(a.net.room).includes('fake-player'))
  const code=a.net.room!.code
  assert.match(code,friendCodePattern)
  const copy=mobile(cloud.port,'one')
  copy.join(code)
  await until('duplicate denied',()=>copy.net.status==='idle')
  assert.match(copy.net.notice,/已在房间/)
  const outsider=new WebSocket(url(cloud.port),{headers:headers('outsider')})
  const replies:ServerMessage[]=[]
  outsider.on('message',buf=>replies.push(JSON.parse(buf.toString())))
  await until('hello',()=>replies.length===1)
  outsider.send(JSON.stringify({type:'browse'}))
  const ticket=a.messages.find(m=>m.type==='welcome')!
  outsider.send(JSON.stringify({type:'resume',token:ticket.token,code}))
  await until('two rejections',()=>replies.length>=3)
  assert.deepEqual(replies.map(m=>m.type),['hello','notice','notice'])
  assert.ok(!JSON.stringify(replies).includes(ticket.token))
  assert.equal(a.net.host,true)
  outsider.close()
  a.game.act('leave')
  await until('room destroyed',()=>cloud.hub.tables.size===0)
})

test('two phones finish singles with opposite perspectives, return to the same room and play again',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const host=mobile(server.port,'a'), guest=mobile(server.port,'b')
  host.game.act('target-5'); host.game.act('next'); host.game.act('create')
  await until('singles',()=>host.game.page==='lobby')
  const code=host.net.room!.code
  guest.join(code==='111111'?'222222':'111111')
  await until('wrong code',()=>guest.net.status==='idle')
  assert.match(guest.net.notice,/未找到/)
  guest.join(code)
  await until('guest arrived',()=>guest.game.page==='lobby')
  assert.equal(guest.game.me,1)
  assert.equal(guest.game.team,1)
  assert.equal(guest.game.rules.venue,1)
  guest.game.act('ready')
  await until('both ready',()=>canStart(host.net.room!))
  host.game.act('begin')
  await until('both playing',()=>!!host.net.latest && !!guest.net.latest)
  assert.equal(guest.game.match,undefined)
  assert.equal(host.game.match,undefined)
  const table=server.hub.tables.get(code)!
  // Skip the first four points. The last rally, score and results are real server messages.
  table.game!.s.score[0]=4
  host.tap('auto')
  await until('opponent sees serve',()=>guest.net.latest!.hits===1)
  await until('two result screens',()=>host.game.page==='result'&&guest.game.page==='result',6500)
  assert.deepEqual(guest.game.state!.score,[5,0])
  assert.deepEqual(guest.game.state,host.game.state)
  assert.equal(host.game.state!.winner,host.game.team)
  assert.notEqual(guest.game.state!.winner,guest.game.team)
  host.game.act('again')
  await until('back to lobby',()=>guest.game.page==='lobby')
  assert.equal(guest.net.room!.seats[1]?.ready,false)
  guest.game.act('ready')
  await until('rematch ready',()=>canStart(host.net.room!))
  host.game.act('begin')
  await until('round 2',()=>guest.net.room?.round===2 && !!guest.net.latest)
  assert.deepEqual(guest.net.latest!.score,[0,0])
  assert.equal(guest.net.room?.code,code)
  host.net.send({type:'input',round:1,input:{...emptyInput(),hit:'smash',seq:8}})
  await delay(80)
  assert.equal(table.game!.controls[0].request,'')
  guest.game.act('home')
  await until('bot takeover',()=>host.net.room?.seats[1]?.bot===2)
  host.game.act('home')
  await until('match gone',()=>server.hub.tables.size===0)
})

test('four touch clients coordinate doubles, team swaps, host pause, resume, host handoff and bot takeover',async t=>{
  const server=await startOnline({port:0,loopback:true,appId,grace:950})
  t.after(()=>server.close())
  const peers=['a','b','c','d'].map(name=>mobile(server.port,name))
  const [a,b,c,d]=peers
  a.game.act('doubles'); a.game.act('create')
  await until('host',()=>a.game.page==='lobby')
  const code=a.net.room!.code
  b.join(code)
  await until('second seat',()=>b.game.page==='lobby')
  b.game.act('seat-2'); b.game.act('move-seat')
  await until('swap',()=>b.game.me===2)
  a.game.act('seat-1'); a.game.act('level-3')
  await until('bot',()=>a.net.room?.seats[1]?.bot===3)
  a.game.act('fill')
  await until('fill',()=>b.net.room?.seats[3]?.bot===2)
  b.game.act('ready')
  await until('ready',()=>canStart(a.net.room!))
  for(const i of [1,3]){
    a.game.act(`seat-${i}`); a.game.act('level-0')
    await until('vacant',()=>a.net.room?.seats[i]===null)
  }
  assert.equal(canStart(a.net.room!),false)
  c.join(code)
  await until('opponent',()=>c.game.me===1)
  d.join(code)
  await until('4 players',()=>d.game.me===3 && b.net.room?.seats[2]?.ready===false)
  assert.deepEqual(peers.map(p=>p.game.me),[0,2,1,3])
  assert.deepEqual(peers.map(p=>p.game.team),[0,0,1,1])
  for(const p of [b,c,d])p.game.act('ready')
  await until('all ready',()=>canStart(a.net.room!))
  a.game.act('begin')
  await until('4 screens',()=>peers.every(p=>p.game.page==='playing'))
  a.tap('clear')
  await until('same rally',()=>peers.every(p=>p.net.latest?.hits===1))
  const m=server.hub.tables.get(code)!.game!
  // A dash requires movement. On the orange side right should move towards -X.
  const stick={id:0,x:phone.pads[0].x+46,y:phone.pads[0].y}
  d.game.touch('start',[stick],phone,[])
  d.tap('dash')
  await until('only seat 3 dashes',()=>m.s.players[3].cool>0)
  assert.equal(m.s.players[0].cool,0)
  assert.ok(m.s.players[3].vx<0)
  d.game.touch('end',[stick],phone,[])
  a.game.act('pause')
  await until('paused for everyone',()=>peers.every(p=>p.net.room?.paused))
  assert.match(b.game.waiting,/暂停/)
  assert.equal(m.controls[3].input.dash,1)
  assert.equal(m.controls[0].input.seq,1)
  const tick=m.s.tick
  await delay(70)
  assert.equal(m.s.tick,tick)
  a.game.act('resume')
  await until('running',()=>peers.every(p=>!p.net.frozen))
  const id=c.net.id
  c.game.hide()
  await until('disconnect',()=>a.net.room!.waiting.length===1)
  const stopped=m.s.tick
  await delay(60)
  assert.equal(m.s.tick,stopped)
  c.net.show()
  await until('back in game',()=>peers.every(p=>!p.net.frozen))
  assert.equal(c.net.id,id)
  assert.equal(c.game.me,1)
  assert.equal(c.game.page,'playing')
  a.game.act('home')
  await until('new host',()=>c.net.host && c.net.room?.seats[0]?.bot===2)
  d.game.hide()
  await until('replacement',()=>b.net.room?.seats[3]?.bot===2)
  d.net.show()
  await until('expired',()=>d.game.page==='friends')
  assert.match(d.net.notice,/超时|已关闭/)
  b.game.act('home'); c.game.act('home')
  await until('cleanup',()=>server.hub.tables.size===0)
})

test('missing config, cancelled dial and a late callback cannot affect solo play',()=>{
  const local=new TouchGame(blank)
  local.act('friends');local.act('create')
  assert.match(local.net.notice,/未配置/)
  local.act('back');local.act('play')
  assert.equal(local.page,'playing')
  assert.ok(local.match)
  let closed=0, sent=0
  let callbacks!:Parameters<Connector['connect']>[0]
  const net=new FriendClient({
    connect(events){
      callbacks=events
      return {send(){sent++},close(){closed++}}
    }
  },()=>{})
  net.join('123456')
  net.leave()
  callbacks.message('{"type":"hello","v":1,"online":true}')
  callbacks.closed()
  assert.equal(net.status,'idle')
  assert.equal(closed,1)
  assert.equal(sent,0)
  net.join('123456')
  net.tick(Date.now()+13000)
  assert.equal(net.status,'idle')
  assert.equal(closed,2)
  assert.match(net.notice,/无法连接/)
})
