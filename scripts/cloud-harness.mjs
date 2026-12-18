import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'

const appId='wx'+'0'.repeat(16)
export async function until(label,check,ms=5000){
  const stop=Date.now()+ms
  while(!await check()){
    if(Date.now()>stop)throw Error('Timed out: '+label)
    await delay(12)
  }
}
export async function cloud(env={}){
  // Always use a new loopback server, synthetic players and no user settings.
  const child=spawn(process.execPath,['dist/cloudrun/server.cjs'],{
    env:{HOST:'127.0.0.1',PORT:'0',WECHAT_APPID:appId,DRAIN_SECONDS:'0',RECORDS_DRIVER:'off',...env}
  })
  const done=once(child,'exit')
  let logs='',errors=''
  child.stderr.on('data',data=>{errors+=data})
  child.stdout.on('data',data=>{logs+=data})
  try{
    await until('service ready',()=>/端口 (\d+)/.test(logs)||child.exitCode!==null,8000)
    const port=Number(logs.match(/端口 (\d+)/)?.[1])
    assert.ok(port,errors)
    const get=url=>fetch('http://127.0.0.1:'+port+url)
    const stop=async()=>{if(child.exitCode===null)child.kill();await done}
    return {port,get,stop,done,logs:()=>logs,errors:()=>errors}
  }catch(error){child.kill();throw error}
}
export async function player(server,name,observe=()=>{}){
  const ws=new WebSocket('ws://127.0.0.1:'+server.port+'/play',{headers:{'x-wx-appid':appId,'x-wx-openid':'test-user-'+name}})
  const latest={}
  const send=msg=>ws.send(JSON.stringify(msg))
  const wait=(type,check=()=>true,ms)=>until(name+' '+type,()=>latest[type]&&check(latest[type]),ms)
  ws.on('message',buf=>{
    const msg=JSON.parse(buf)
    latest[msg.type]=msg
    observe(msg,buf.length)
  })
  ws.on('error',()=>{})
  await wait('hello')
  const close=async()=>{if(ws.readyState===3)return;const done=once(ws,'close');ws.close();await done}
  return {latest,send,wait,close,ws,name}
}
