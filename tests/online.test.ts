import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { startOnline } from '../src/server/online'
import { MemoryRecords, type RecordStore } from '../src/server/records'
import { TouchGame } from '../src/touch/game'
import { Layout, type Control } from '../src/touch/layout'
import { emptyInput } from '../src/game/model'
import { defaultOutfit, originals, type Outfit } from '../src/game/outfit'
import { pack } from '../src/game/frames'
import { Match } from '../src/game/sim'
import { canStart, friendCodePattern, type ServerMessage } from '../src/game/protocol'
import { FriendClient, type Connector, type RecoveryStore } from '../src/online/client'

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
function mobile(port:number, name:string,recovery?:RecoveryStore,nickname='') {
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
  let edited:string|undefined
  const game=new TouchGame({...blank,rooms,recovery,read:()=>({nickname}),editNickname:async()=>edited})
  const rename=(next?:string)=>{edited=next;game.act('nickname')}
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
  return {game,net:game.net,tap,join,rename,messages}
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
  const health=await fetch(base+'/healthz')
  assert.equal(await health.text(),'ok')
  assert.equal(health.headers.get('x-badminton-version'),'0.8.0')
  assert.equal(health.headers.get('x-badminton-features'),'nicknames,arena,outfits')
  assert.equal(health.headers.get('x-badminton-records'),'off')
  assert.equal(await (await fetch('http://127.0.0.1:'+preview.port)).text(),'preview')
  await denied(cloud.port,{})
  await denied(cloud.port,{headers:{'x-wx-appid':appId}})
  await denied(cloud.port,{headers:{...headers('a'),'x-wx-appid':'invalid'}})
  await denied(preview.port,{origin:'http://localhost:10000'})
  const a=mobile(cloud.port,'one')
  a.game.act('create')
  await until('room created',()=>a.game.page==='lobby')
  assert.deepEqual(a.messages[0],{type:'hello',v:1,online:true,local:false,addresses:[],arena:true})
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

test('nicknames follow friends across cards, codes, team changes, lobby edits and reconnects',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const a=mobile(server.port,'a',undefined,'蓝羽'), b=mobile(server.port,'b',undefined,'蓝羽')
  const c=mobile(server.port,'c',undefined,'蓝羽'), d=mobile(server.port,'d')
  a.game.act('doubles');a.game.act('create')
  await until('named host',()=>a.net.room?.seats[0]?.name==='蓝羽')
  const {code,invite}=a.net.room!
  assert.ok(a.net.room?.nicknames)
  b.game.openInvite({room:code,invite})
  await until('duplicate joined by card',()=>b.net.room?.seats[1]?.name==='蓝羽·2')
  c.join(code)
  await until('duplicate joined by code',()=>c.net.room?.seats[2]?.name==='蓝羽·3')
  b.game.act('seat-3');b.game.act('move-seat')
  await until('name follows moved seat',()=>a.net.room?.seats[3]?.name==='蓝羽·2')
  d.join(code)
  await until('auto alias',()=>c.net.room?.seats[1]?.name==='球友1')
  assert.equal(b.game.prefs.nickname,'蓝羽')
  d.game.act('ready')
  await until('ready',()=>!!a.net.room?.seats[1]?.ready)
  d.rename('小林')
  await until('edit sent to every device',()=>[a,b,c,d].every(p=>p.net.room?.seats[1]?.name==='小林'))
  assert.equal(a.net.room?.seats[1]?.ready,true)
  assert.equal(a.net.room?.seats[0]?.name,'蓝羽')
  b.rename('  ')
  await until('clearing uses a unique automatic alias',()=>a.net.room?.seats[3]?.name==='球友1')
  c.net.send({type:'rename',name:'<bad>\u202e'})
  await until('server rejected invalid name',()=>!!c.net.notice)
  assert.equal(a.net.room?.seats[2]?.name,'蓝羽·3')
  assert.ok(!JSON.stringify(a.messages).includes('<bad>'))
  c.game.act('ready');b.game.act('ready')
  await until('start',()=>canStart(a.net.room!))
  a.game.act('begin')
  await until('four playing',()=>[a,b,c,d].every(p=>p.game.page==='playing'))
  c.net.send({type:'rename',name:'开赛后改名'})
  c.game.hide()
  await until('only display name in waiting list',()=>a.net.room?.waiting[0]==='蓝羽·3')
  c.net.show()
  await until('player reclaimed seat',()=>c.net.room?.countdown===3)
  assert.deepEqual(c.net.room?.seats.map(s=>s?.name),['蓝羽','小林','蓝羽·3','球友1'])
  assert.equal(c.game.canRename,false)
})

