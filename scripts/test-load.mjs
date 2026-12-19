import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { cloud,player,until } from './cloud-harness.mjs'

// Isolated loopback only. Synthetic tariff makes the warning path testable.
const seconds=Number(process.env.LOAD_SECONDS??12)
if(!Number.isInteger(seconds)||seconds<5||seconds>600)throw Error('LOAD_SECONDS should be between 5 and 600')
const server=await cloud({METRICS_SECONDS:'1',EGRESS_CNY_PER_GIB:'1',WARN_CNY_PER_HOUR:'.001',DRAIN_SECONDS:'4'})
const players=[],latencies=[],frames=new Array(32).fill(0),rooms=new Map()
let bytes=0,seq=0,input,measure=false
try{
  for(let i=0;i<frames.length;i++){
    const p=await player(server,'load'+i,(msg,length)=>{
      if(measure){
        bytes+=length
        if(msg.type==='pong')latencies.push(Date.now()-msg.sent)
        if(msg.type==='frame')frames[i]++
      }
    })
    players.push(p)
    p.send({type:'queue',mode:'quick',doubles:true,compact:1,
      outfit:{character:i%4,tone:i%4,jersey:3,racket:2,skin:1}})
  }
  await Promise.all(players.map(p=>p.wait('queue',m=>!!m.queue.offer)))
  for(const p of players)p.send({type:'confirmMatch',offer:p.latest.queue.queue.offer})
  await Promise.all(players.map(p=>p.wait('welcome')))
  for(const p of players){
    const {code,seats}=p.latest.welcome.room
    assert.ok(seats.every(s=>s.outfit?.jersey===3))
    if(!rooms.has(code))rooms.set(code,[])
    rooms.get(code).push(p)
  }
  assert.equal(rooms.size,8)
  assert.ok([...rooms.values()].every(group=>group.length===4))
  const overflow=await player(server,'overflow')
  overflow.send({type:'queue',mode:'quick',doubles:false})
  await overflow.wait('notice',m=>m.text.includes('已满'))
  await overflow.close()
  await Promise.all(players.map(p=>p.wait('room',m=>!m.room.countdown)))
  const start=Date.now()
  measure=true
  input=setInterval(()=>{
    seq++
    for(const p of players){
      if(p.ws.readyState!==1||p.latest.room.room.status!=='playing')continue
      p.send({type:'input',round:1,epoch:p.latest.room.room.epoch,input:{seq,hit:'auto',assist:true,x:0,z:0,dash:0}})
      if(seq%5===0)p.send({type:'ping',sent:Date.now()})
    }
  },85)
  await delay(seconds*1000)
  clearInterval(input)
  measure=false
  const elapsed=(Date.now()-start)/1000
  latencies.sort((a,b)=>a-b)
  assert.ok(latencies.length>=players.length)
  assert.ok(frames.every(f=>f>=32))
  assert.ok(players.every(p=>p.ws.readyState===1))
  const samples=server.logs().split('\n').filter(line=>line.startsWith('{')).map(line=>JSON.parse(line))
  assert.ok(samples.some(s=>s.playing===8&&s.egressBytes>0&&s.aboveBudget))
  assert.match(server.errors(),/game_cost_warning/)
  assert.doesNotMatch(server.logs()+server.errors(),/test-user|openid|[a-f0-9]{32}/)
  console.log(JSON.stringify({players:players.length,rooms:rooms.size,seconds:elapsed,
    frames:frames.reduce((n,x)=>n+x,0),rttP95Ms:latencies[Math.floor(latencies.length*.95)],
    payloadKiBPerSecondPerPlayer:Number((bytes/1024/elapsed/players.length).toFixed(2)),
    peakRssMiB:Math.max(...samples.map(s=>s.rssMiB))}))
  const stopping=server.stop()
  await until('draining',async()=>(await server.get('/readyz')).status===503)
  assert.equal((await server.get('/healthz')).status,200)
  const pending=[]
  for(const group of rooms.values())if(group[0].latest.room.room.status==='playing'){
    group[0].send({type:'leave'})
    pending.push(group[1].wait('room',m=>m.room.status==='ended'))
  }
  await Promise.all(pending)
  await stopping
  console.log('Admission limit, cost warning, graceful stop and 32 simulated mobile connections OK')
}finally{
  clearInterval(input)
  for(const p of players)p.ws.terminate()
  await server.stop()
}
