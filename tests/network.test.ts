import test from 'node:test'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { startServer } from '../src/server/http'
import { emptyInput } from '../src/game/model'
import { originals } from '../src/game/outfit'
import type { Request,ServerMessage } from '../src/game/protocol'

class Wire {
  ws:WebSocket
  pending:ServerMessage[]=[]
  constructor(port:number){
    this.ws=new WebSocket('ws://127.0.0.1:'+port+'/play',{origin:'http://127.0.0.1:'+port})
    this.ws.on('message',b=>this.pending.push(JSON.parse(b.toString())))
  }
  send(req:Request){this.ws.send(JSON.stringify(req))}
  async take<K extends ServerMessage['type']>(name:K,predicate:(value:Extract<ServerMessage,{type:K}>)=>boolean=()=>true,ms=2800) {
    const start=Date.now()
    while(Date.now()-start<ms){
      const index=this.pending.findIndex(m=>m.type===name&&predicate(m as any))
      if(index>=0)return this.pending.splice(index,1)[0] as Extract<ServerMessage,{type:K}>
      await new Promise(resolve=>setTimeout(resolve,7))
    }
    throw Error('Timeout for '+name+' after '+ms+' ms. '+JSON.stringify(this.pending.slice(-1)))
  }
}
test('four real sockets share a match, suspend, reconnect, and replace a missing player',async t=>{
  const game=await startServer(0,'public',false,1400,'127.0.0.1')
  t.after(()=>game.close())
  const clients=Array.from({length:4},()=>new Wire(game.port))
  for(const w of clients)assert.equal((await w.take('hello')).v,1)
  const [host,b,c,d]=clients
  host.send({type:'create',name:'小羽',rules:{doubles:true,target:5,venue:1}})
  const made=await host.take('welcome')
  const code=made.room.code
  for(const peer of [b,c,d]){
    peer.send({type:'browse'});assert.equal((await peer.take('list')).rooms[0].code,code)
    peer.send({type:'join',name:'小羽',code,outfit:peer===c?originals[3]:undefined})
    const joined=await peer.take('welcome')
    assert.equal(joined.room.seats.filter(p=>!!p).length,clients.indexOf(peer)+1)
    if(peer===c)peer.pending.unshift(joined)
  }
  const full=(await host.take('room',m=>m.room.seats.every(Boolean))).room
  assert.equal(new Set(full.seats.map(s=>s!.name)).size,4)
  assert.equal(full.outfits,true)
  assert.deepEqual(full.seats.map(s=>s?.outfit),[undefined,undefined,originals[3],undefined])
  host.send({type:'dress',outfit:originals[2]})
  await b.take('room',m=>m.room.seats[0]?.outfit?.character===2)
  b.send({type:'kick',at:0})
  assert.match((await b.take('notice')).text,/房主/)
  host.send({type:'start'})
  assert.match((await host.take('notice')).text,/准备/)
  for(const peer of [b,c,d])peer.send({type:'ready',ready:true})
  await host.take('room',m=>m.room.seats.every(s=>s?.ready))
  host.send({type:'start'})
  for(const peer of clients)assert.equal((await peer.take('sync')).state.phase,'serve')
  host.send({type:'input',input:{...emptyInput(),hit:'clear',seq:1},round:1})
  for(const peer of clients)await peer.take('sync',m=>m.state.hits===1)
  b.send({type:'pause',paused:true})
  host.send({type:'pause',paused:true})
  for(const peer of clients)await peer.take('room',m=>m.room.paused)
  const tick=game.hub.tables.get(code)!.game!.s.tick
  await new Promise(r=>setTimeout(r,110));assert.equal(game.hub.tables.get(code)!.game!.s.tick,tick)
  host.send({type:'pause',paused:false})
  const token=(await c.take('welcome')).token;c.ws.terminate()
  await host.take('room',m=>m.room.waiting.length===1)
  const again=new Wire(game.port);await again.take('hello')
  again.send({type:'resume',token,code})
  const resumed=(await again.take('welcome')).room
  assert.equal(resumed.waiting.length,0)
  assert.deepEqual(resumed.seats[0]?.outfit,originals[2])
  assert.deepEqual(resumed.seats[2]?.outfit,originals[3])
  await again.take('sync',m=>m.state.tick>=tick)
  clients[2]=again
  for(const peer of clients){
    const scored=await peer.take('sync',m=>m.state.phase==='point')
    assert.deepEqual(scored.state.score,[1,0])
  }
  d.ws.terminate()
  await host.take('room',m=>m.room.waiting.length===1&&m.room.seats[3]?.online===false)
  await host.take('room',m=>m.room.seats[3]?.bot===2)
  host.send({type:'reset'})
  await host.take('room',m=>m.room.round===1&&m.room.status==='lobby')
  const denied=new Wire(game.port)
  await denied.take('hello')
  denied.send({type:'resume',code,token:'expired'})
  assert.equal((await denied.take('notice')).reason,'expired')
  host.send({type:'leave'})
  await b.take('room',m=>m.room.host!==made.id)
  b.send({type:'leave'});again.send({type:'leave'})
  await b.take('left');await again.take('left')
  assert.equal(game.hub.tables.size,0)
})
test('host can add, adjust and remove bots, move, and switch court size',async t=>{
  const game=await startServer(0,'public',false,300,'127.0.0.1')
  t.after(()=>game.close())
  const peer=new Wire(game.port);await peer.take('hello')
  const rules={doubles:true,target:11 as const,venue:0 as const}
  peer.send({type:'create',name:'球友',rules})
  await peer.take('welcome')
  peer.send({type:'fill',level:1});await peer.take('room',m=>m.room.seats.filter(p=>p?.bot).length===3)
  peer.send({type:'bot',level:3,at:1});await peer.take('room',m=>m.room.seats[1]?.bot===3)
  peer.send({type:'bot',level:0,at:2});await peer.take('room',m=>m.room.seats[2]===null&&m.room.seats[1]?.bot===3)
  peer.send({type:'move',at:1});await peer.take('room',m=>m.room.seats[0]?.bot===3)
  peer.send({type:'rules',rules:{...rules,doubles:false}})
  const last=await peer.take('room',m=>m.room.seats.length===2)
  assert.equal(last.room.seats[0]?.name,'球友')
})
test('server publishes only game assets and rejects unexpected origins',async t=>{
  const game=await startServer(0,'public',false,300,'127.0.0.1')
  t.after(()=>game.close())
  const url='127.0.0.1:'+game.port
  assert.equal((await fetch('http://'+url+'/package.json')).status,404)
  const w=new WebSocket('ws://'+url+'/play',{origin:'https://example.org'})
  await new Promise<void>((resolve,reject)=>{w.on('error',()=>resolve());w.on('open',()=>reject(Error('unexpected origin opened')))})
})