test('outfits follow the player through invitations, team changes, room edits, play and reconnect',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const a=mobile(server.port,'host'),b=mobile(server.port,'visitor'),c=mobile(server.port,'code')
  const host:Outfit={...originals[1],skin:3}, guest:Outfit={...originals[3],racket:1}
  a.game.prefs.outfit=host
  b.game.prefs.outfit=guest
  c.game.prefs.outfit=originals[2]
  a.game.act('doubles');a.game.act('create')
  await until('host in new room',()=>!!a.net.room?.outfits)
  const {code,invite}=a.net.room!
  b.game.openInvite({room:code,invite})
  await until('invite',()=>!!b.net.room?.seats[1])
  assert.deepEqual(b.net.room!.seats[0]?.outfit,host)
  assert.deepEqual(b.net.room!.seats[1]?.outfit,guest)
  b.game.act('seat-2');b.game.act('move-seat')
  await until('outfit on the other team',()=>a.net.room?.seats[2]?.id===b.net.id&&b.net.me===2)
  assert.deepEqual(a.net.room!.seats[2]?.outfit,guest)
  c.join(code)
  await until('code',()=>c.net.me===1&&!!a.net.room?.seats[1])
  assert.deepEqual(a.net.room!.seats[1]?.outfit,originals[2])
  a.game.act('fill')
  await until('filled',()=>!!b.net.room?.seats[3]?.bot)
  assert.equal(b.net.room!.seats[3]?.outfit,undefined)
  b.game.act('ready')
  await until('ready',()=>!!a.net.room?.seats[2]?.ready)
  b.game.act('wardrobe');b.game.act('wear-orange');b.game.act('wear-jersey-2')
  c.rename('小夏')
  await until('peer changed',()=>b.net.room!.seats[1]?.name==='小夏')
  assert.equal(b.game.page,'wardrobe')
  assert.equal(b.game.fitting?.seat,3)
  assert.deepEqual(a.net.room!.seats[2]?.outfit,guest)
  b.game.act('wear-save')
  const saved:Outfit={...guest,jersey:2}
  await until('sent to everyone',()=>[a,b,c].every(p=>p.net.room?.seats[2]?.outfit?.jersey===2))
  assert.equal(b.net.me,2)
  assert.equal(c.net.room!.seats[2]?.ready,true)
  assert.deepEqual(b.game.prefs.outfit,saved)
  c.net.send({type:'dress',outfit:{...defaultOutfit,skin:-1} as unknown as Outfit})
  await until('invalid IDs rejected',()=>c.net.notice.includes('装扮无效'))
  const extra={type:'dress' as const,at:0,outfit:{...defaultOutfit,extra:'should-never-be-broadcast',speed:999}}
  c.net.send(extra)
  await until('only sender changed',()=>a.net.room?.seats[1]?.outfit?.character===0)
  assert.deepEqual(a.net.room!.seats[0]?.outfit,host)
  assert.deepEqual(a.net.room!.seats[1]?.outfit,defaultOutfit)
  assert.doesNotMatch(JSON.stringify(a.messages),/should-never-be-broadcast/)
  c.game.act('ready')
  await until('all ready',()=>canStart(a.net.room!))
  b.game.act('wardrobe');b.game.act('wear-reset')
  a.game.act('begin')
  await until('show court even if fitting',()=>[a,b,c].every(p=>p.game.page==='playing'))
  assert.equal(b.game.fitting,undefined)
  assert.deepEqual(b.game.prefs.outfit,saved)
  b.net.send({type:'dress',outfit:defaultOutfit})
  b.game.hide()
  await until('holding',()=>!!a.net.room?.waiting.length)
  b.net.show()
  await until('reconnected',()=>b.net.room?.countdown===3)
  for(const p of [a,b,c]){
    assert.deepEqual(p.game.seats[2].outfit,saved)
    assert.doesNotMatch(JSON.stringify(p.net.latest),/outfit|jersey|racket/)
  }
})

test('invalid direct entries never reflect arbitrary input, reserved and case-folded names stay distinct',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const [a,b,c,d]=['a','b','c','d'].map(id=>mobile(server.port,id))
  a.net.create({doubles:true,target:5,venue:0},'\u200b<a>')
  await until('automatic host',()=>a.net.room?.seats[0]?.name==='球友1')
  const code=a.net.room!.code
  b.net.join(code,undefined,'Max')
  await until('named guest',()=>b.net.me===1)
  c.net.join(code,undefined,'mAx')
  await until('same spelling',()=>c.net.me===2)
  d.net.join(code,undefined,'小满')
  await until('reserved bot name',()=>d.net.me===3)
  assert.deepEqual(d.net.room?.seats.map(s=>s?.name),['球友1','Max','mAx·2','小满·2'])
  assert.equal(JSON.stringify(d.messages).includes('<a>'),false)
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

for(const feint of [false,true])test('two phones see the same orange-side left swipe and '+(feint?'disguised drop':'jump smash'),async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const a=mobile(server.port,'server'), b=mobile(server.port,'receiver')
  a.game.act('create')
  await until('host in lobby',()=>a.game.page==='lobby')
  b.join(a.net.room!.code)
  await until('receiver in lobby',()=>b.game.page==='lobby')
  b.game.act('ready')
  await until('players ready',()=>canStart(a.net.room!))
  a.game.act('begin')
  await until('two screens',()=>!!a.net.latest&&!!b.net.latest)
  a.tap('clear')
  await until('descending long serve',()=>{
    const f=b.net.latest?.flight
    return !!f && f.stroke==='serve' && f.duration-f.time<=.65
  })
  b.game.advance(.016)
  const pad=phone.pads.find(p=>p.action==='smash')!
  const start={x:pad.x,y:pad.y,id:6}
  const drag={x:pad.x-31,y:pad.y+(feint?36:0),id:6}
  b.game.touch('start',[start],phone,[])
  b.game.touch('move',[drag],phone,[])
  b.game.touch('end',[drag],phone,[])
  await until('both devices see the jump',()=>!!a.net.latest?.players[1].jump&&!!b.net.latest?.players[1].jump)
  await until('the return reaches both screens',()=>a.net.latest?.hits===2&&b.net.latest?.hits===2)
  const state=server.hub.tables.get(a.net.room!.code)!.game!.s
  assert.equal(state.last,1)
  assert.ok(state.flight!.to.x>1.5,'left for orange is positive world X')
  for(const device of [a,b]){
    const s=device.net.latest!
    assert.equal(s.players[1].technique,feint?'feint':'jump')
    assert.ok(s.players[1].stamina<74)
    assert.ok(s.players[1].recovery>0)
    assert.equal(s.smashes[1],feint?0:1)
    assert.equal(s.flight!.stroke,feint?'drop':'smash')
    assert.ok(Math.abs(s.flight!.to.x-state.flight!.to.x)<.001)
  }
  a.game.act('home');b.game.act('home')
})

