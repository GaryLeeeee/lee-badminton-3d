import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { startOnline } from '../src/server/online'
import { TouchGame } from '../src/touch/game'
import { Layout, type Control } from '../src/touch/layout'
import { emptyInput } from '../src/game/model'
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
  assert.equal(health.headers.get('x-badminton-version'),'0.3.0')
  assert.equal(health.headers.get('x-badminton-features'),'nicknames')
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
async function pair(t:import('node:test').TestContext,options:{grace?:number;standInMs?:number}={}) {
  const server=await startOnline({port:0,loopback:true,appId,...options})
  t.after(()=>server.close())
  const stored=memory()
  const a=mobile(server.port,'server',undefined,'蓝羽'), b=mobile(server.port,'returner',stored,'小林')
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
  await until('temporary player can move',()=>!b.net.frozen && table.game!.s.timer>.15)
  a.net.show()
  await until('reclaimed',()=>a.net.room?.countdown===3 && b.net.room?.seats[0]?.id===id)
  assert.equal(a.net.me,0)
  assert.equal(a.net.id,id)
  assert.equal(a.net.room?.seats[0]?.bot,0)
  assert.equal(b.net.room?.seats[0]?.name,'蓝羽')
  assert.equal(original.bot,0)
  assert.equal(b.net.room?.standIns,undefined)
  assert.equal(a.net.latest?.players[0].bot,0)
  const s=structuredClone(table.game!.s)
  a.tap('dash');a.tap('clear')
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
  assert.equal(early.table.game!.s.players[1].bot,0)
  early.a.net.leave();early.b.net.leave()
  await waitTo(44)
  for(const {table} of [late,expired])assert.equal(table.game!.s.players[1].bot,0)
  await until('45s: substitute',()=>[late,expired].every(({a})=>a.net.room?.countdownBot===true))
  assert.ok(Date.now()-start>=45000)
  await waitTo(51)
  assert.equal(late.table.game!.s.players[1].bot,2)
  late.b.net.show()
  await until('51s: both counting',()=>late.a.net.room?.countdown===3&&late.b.net.room?.countdown===3)
  assert.equal(late.a.net.room?.countdownBot,undefined)
  assert.equal(late.b.game.returned,true)
  assert.equal(late.b.net.me,1)
  assert.equal(late.table.game!.s.players[1].bot,0)
  await until('54s: both playing',()=>!late.a.net.frozen&&!late.b.net.frozen)
  late.a.net.leave();late.b.net.leave()
  expired.a.game.act('pause')
  await until('hold the remaining score',()=>!!expired.a.net.room?.paused)
  await waitTo(119)
  assert.equal(expired.table.standIns.size,1)
  await waitTo(121)
  assert.equal(expired.table.standIns.size,0)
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
