// Two copies of the actual production bundle and one temporary Redis with
// TCP disabled. User data and existing Redis configurations are never used.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { cloud, player, until } from './cloud-harness.mjs'

const paths=['/opt/homebrew/opt/redis@6.2/bin/redis-server','/opt/homebrew/bin/redis-server','/usr/local/bin/redis-server']
const bin=process.env.REDIS_SERVER||paths.find(existsSync)||'redis-server'
const dir=mkdtempSync('/tmp/feather-'), socket=join(dir,'private.sock')
const redis=spawn(bin,['--port','0','--unixsocket',socket,'--unixsocketperm','700','--save','','--appendonly','no','--dir',dir],{cwd:dir})
const done=once(redis,'exit')
const servers=[],clients=[]
const env={ROOM_ROUTING:'redis',REDIS_URL:socket,ROOM_NAMESPACE:'test'}
const connect=async(s,name)=>{
  const device=await player(s,name)
  clients.push(device)
  return device
}
try{
  await until('isolated Redis',()=>existsSync(socket))
  const a=await cloud(env);servers.push(a)
  const b=await cloud(env);servers.push(b)
  for(const s of servers)assert.equal((await s.get('/healthz')).headers.get('x-badminton-routing'),'redis')
  const host=await connect(a,'host'), guest=await connect(b,'guest')
  host.send({type:'create',compact:1,name:'一号',rules:{doubles:false,target:5,venue:1}})
  await host.wait('welcome')
  const {code,invite}=host.latest.welcome.room
  const outfit={character:1,tone:2,jersey:3,racket:1,skin:0}
  guest.send({type:'join',compact:1,name:'二号',code,invite,outfit})
  await guest.wait('welcome')
  await host.wait('room',m=>m.room.seats[1]?.outfit?.jersey===3)
  guest.send({type:'dress',outfit:{...outfit,skin:3}})
  guest.send({type:'ready',ready:true})
  await host.wait('room',v=>v.room.seats[1]?.ready)
  assert.deepEqual(host.latest.room.room.seats[1].outfit,{...outfit,skin:3})
  host.send({type:'start'})
  await guest.wait('frame')
  const {id,token}=guest.latest.welcome
  const duplicate=await connect(b,'host')
  duplicate.send({type:'create',rules:{}})
  await duplicate.wait('notice',msg=>msg.text.includes('其他房间'))
  await guest.close()
  await host.wait('room',m=>m.room.waiting.includes('二号'))
  const restored=await connect(a,'guest')
  restored.send({type:'resume',token,code,compact:1})
  await restored.wait('welcome',m=>m.id===id&&m.room.countdown===3)
  assert.deepEqual(restored.latest.welcome.room.seats[1].outfit,{...outfit,skin:3})
  await host.wait('room',m=>!m.room.countdown&&!m.room.waiting.length)
  host.send({type:'input',round:1,epoch:host.latest.room.room.epoch,input:{seq:1,hit:'auto'}})
  await restored.wait('frame')
  restored.send({type:'leave'})
  host.send({type:'leave'})
  await Promise.all([restored.wait('left'),host.wait('left')])
  console.log('Cross-instance invite, remote ready, seat lease, reconnect and countdown OK')

  const team=[]
  for(let i=0;i<4;i++){
    const p=await connect(i%2?a:b,'q'+i)
    team.push(p)
    p.send({type:'queue',mode:'quick',doubles:true,compact:1,outfit:{...outfit,character:i}})
    await p.wait('queue')
  }
  await Promise.all(team.map(p=>p.wait('queue',m=>!!m.queue.offer)))
  assert.equal(new Set(team.map(p=>p.latest.queue.queue.offer)).size,1)
  for(const p of team)p.send({type:'confirmMatch',offer:p.latest.queue.queue.offer})
  await Promise.all(team.map(p=>p.wait('welcome')))
  assert.equal(new Set(team.map(p=>p.latest.welcome.room.code)).size,1)
  await Promise.all(team.map(p=>p.wait('room',m=>!m.room.countdown)))
  for(const p of team){
    assert.equal(p.latest.room.room.arena,'quick')
    assert.equal(p.latest.room.room.rules.target,11)
    assert.deepEqual(p.latest.room.room.seats.map(s=>s.outfit.character).sort(),[0,1,2,3])
    assert.ok(p.latest.frame)
  }
  team[1].send({type:'leave'})
  await team[0].wait('room',m=>m.room.status==='ended')
  for(const p of clients)await p.close()
  console.log('Shared doubles queue, four confirmations, relayed frames and withdrawal OK')
  // Availability must move new rooms to another worker while the original
  // worker keeps serving all eight of its assigned rooms.
  const crowd=[]
  for(let i=0;i<9;i++){
    if(i===8)await delay(650)
    const p=await connect(a,'capacity'+i)
    crowd.push(p)
    p.send({type:'create',rules:{}})
    await p.wait('welcome')
  }
  assert.equal(new Set(crowd.map(p=>p.latest.welcome.room.code.slice(-2))).size,2)
  await Promise.all(crowd.map(p=>p.close()))
  console.log('Ninth room spilled over to a second worker OK')
  await a.stop()
  await delay(150)
  const solo=await connect(b,'host')
  solo.send({type:'create',rules:{}})
  await solo.wait('welcome')
  assert.equal(a.errors()+b.errors(),'')
  redis.kill()
  await done
  await until('fail closed on routing loss',()=>b.errors().includes('路由连接已中断'))
  await b.done
  assert.equal(solo.ws.readyState,3)
  console.log('Released leases on stop and automatic shutdown on Redis loss OK')
}finally{
  for(const p of clients)p.ws.terminate()
  await Promise.all(servers.map(s=>s.stop()))
  if(redis.exitCode===null)redis.kill()
  await done
  rmSync(dir,{recursive:true,force:true})
}