test('four touch clients coordinate doubles, team swaps, host pause, resume, host handoff and bot takeover',async t=>{
  const server=await startOnline({port:0,loopback:true,appId,grace:950,standInMs:0})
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
  // Right on the orange side moves towards -X without triggering a dash.
  const stick={id:0,x:phone.pads[0].x+46,y:phone.pads[0].y}
  d.game.touch('start',[stick],phone,[])
  await until('orange moves left in world coordinates',()=>m.s.players[3].vx<0)
  assert.equal(m.controls[3].input.dash,0)
  d.game.touch('end',[stick],phone,[])
  // V0.4.0 clients still have the dash button. Preserve their wire contract.
  d.net.input({...emptyInput(),x:1,dash:1})
  await until('only seat 3 dashes',()=>m.s.players[3].cool>0)
  assert.equal(m.s.players[0].cool,0)
  assert.ok(m.s.players[3].vx<0)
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
  await until('all counting',()=>peers.every(p=>p.net.room?.countdown===3))
  const locked=m.s.tick
  c.tap('auto')
  c.net.send({type:'input',round:1,epoch:c.net.room?.epoch,input:{...emptyInput(),seq:3,hit:'smash'}})
  await until('one second left',()=>peers.every(p=>p.net.room?.countdown===1))
  assert.equal(m.s.tick,locked)
  assert.equal(m.controls[1].input.seq,0)
  await until('back in game',()=>peers.every(p=>!p.net.frozen))
  for(const peer of peers)assert.deepEqual(peer.messages.flatMap(m=>m.type==='room'&&m.room.countdown?[m.room.countdown]:[]),[3,2,1])
  assert.equal(c.net.id,id)
  assert.equal(c.game.me,1)
  assert.equal(m.s.players[1].bot,0)
  assert.equal(m.controls[3].input.dash,0)
  d.game.advance(0)
  await delay(40)
  assert.equal(m.controls[3].input.dash,0,'held actions from the old connection must not replay')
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

function memory(){
  let current:unknown
  return {read:()=>current,write:(v?:unknown)=>{current=v}}
}
async function pair(t:import('node:test').TestContext,options:{grace?:number;standInMs?:number;records?:RecordStore}={}) {
  const server=await startOnline({port:0,loopback:true,appId,...options})
  t.after(()=>server.close())
  const stored=memory()
  const a=mobile(server.port,'server',undefined,'蓝羽'), b=mobile(server.port,'returner',stored,'小林')
  b.game.prefs.outfit={...originals[2],skin:1,racket:3}
  a.game.act('create')
  await until('room open',()=>a.game.page==='lobby')
  const code=a.net.room!.code
  b.join(code)
  await until('room joined',()=>b.game.page==='lobby')
  b.game.act('ready')
  await until('both ready',()=>canStart(a.net.room!))
  a.game.act('begin')
  await until('both playing',()=>a.game.page==='playing'&&b.game.page==='playing')
  return {server,stored,a,b,code,table:server.hub.tables.get(code)!}
}

function finalPoint({table}:Awaited<ReturnType<typeof pair>>){
  const match=table.game!
  Object.assign(match.s,{phase:'point',timer:1.67,hits:2,winner:0,score:[match.rules.target,0]})
}

test('records wait for an in-flight authoritative write without blocking the room or leaking sharing choices',async t=>{
  const records=new MemoryRecords()
  const store=records.settle.bind(records)
  let release!:()=>void, calls=0
  const gate=new Promise<void>(resolve=>{release=resolve})
  records.settle=async match=>{calls++;await gate;return store(match)}
  const server=await startOnline({port:0,loopback:true,appId,records})
  t.after(()=>{release();return server.close()})
  const a=mobile(server.port,'scorer',undefined,'一号'),b=mobile(server.port,'guest')
  a.game.act('back');a.game.act('records')
  await until('profile available',()=>!!a.game.book.data)
  a.game.act('publish')
  await until('consent recorded',()=>!!a.game.book.data?.profile)
  a.game.act('back');a.game.act('friends');a.game.act('create')
  await until('room created',()=>!!a.net.room)
  const code=a.net.room!.code
  b.join(code)
  await until('guest arrived',()=>!!b.net.room)
  b.game.act('ready')
  await until('both ready',()=>canStart(a.net.room!))
  a.game.act('begin')
  await until('playing',()=>a.game.page==='playing')
  assert.equal(a.net.recordMode,'memory')
  a.net.send({type:'book',command:{op:'delete'}})
  await until('room socket denied',()=>a.net.notice.includes('战绩请求'))
  const table=server.hub.tables.get(code)!
  Object.assign(table.game!.s,{phase:'point',timer:1.67,hits:2,winner:0,score:[11,2]})
  await until('results not blocked',()=>a.net.room?.status==='ended'&&b.game.page==='result')
  assert.equal(a.net.settlement,'pending')
  a.game.act('records')
  await delay(80)
  assert.equal(a.game.book.busy,true)
  release()
  await until('personal result',()=>a.game.book.history.length===1&&a.net.settlement==='saved'&&b.net.settlement==='disabled')
  assert.equal(calls,1)
  assert.equal(a.game.book.history[0].mine,11)
  assert.deepEqual(a.game.book.history[0].opponents,[-1])
  assert.equal(b.messages.some(m=>m.type==='book'),false)
  const data=JSON.stringify(a.game.book.data)
  assert.ok(!data.includes('fake-player')&&!/[a-f0-9]{32}/.test(data))
  a.game.act('back')
  a.game.hide()
  await until('offline on result screen',()=>b.net.room?.waiting.length===1)
  a.net.show()
  await until('receipt after reconnect',()=>a.messages.filter(m=>m.type==='settled'&&m.status==='saved').length===2)
  assert.equal(calls,1)
  a.game.act('again')
  await until('lobby',()=>b.game.page==='lobby')
  assert.equal(a.net.settlement,undefined)
  assert.equal(b.net.settlement,undefined)
})

test('aborted games and bot substitutions never settle, outages leave the lobby usable',async t=>{
  const records=new MemoryRecords()
  let calls=0
  records.settle=async()=>{calls++;throw Error('private error')}
  const match=await pair(t,{records})
  finalPoint(match)
  await until('outage',()=>match.a.net.settlement==='failed')
  assert.equal(calls,1)
  assert.ok(!JSON.stringify(match.a.messages).includes('private error'))
  match.a.game.act('again')
  await until('lobby',()=>match.b.game.page==='lobby')
  const other=await pair(t,{records:new MemoryRecords()})
  other.b.game.act('home')
  await until('substitute',()=>other.table.game!.s.players[1].bot!==0)
  finalPoint(other)
  await until('non-counting game',()=>other.a.net.settlement==='interrupted')
  const reset=await pair(t,{records:new MemoryRecords()})
  reset.a.net.send({type:'reset'})
  await until('early reset',()=>reset.a.game.page==='lobby')
  assert.equal(reset.table.capture,undefined)
  assert.equal(reset.a.net.settlement,undefined)
})

test('an older or unreachable record service cannot interrupt practice or accept stale commands',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const {game}=mobile(server.port,'old')
  game.act('back');game.act('records')
  await until('no capability',()=>!!game.book.error)
  assert.match(game.book.error,/暂未开启/)
  game.act('practice')
  assert.ok(game.book.local)
  game.act('back');game.act('play')
  assert.ok(game.match)
  let events!:Parameters<Connector['connect']>[0]
  let writes=0
  const stale=new TouchGame({...blank,rooms:{connect(c){events=c;return {send:()=>writes++,close(){}}}}})
  stale.act('records')
  stale.book.tick(Date.now()+15000)
  assert.match(stale.book.error,/超时/)
  stale.act('back')
  events.message(JSON.stringify({type:'hello',online:true,v:1,records:'memory'}))
  assert.equal(writes,0)
  assert.equal(stale.page,'home')
})

test('a temporary substitute gives control back, including the actual simulation, with no stray dash or shot',async t=>{
  const {a,b,table}=await pair(t,{grace:250,standInMs:6500})
  const id=a.net.id, original=table.game!.s.players[0]
  a.game.hide()
  await until('host seat held',()=>b.net.room?.waiting.length===1)
  assert.equal(original.bot,0)
  await until('stand-in countdown',()=>b.net.room?.countdown===3 && b.net.room?.standIns?.[0]===0)
  assert.equal(b.net.host,true)
  assert.equal(original.bot,2)
  assert.equal(b.net.room?.seats[0]?.bot,2)
  assert.equal(b.net.room?.seats[0]?.outfit,undefined)
  await until('temporary player can move',()=>!b.net.frozen && table.game!.s.timer>.15)
  a.net.show()
  await until('reclaimed',()=>a.net.room?.countdown===3 && b.net.room?.seats[0]?.id===id)
  assert.equal(a.net.me,0)
  assert.equal(a.net.id,id)
  assert.equal(a.net.room?.seats[0]?.bot,0)
  assert.equal(b.net.room?.seats[0]?.name,'蓝羽')
  assert.deepEqual(b.net.room?.seats[0]?.outfit,a.game.prefs.outfit)
  assert.equal(original.bot,0)
  assert.equal(b.net.room?.standIns,undefined)
  assert.equal(a.net.latest?.players[0].bot,0)
  const s=structuredClone(table.game!.s)
  a.net.input({...emptyInput(),x:1,dash:1});a.tap('clear')
  await until('restored both',()=>!b.net.frozen&&!a.net.frozen)
  assert.deepEqual(table.game!.s.score,s.score)
  assert.equal(table.game!.controls[0].input.dash,0)
  a.net.send({type:'input',round:1,epoch:0,input:{...emptyInput(),hit:'auto',seq:8}})
  await delay(1500)
  assert.equal(table.game!.s.hits,0,'robot and delayed input cannot serve for a human')
  a.tap('auto')
  await until('human serve',()=>b.net.latest?.hits===1)
  assert.equal(table.game!.s.last,0)
  assert.equal(table.game!.controls[0].input.seq,1)
})

test('two missing players, a network switch mid-countdown and a paused host keep the rally frozen',async t=>{
  const {a,b,table}=await pair(t)
  a.tap('auto')
  await until('in rally',()=>b.net.latest?.hits===1)
  a.game.act('pause')
  await until('host pause',()=>!!b.net.room?.paused)
  const tick=table.game!.s.tick
  b.net.network(false,'none')
  a.game.hide()
  await until('both missing',()=>table.missing.size===2)
  a.net.show()
  await until('waiting for peer',()=>a.net.status==='connected'&&a.net.room?.waiting.length===1)
  assert.equal(a.net.room?.countdown,undefined)
  assert.ok(a.net.room!.waitSeconds!>40)
  b.net.network(true,'wifi')
  await until('still paused',()=>b.net.status==='connected'&&!a.net.room?.waiting.length)
  assert.equal(b.net.room?.countdown,undefined)
  assert.equal(b.net.room?.paused,true)
  a.game.act('resume')
  await until('count two',()=>a.net.room?.countdown===2)
  b.net.network(true,'4g')
  await until('restarted at three',()=>a.net.room?.countdown===3&&b.net.room?.countdown===3)
  assert.equal(table.game!.s.tick,tick)
  assert.deepEqual(table.game!.s.players.map(p=>p.bot),[0,0])
  await until('last second',()=>a.net.room?.countdown===1)
  assert.equal(table.game!.s.tick,tick)
  await until('running after 3 seconds',()=>!a.net.frozen&&!b.net.frozen&&table.game!.s.tick>tick)
})

test('cold recovery binds a short-lived, non-secret seat locator to WeChat identity, then clears on leave',async t=>{
  const {a,b,stored,server,code,table}=await pair(t)
  b.game.hide()
  await until('waiting',()=>table.missing.size===1)
  const mark=stored.read() as Record<string,unknown>
  assert.deepEqual(Object.keys(mark).sort(),['at','code','id'])
  assert.equal(mark.code,code)
  assert.equal(mark.id,b.net.id)
  const duplicate=memory()
  duplicate.write(mark)
  const outsider=mobile(server.port,'unknown',duplicate)
  outsider.game.recover()
  await until('wrong account rejected',()=>outsider.net.status==='idle')
  assert.equal(duplicate.read(),undefined)
  assert.equal(table.missing.size,1)
  const reboot=mobile(server.port,'returner',stored)
  reboot.game.recover()
  await until('recovered',()=>reboot.game.page==='playing' && a.net.room?.countdown===3)
  assert.equal(reboot.net.me,1)
  assert.equal(reboot.net.id,b.net.id)
  assert.equal(reboot.net.room?.seats[1]?.name,'小林')
  assert.equal(reboot.net.latest?.players[1].bot,0)
  reboot.net.leave()
  assert.equal(stored.read(),undefined)
  await until('intentional leave',()=>!!a.net.room?.seats[1]?.bot)
  stored.write(mark)
  const afterLeave=mobile(server.port,'returner',stored)
  afterLeave.game.recover()
  await until('no stale return',()=>afterLeave.net.status==='idle')
  assert.match(afterLeave.net.notice,/超时|关闭/)
  assert.equal(table.standIns.size,0)
})

test('a lobby reconnect stays in the lobby, stale recovery markers never initiate a dial',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const store=memory()
  store.write({code:'123456',id:'0'.repeat(16),at:Date.now()-140000})
  const a=mobile(server.port,'lobby',store)
  a.game.recover()
  assert.equal(a.net.status,'idle')
  assert.equal(store.read(),undefined)
  a.game.act('create')
  await until('created',()=>a.net.status==='connected')
  const id=a.net.id
  a.game.hide()
  a.net.show()
  await until('lobby again',()=>a.net.status==='connected')
  assert.equal(a.net.id,id)
  assert.equal(a.net.room?.countdown,undefined)
  assert.equal(a.net.room?.status,'lobby')
  assert.equal(a.game.waiting,'')
})

