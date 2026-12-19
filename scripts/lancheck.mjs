import { spawn } from 'node:child_process'
import { WebSocket } from 'ws'
import assert from 'node:assert/strict'
const procs=[]
const sockets=[]
const waitFor=async(condition,ms=5200)=>{
  const start=Date.now()
  while(Date.now()-start<=ms){
    const result=condition()
    if(result)return result
    await new Promise(resolve=>setTimeout(resolve,35))
  }
  throw Error('no response from LAN room')
}
async function createInstance() {
  const proc=spawn(process.execPath,['dist/server.cjs','--port=0','--parent'],{stdio:['pipe','pipe','inherit']})
  procs.push(proc)
  let text=''
  proc.stdout.on('data',chunk=>text+=chunk.toString())
  await waitFor(()=>text.includes('FEATHER_READY '))
  return text.match(/127\.0\.0\.1:(\d+)/)[1]
}
async function connect(base,fromPort){
  const ws=new WebSocket('ws://'+base+'/play',{origin:'http://127.0.0.1:'+fromPort})
  sockets.push(ws)
  const all=[]
  ws.on('message',data=>all.push(JSON.parse(data.toString())))
  const take=(type,pred=()=>true)=>waitFor(()=>all.find(m=>m.type===type&&pred(m)))
  const hello=await take('hello')
  return {all,take,hello,send:o=>ws.send(JSON.stringify(o))}
}
try{
  const [a,b]=await Promise.all([createInstance(),createInstance()])
  const local=await connect('127.0.0.1:'+b,b)
  local.send({type:'browse'});await local.take('list')
  const host=await connect('127.0.0.1:'+a,a)
  const outfit={character:1,tone:2,jersey:3,racket:1,skin:2}
  host.send({type:'create',name:'测试',outfit,rules:{doubles:false,target:5,venue:0}})
  const lobby=await host.take('welcome')
  const code=lobby.room.code
  const rooms=await local.take('list',m=>m.rooms.some(r=>r.code===code))
  const remote=rooms.rooms.find(r=>r.code===code)
  assert.ok(remote.address.endsWith(':'+a))
  assert.equal(rooms.rooms.filter(r=>r.code===code).length,1)
  assert.equal(remote.outfit,undefined)
  const guest=await connect(remote.address,b)
  guest.send({type:'join',code,name:'测试 2'})
  assert.deepEqual((await guest.take('welcome')).room.seats[0].outfit,outfit)
  guest.send({type:'dress',outfit:{...outfit,skin:3}})
  await host.take('room',m=>m.room.seats[1]?.outfit?.skin===3)
  guest.send({type:'ready',ready:true})
  await host.take('room',m=>m.room.seats[1]?.ready)
  host.send({type:'start'})
  const serve=await guest.take('sync')
  assert.equal(serve.state.phase,'serve')
  console.log('UDP discovery ('+(remote.address.startsWith('127.')?'same computer':'LAN')+'), join, outfits and serve OK')
  host.send({type:'leave'})
  guest.send({type:'leave'})
}finally{
  for(const w of sockets)w.close()
  for(const p of procs)p.kill('SIGTERM')
}