test('friend cards reject stale, full and running rooms, with a choice before leaving an existing match',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const host=mobile(server.port,'creator'), b=mobile(server.port,'player'), c=mobile(server.port,'extra')
  host.game.act('create')
  await until('host joined',()=>host.game.page==='lobby')
  const {code,invite}=host.net.room!
  assert.ok(invite)
  const query={room:code,invite}
  b.game.openInvite({room:'000000',invite})
  assert.match(b.net.notice,/无效/)
  b.game.openInvite({room:code,invite:invite==='0'.repeat(16)?'1'.repeat(16):'0'.repeat(16)})
  await until('invalid nonce',()=>b.net.status==='idle')
  assert.match(b.net.notice,/过期/)
  b.game.act('back')
  b.game.act('play')
  const match=b.game.match
  b.game.openInvite(query)
  assert.equal(b.game.page,'paused')
  assert.equal(b.game.match,match)
  b.game.act('decline')
  assert.equal(b.game.match,match)
  assert.equal(b.game.invitation,undefined)
  b.game.act('home')
  b.game.act('friends')
  b.join(code)
  await until('manual code works',()=>b.game.page==='lobby')
  c.game.openInvite(query)
  await until('full',()=>c.net.status==='idle')
  assert.match(c.net.notice,/已满/)
  b.game.act('ready')
  await until('both ready',()=>canStart(host.net.room!))
  host.game.act('begin')
  await until('running',()=>host.game.page==='playing')
  c.net.join(code,invite)
  await until('running denied',()=>c.net.status==='idle')
  assert.match(c.net.notice,/对战/)
  host.net.leave();b.net.leave()
  await until('room closed',()=>!server.hub.tables.size)
  c.net.join(code,invite)
  await until('expired',()=>c.net.status==='idle')
  assert.match(c.net.notice,/过期/)
})

// Optional two-minute check using the production timeouts and real sockets.
if(process.env.LONG_RECONNECT==='1')test('production hold, late return and hard expiry on the wall clock',async t=>{
  const early=await pair(t),late=await pair(t),expired=await pair(t)
  const games=[early,late,expired]
  const timer=setInterval(()=>{
    for(const {a,b} of games){
      a.net.tick();a.game.advance(0)
      b.net.tick();b.game.advance(0)
    }
  },150)
  t.after(()=>clearInterval(timer))
  const start=Date.now()
  const waitTo=async (seconds:number)=>delay(Math.max(0,start+seconds*1000-Date.now()))
  for(const {b} of games)b.game.hide()
  await until('all tables frozen',()=>games.every(({a})=>a.net.room?.waiting.length===1))
  const locked=games.map(({table})=>table.game!.s.tick)
  await waitTo(21)
  for(const [i,{table}] of games.entries()){
    assert.equal(table.game!.s.tick,locked[i])
    assert.equal(table.game!.s.players[1].bot,0)
  }
  early.b.net.show()
  await until('21s: both counting',()=>early.a.net.room?.countdown===3&&early.b.net.room?.countdown===3)
  await until('24s: both playing',()=>!early.a.net.frozen&&!early.b.net.frozen)
  assert.equal(early.b.net.me,1)
  assert.deepEqual(early.a.net.room?.seats[1]?.outfit,early.b.game.prefs.outfit)
  assert.equal(early.table.game!.s.players[1].bot,0)
  early.a.net.leave();early.b.net.leave()
  await waitTo(44)
  for(const {table} of [late,expired])assert.equal(table.game!.s.players[1].bot,0)
  await until('45s: substitute',()=>[late,expired].every(({a})=>a.net.room?.countdownBot===true))
  assert.ok(Date.now()-start>=45000)
  await waitTo(51)
  assert.equal(late.table.game!.s.players[1].bot,2)
  assert.equal(late.a.net.room?.seats[1]?.outfit,undefined)
  late.b.net.show()
  await until('51s: both counting',()=>late.a.net.room?.countdown===3&&late.b.net.room?.countdown===3)
  assert.equal(late.a.net.room?.countdownBot,undefined)
  assert.equal(late.b.game.returned,true)
  assert.equal(late.b.net.me,1)
  assert.deepEqual(late.a.game.seats[1].outfit,late.b.game.prefs.outfit)
  assert.equal(late.table.game!.s.players[1].bot,0)
  await until('54s: both playing',()=>!late.a.net.frozen&&!late.b.net.frozen)
  late.a.net.leave();late.b.net.leave()
  expired.a.game.act('pause')
  await until('hold the remaining score',()=>!!expired.a.net.room?.paused)
  await waitTo(119)
  assert.equal(expired.table.standIns.size,1)
  await waitTo(121)
  assert.equal(expired.table.standIns.size,0)
  assert.equal(expired.a.net.room?.seats[1]?.outfit,undefined)
  expired.b.net.show()
  assert.equal(expired.b.net.status,'idle')
  assert.match(expired.b.net.notice,/超时/)
  assert.equal(expired.table.game!.s.players[1].bot,2)
})

test('handover opens a new socket before the old close, without losing the human seat or advancing the clock',async t=>{
  const {a,b,server,code,table}=await pair(t)
  const original=a.messages.find(m=>m.type==='welcome')!
  const next=new WebSocket(url(server.port),{headers:headers('server')})
  const received:ServerMessage[]=[]
  next.on('message',data=>received.push(JSON.parse(data.toString())))
  await until('replacement socket ready',()=>received[0]?.type==='hello')
  next.send(JSON.stringify({type:'resume',token:original.token,code,compact:1}))
  await until('replacement is authenticated',()=>received.some(m=>m.type==='welcome'&&m.id===original.id))
  await until('previous socket released',()=>a.net.status==='reconnecting'&&b.net.room?.countdown===3)
  const tick=table.game!.s.tick
  await delay(100)
  assert.equal(table.game!.s.tick,tick)
  assert.equal(table.missing.size,0)
  assert.equal(table.people.size,2)
  assert.equal(table.game!.s.players[0].bot,0)
  assert.equal(table.room.seats[0]?.id,original.id)
  assert.equal(table.room.seats[0]?.online,true)
  assert.equal(table.room.host,original.id)
  next.close()
})

test('a mixed-version room sends raw and compact snapshots to the correct clients',async t=>{
  const server=await startOnline({port:0,loopback:true,appId})
  t.after(()=>server.close())
  const a=mobile(server.port,'compact')
  a.game.act('create')
  await until('room open',()=>a.game.page==='lobby')
  const code=a.net.room!.code
  const first=new WebSocket(url(server.port),{headers:headers('legacy')})
  const received:ServerMessage[]=[]
  first.on('message',data=>received.push(JSON.parse(data.toString())))
  await until('legacy client connected',()=>received[0]?.type==='hello')
  first.send(JSON.stringify({type:'join',code,name:''}))
  await until('legacy client joined',()=>received.some(m=>m.type==='welcome'))
  first.send(JSON.stringify({type:'ready',ready:true}))
  await until('mixed lineup ready',()=>canStart(a.net.room!))
  a.game.act('begin')
  await until('mixed frames',()=>a.net.latest?.phase==='serve'&&received.some(m=>m.type==='sync'))
  assert.ok(a.messages.some(m=>m.type==='frame'))
  assert.ok(!a.messages.some(m=>m.type==='sync'))
  assert.ok(!received.some(m=>m.type==='frame'))
  a.tap('auto')
  await until('legacy receives the same serve',()=>received.some(m=>m.type==='sync'&&m.state.hits===1))
  assert.equal(a.net.latest!.hits,1)
  first.close()
})

test('quick doubles isolates strangers, keeps seats through reconnect and never substitutes bots',async t=>{
  const server=await startOnline({appId,port:0,loopback:true,grace:850})
  t.after(()=>server.close())
  const devices=['a','b','c','d'].map(name=>mobile(server.port,name,undefined,'私密昵称'))
  const [a,b]=devices
  for(const [i,{game}] of devices.entries()){
    game.prefs.outfit=originals[i]
    game.act('back')
    game.act('arena')
    game.act('doubles')
    game.act('seek')
  }
  await until('four found',()=>devices.every(p=>!!p.net.queue?.offer))
  const duplicate=mobile(server.port,'a')
  duplicate.net.seek('quick',false)
  await until('no duplicate tickets',()=>duplicate.net.notice.includes('已在匹配'))
  assert.equal(server.hub.tables.size,0)
  for(const {game} of devices)game.act('confirm-match')
  await until('arena opening',()=>devices.every(p=>p.game.page==='playing'))
  const room=a.net.room!, table=server.hub.tables.get(room.code)!
  assert.equal(room.invite,undefined)
  assert.equal(room.host,'')
  assert.equal(room.arena,'quick')
  assert.ok(devices.every(p=>p.game.rules.target===11))
  assert.equal(table.game!.rules.target,11)
  assert.equal(room.countdown,3)
  assert.deepEqual(room.seats.map(s=>s!.name),['球友1','球友2','球友3','球友4'])
  for(const p of devices)assert.deepEqual(room.seats[p.net.me]?.outfit,p.game.prefs.outfit)
  assert.doesNotMatch(JSON.stringify(a.messages),/私密昵称|fake-player/)
  a.net.send({type:'pause',paused:true})
  a.net.send({type:'reset'})
  a.net.send({type:'kick',at:b.net.me})
  a.net.send({type:'rules',rules:{doubles:false,venue:1,target:21}})
  const identity=b.net.id, index=b.net.me
  b.net.network(false)
  await until('seat protected',()=>!!a.net.room?.waiting.length)
  assert.equal(a.net.room?.paused,false)
  assert.equal(a.net.room?.rules.doubles,true)
  assert.equal(a.net.room?.waiting[0],'球友'+(index+1))
  b.net.network(true)
  await until('resumed',()=>b.net.room?.countdown===3&&b.net.status==='connected'&&!a.net.room?.waiting.length)
  assert.equal(b.net.id,identity)
  assert.equal(b.net.me,index)
  assert.equal(b.net.room?.intro,undefined)
  const outsider=mobile(server.port,'outsider')
  outsider.join(room.code)
  await until('no direct joining',()=>outsider.net.notice.includes('未找到'))
  await until('continue after countdown',()=>!a.net.frozen&&!!table.game?.s.tick,4600)
  a.net.input({...emptyInput(),dash:123})
  await delay(60)
  assert.equal(table.game!.controls[a.net.me].input.dash,0)
  b.net.network(false)
  await until('grace ends game',()=>a.game.page==='result')
  assert.equal(a.net.room?.retired,index)
  assert.equal(table.standIns.size,0)
  assert.equal(a.net.rating,undefined)
  assert.ok(table.game!.s.players.every(p=>!p.bot))
  for(const {net} of devices)net.leave()
  await until('no stale rooms',()=>!server.hub.tables.size)
})

test('ranked play requires player consent, settles once on a real final rally and drains safely',async t=>{
  const records=new MemoryRecords()
  const server=await startOnline({appId,port:0,loopback:true,records})
  t.after(()=>server.close())
  const devices=['first','second'].map(name=>mobile(server.port,name))
  const [a,b]=devices
  a.net.seek('ranked',false)
  await until('missing opt-in',()=>a.net.notice.includes('请先开启'))
  for(const {game,net} of devices){
    if(game.page==='friends'){game.act('back');game.act('arena')}
    game.act('ranked')
    await until('load personal card',()=>!game.arena.busy)
    game.act('records')
    await until('load record book',()=>!game.book.busy)
    game.act('private')
    await until('profile',()=>!!game.book.data?.profile)
    game.act('back')
    await until('rank loaded',()=>!!game.arena.rating)
    assert.equal(game.arena.rating?.points,1000)
    game.prefs.outfit=originals[net===a.net?3:2]
    game.act('seek')
  }
  await until('ready check',()=>!!a.net.queue?.offer&&!!b.net.queue?.offer)
  a.net.confirm();b.net.confirm()
  await until('two on court',()=>devices.every(p=>p.game.page==='playing'))
  for(const p of devices)assert.deepEqual(a.net.room!.seats[p.net.me]?.outfit,p.game.prefs.outfit)
  const table=server.hub.tables.get(a.net.room!.code)!
  const idle=mobile(server.port,'idle')
  idle.net.seek('quick',false)
  await until('idle ticket',()=>!!idle.net.queue)
  server.hub.beginDrain()
  await until('canceled by drain',()=>idle.net.notice.includes('更新'))
  assert.equal((await fetch('http://127.0.0.1:'+server.port+'/readyz')).status,503)
  assert.equal((await fetch('http://127.0.0.1:'+server.port+'/healthz')).status,200)
  idle.game.act('seek')
  await until('new queue refused',()=>idle.net.status==='idle'&&idle.net.notice.includes('更新'))
  assert.equal(server.hub.playing,1)
  assert.equal(table.game!.rules.target,11)
  await until('initial countdown complete',()=>!a.net.frozen&&!b.net.frozen,4500)
  table.game!.s.score[0]=10
  const serving=devices.find(d=>d.net.me===0)!
  serving.tap('auto')
  await until('full results',()=>devices.every(p=>p.game.page==='result'&&!!p.net.rating),5200)
  assert.equal(server.hub.playing,0)
  assert.deepEqual(table.game!.s.score,[11,0])
  const loser=devices.find(d=>d!==serving)!
  assert.deepEqual(serving.net.rating,{reason:'win',points:1016,delta:16})
  assert.deepEqual(loser.net.rating,{reason:'loss',points:984,delta:-16})
  assert.ok(devices.every(d=>d.messages.filter(m=>m.type==='rating').length===1))
  assert.ok(devices.every(d=>d.messages.every(m=>m.type!=='settled')))
  for(const {game} of devices)game.act('home')
})

test('older service explicitly disables matchmaking and late messages after cancel are discarded',()=>{
  let events!:Parameters<Connector['connect']>[0]
  const game=new TouchGame({...blank,rooms:{connect(callbacks){events=callbacks;return {send(){},close(){}}}}})
  game.act('arena');game.act('seek')
  events.message(JSON.stringify({type:'hello',v:1,online:true}))
  assert.equal(game.page,'arena')
  assert.match(game.net.notice,/尚未开放/)
  game.act('seek')
  game.act('cancel-match')
  events.message(JSON.stringify({type:'queue',queue:{mode:'ranked'}}))
  assert.equal(game.net.queue,undefined)
  assert.equal(game.net.status,'idle')
  game.act('back')
  assert.equal(game.page,'home')
})

test('a V0.5 room retains the original tap protocol and cannot show a false directional lock',()=>{
  let events!:Parameters<Connector['connect']>[0]
  const sent:string[]=[]
  const game=new TouchGame({...blank,rooms:{connect(callbacks){
    events=callbacks;return {send(data){sent.push(data)},close(){}}
  }}})
  game.act('friends');game.act('create')
  const seats=['a','b'].map(id=>({id,name:id,bot:0 as const,online:true,ready:true}))
  const room={code:'111111',seats,host:'a',rules:game.rules,status:'playing',paused:false,waiting:[],round:1}
  events.message(JSON.stringify({type:'hello',v:1,online:true,arena:true}))
  events.message(JSON.stringify({type:'welcome',id:'a',room,token:'test'}))
  const state=JSON.parse(JSON.stringify(pack(new Match(game.rules,seats).s)))
  state[3]=state[3].map((row:unknown[])=>row.slice(0,12))
  events.message(JSON.stringify({type:'frame',state,round:1}))
  assert.equal(game.page,'playing')
  assert.equal(game.techniques,false)
  sent.length=0
  const {x,y}=phone.pads.find(p=>p.action==='clear')!
  game.touch('start',[{x,y,id:2}],phone,[])
  game.touch('move',[{x:x-35,y,id:2}],phone,[])
  game.touch('end',[{x:x-35,y,id:2}],phone,[])
  assert.equal(game.aimHint,undefined)
  assert.equal(sent.length,1)
  assert.deepEqual(JSON.parse(sent[0]).input,{...emptyInput(),seq:1,hit:'clear'})
})

test('cancel during a slow rank lookup cannot resurrect a ticket or lock another connection',async t=>{
  const records=new MemoryRecords()
  const original=records.ranking.rank.bind(records.ranking)
  const server=await startOnline({appId,port:0,loopback:true,records})
  t.after(()=>server.close())
  const a=mobile(server.port,'delayed')
  let release!:()=>void,started=false
  const blocked=new Promise<void>(resolve=>{release=resolve})
  records.ranking.rank=async key=>{
    started=true
    await blocked
    return original(key)
  }
  t.after(()=>release())
  a.net.seek('ranked',false)
  await until('pending ranking query',()=>started)
  const key=[...server.hub.clients][0].principal!
  await records.request(key,{op:'enable',name:'',listed:false})
  const b=mobile(server.port,'delayed')
  b.net.seek('quick',false)
  await until('pending request blocks duplicates',()=>b.net.notice.includes('已在匹配'))
  a.net.leave()
  await until('ticket canceled',()=>!server.hub.claimed(key))
  b.net.seek('quick',false)
  await until('new ticket live',()=>b.net.queue?.mode==='quick')
  release()
  await server.hub.drain()
  assert.equal(server.hub.queue.size,1)
  assert.equal(a.net.status,'idle')
  b.net.leave()
})

if(process.env.LONG_RECONNECT==='1')test('ranked — 45s on the actual clock debits only the disconnected account',async t=>{
  const records=new MemoryRecords()
  const server=await startOnline({appId,port:0,loopback:true,records})
  t.after(()=>server.close())
  const players=['kept','missing'].map(name=>mobile(server.port,name))
  for(const {game,net} of players){
    game.act('back')
    game.act('records')
    await until('read',()=>!game.book.busy)
    game.act('private')
    await until('opt in',()=>!!game.book.data?.profile)
    game.act('back')
    net.seek('ranked',false)
  }
  await until('offer',()=>players.every(p=>!!p.net.queue?.offer))
  for(const {net} of players)net.confirm()
  const [a,b]=players
  await until('opening',()=>players.every(p=>p.game.page==='playing'))
  const table=server.hub.tables.get(a.net.room!.code)!
  const key=table.people.get(b.net.id)!.principal!, now=Date.now()
  b.game.hide()
  await until('offline',()=>a.net.room?.waiting.length===1)
  assert.ok(a.net.room!.waitSeconds!>=44)
  await until('charged after timeout',()=>!!a.net.rating,47000)
  assert.ok(Date.now()-now>=45000)
  assert.deepEqual(a.net.rating,{delta:0,points:1000,reason:'void'})
  assert.equal((await records.ranking.rank(key))!.singles.points,984)
  assert.equal(table.standIns.size,0)
  b.net.show()
  assert.equal(b.net.status,'idle')
  a.net.leave()
})

test('a disconnect after the decisive point in 11-point quick singles ends the match without a second penalty',async t=>{
  const server=await startOnline({appId,port:0,loopback:true})
  t.after(()=>server.close())
  const a=mobile(server.port,'win'),b=mobile(server.port,'lose')
  for(const p of [a,b])p.net.seek('quick',false)
  await until('offer',()=>!!a.net.queue?.offer&&!!b.net.queue?.offer)
  a.net.confirm();b.net.confirm()
  await until('on court',()=>a.game.page==='playing'&&b.game.page==='playing')
  const table=server.hub.tables.get(a.net.room!.code)!
  assert.equal(a.game.rules.target,11)
  assert.equal(b.game.rules.target,11)
  Object.assign(table.game!.s,{phase:'point',timer:0,score:[11,2],hits:12,winner:0})
  b.net.network(false)
  await until('instant result',()=>a.game.page==='result',900)
  assert.equal(a.net.room?.retired,undefined)
  assert.deepEqual(a.net.latest?.score,[11,2])
  assert.equal(server.hub.counters.withdrawals,0)
  assert.equal(server.hub.counters.completed,1)
  a.net.leave()
})
