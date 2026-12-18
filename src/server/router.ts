import { randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { createClient, type RedisClientType } from '@redis/client'
import type { WebSocket } from 'ws'
import { friendCodePattern, type Request, type ServerMessage } from '../game/protocol'
import type { GameSocket, Hub } from './hub'

// One process owns each simulation. The last two digits of an online code
// locate its slot, while the random lease value protects against stale relays.
// Redis holds only short leases. The live frame stream uses transient Pub/Sub.
const leaseMs=12_000
const nonce=()=>randomBytes(16).toString('hex')
type Op='open'|'input'|'pong'|'end'|'send'|'ping'|'close'
type Packet=[op:Op,from:string,id:string,payload?:string,key?:string]
type Edge={socket:WebSocket;key:string;last:number;owner?:string;opening:boolean;pending:string[]}
const notice=(text:string,reason?:'expired'|'notfound')=>JSON.stringify({type:'notice',text,reason} satisfies ServerMessage)

// Assign all compatible queue entries to the same available owner. When a
// process fills up or drains, another one starts taking new reservations.
const selectOwner=`
local prefix=KEYS[1]
local function ready(n)
  if n then
    local owner=redis.call('get',prefix..'ready:'..n)
    if owner and owner==redis.call('get',prefix..'slot:'..n) then return owner end
  end
end
local pool=ARGV[2]
local slot=pool~='' and redis.call('get',prefix..pool) or false
local owner=ready(slot)
if not owner then slot=ARGV[1] owner=ready(slot) end
if not owner then
  for i=0,99 do
    slot=tostring(i)
    owner=ready(slot)
    if owner then break end
  end
end
if owner and pool~='' then redis.call('psetex',prefix..pool,90000,slot) end
return owner`
const renew=`
if redis.call('get',KEYS[1])~=ARGV[1] then return 0 end
redis.call('pexpire',KEYS[1],ARGV[2])
if ARGV[3]=='1' then redis.call('psetex',KEYS[2],ARGV[2],ARGV[1]) else redis.call('del',KEYS[2]) end
for i=3,#KEYS do
  if redis.call('get',KEYS[i])~=ARGV[1] then return 0 end
  redis.call('pexpire',KEYS[i],ARGV[2])
end
return 1`
const claim=`
if redis.call('get',KEYS[1])~=ARGV[1] then return 0 end
local old=redis.call('get',KEYS[2])
if old and old~=ARGV[1] then return 0 end
redis.call('psetex',KEYS[2],ARGV[2],ARGV[1])
return 1`
const release=`
for i=1,#KEYS do
  if redis.call('get',KEYS[i])==ARGV[1] then redis.call('del',KEYS[i]) end
end
return 1`

class Relay extends EventEmitter implements GameSocket {
  readyState=1
  bufferedAmount=0
  constructor(readonly from:string,private emitWire:(op:Op,data?:string)=>void,private remove:()=>void){super()}
  send(data:string){if(this.readyState===1)this.emitWire('send',data)}
  ping(){if(this.readyState===1)this.emitWire('ping')}
  close(){
    if(this.readyState!==1)return
    this.readyState=3
    this.remove()
    this.emitWire('close')
    this.emit('close')
  }
  terminate(){this.close()}
}

export class RoomRouter {
  readonly id=nonce()
  slot=-1
  private hub?:Hub
  private links=new Map<string,Edge>()
  private peers=new Map<string,Relay>()
  private held=new Set<string>()
  private opening=new Map<string,{from:string;key:string;pending:string[]}>()
  private timer?:ReturnType<typeof setInterval>
  private closed=false
  private healthy=true
  private lastRefresh=Date.now()
  private refreshing=false
  private advertised=false
  private shutdown?:()=>void
  private constructor(private redis:RedisClientType,private sub:RedisClientType,private prefix:string){}
  get size(){return this.links.size}
  get forwarding(){return [...this.links.values()].some(e=>e.owner&&e.owner!==this.id)}
  get active(){return this.healthy&&!this.closed}
  connections(key:string){
    let n=0
    for(const e of this.links.values())if(e.key===key)n++
    return n
  }
  private get channel(){return this.prefix+'wire:'+this.id}
  private get lease(){return this.prefix+'slot:'+this.slot}
  private get readiness(){return this.prefix+'ready:'+this.slot}
  private player(key:string){return this.prefix+'seat:'+key}
  static async open(endpoint:string,namespace:string){
    if(!/^[a-zA-Z0-9_-]{1,48}$/.test(namespace))throw Error('ROOM_NAMESPACE 无效')
    const socket={reconnectStrategy:false as const,connectTimeout:3500}
    const options=endpoint.startsWith('/')?{socket:{...socket,path:endpoint}}:{url:endpoint,socket}
    const redis=createClient({...options,disableOfflineQueue:true,commandsQueueMaxLength:4096})
    const sub=redis.duplicate()
    const router=new RoomRouter(redis,sub,'{feather:'+namespace+'}:')
    for(const client of [redis,sub])client.on('error',()=>router.fail())
    try{
      await redis.connect()
      await sub.connect()
      await sub.subscribe(router.channel,text=>router.message(text))
      for(let i=0;i<100;i++){
        router.slot=i
        if(await redis.set(router.lease,router.id,{NX:true,PX:leaseMs})){
          router.lastRefresh=Date.now()
          return router
        }
      }
      throw Error('no slot')
    }catch{
      await router.close()
      throw Error('Redis 路由启动失败，请检查连接和可用实例槽位')
    }
  }
  async attach(hub:Hub,shutdown:()=>void){
    this.hub=hub
    this.shutdown=shutdown
    await this.refresh()
    this.timer=setInterval(()=>this.sweep(),350)
    this.timer.unref()
  }
  private fail(){
    if(!this.active)return
    this.healthy=false
    this.hub?.beginDrain()
    for(const edge of this.links.values())edge.socket.terminate()
    this.shutdown?.()
  }
  private async refresh(){
    this.refreshing=true
    try{
      const keys=[this.lease,this.readiness,...[...this.held].map(key=>this.player(key))]
      const before=Date.now()
      this.advertised=!!this.hub?.hasSpace
      const ok=await this.redis.eval(renew,{keys,arguments:[this.id,String(leaseMs),this.advertised?'1':'0']})
      if(ok!==1||Date.now()-before>leaseMs/2)this.fail()
      else this.lastRefresh=before
    }catch{this.fail()}finally{this.refreshing=false}
  }
  private release(keys:string[]){
    return this.redis.eval(release,{keys,arguments:[this.id]}).catch(()=>this.fail())
  }
  private prune(){
    const stale=[]
    for(const key of this.held){
      if(this.hub?.claimed(key)||[...this.opening.values()].some(item=>item.key===key))continue
      this.held.delete(key)
      stale.push(this.player(key))
    }
    if(stale.length)void this.release(stale)
  }
  private sweep(){
    if(!this.active)return
    const now=Date.now()
    if(now-this.lastRefresh>=leaseMs*.7)return this.fail()
    this.prune()
    if(!this.refreshing&&(now-this.lastRefresh>=2000||this.hub?.hasSpace!==this.advertised))void this.refresh()
    for(const {socket,last} of this.links.values())if(now-last>9500)socket.terminate()
  }
  drain(){return this.release([this.readiness])}
  private post(to:string,op:Op,id:string,payload?:string,key?:string){
    if(!this.active)return
    const packet:Packet=[op,this.id,id,payload,key]
    if(to===this.id){this.receive(packet);return}
    void this.redis.publish(this.prefix+'wire:'+to,JSON.stringify(packet)).then(n=>{
      if(!n){
        if(op==='open'||op==='input'||op==='pong')this.links.get(id)?.socket.terminate()
        else if(op==='send'||op==='ping')this.peers.get(id)?.terminate()
      }
    }).catch(()=>this.fail())
  }
  private message(text:string){
    try{this.receive(JSON.parse(text))}catch{this.fail()}
  }
  private receive([op,from,id,data,key]:Packet){
    if(!this.active)return
    if(op==='open'&&data&&key&&this.hub&&!this.peers.has(id)&&!this.opening.has(id)){
      void this.accept(from,id,data,key).catch(()=>this.fail())
      return
    }
    if(op==='send'||op==='ping'||op==='close'){
      const edge=this.links.get(id)
      if(!edge||edge.owner!==from)return
      const ws=edge.socket
      if(ws.readyState!==1)return
      edge.last=Date.now()
      if(op==='close')ws.close(1000,'end')
      else if(op==='ping')ws.ping()
      else if(ws.bufferedAmount>131072)ws.terminate()
      else if(data)ws.send(data)
      return
    }
    const pending=this.opening.get(id)
    if(pending?.from===from){
      if(op==='end')this.opening.delete(id)
      else if(op==='input'&&data&&pending.pending.length<12)pending.pending.push(data)
      return
    }
    const peer=this.peers.get(id)
    if(!peer||peer.from!==from)return
    if(op==='input'&&data)peer.emit('message',data,false)
    if(op==='pong')peer.emit('pong')
    if(op==='end'){peer.close();this.prune()}
  }
  private async accept(from:string,id:string,data:string,key:string){
    const hub=this.hub!
    const deny=(msg:string)=>{
      this.opening.delete(id)
      this.post(from,'send',id,notice(msg))
      this.post(from,'close',id)
    }
    if(hub.clients.size+this.opening.size>=48||[...hub.clients].filter(c=>c.principal===key).length>=3)
      return deny('对战服务繁忙，请稍后重试')
    const first:Request=JSON.parse(data)
    const read=first.type==='rank'||first.type==='book'&&first.command?.op!=='delete'
    const pending:string[]=[]
    this.opening.set(id,{from,key,pending})
    if(!read){
      const ok=await this.redis.eval(claim,{keys:[this.lease,this.player(key)],arguments:[this.id,String(leaseMs)]})
      if(ok!==1)return deny('你已在其他房间或匹配中，请稍后重试')
      this.held.add(key)
    }
    if(!this.active||!this.opening.delete(id))return
    const peer=new Relay(from,(op,s)=>this.post(from,op,id,s),()=>this.peers.delete(id))
    this.peers.set(id,peer)
    hub.connect(peer,false,key,false)
    peer.emit('message',data,false)
    for(const input of pending)peer.emit('message',input,false)
  }
  private async route(msg:Request,key:string){
    if(msg.type==='join'||msg.type==='recover'||msg.type==='resume'){
      if(typeof msg.code!=='string'||!friendCodePattern.test(msg.code))return
      return this.redis.get(this.prefix+'slot:'+Number(msg.code.slice(-2)))
    }
    if(msg.type==='rank'||msg.type==='book')return (await this.redis.get(this.player(key)))||this.id
    if(msg.type==='queue'||msg.type==='create'){
      if(!this.hub?.accepting)return
      const pool=msg.type==='create'?'':'pool:'+(msg.mode==='ranked'?'ranked':'quick')+(msg.doubles?'2':'1')
      return await this.redis.eval(selectOwner,{keys:[this.prefix],arguments:[String(this.slot),pool]}) as string|null
    }
  }
  connect(socket:WebSocket,key:string){
    const id=nonce(), edge:Edge={key,socket,opening:false,pending:[],last:Date.now()}
    this.links.set(id,edge)
    socket.on('close',()=>{
      this.links.delete(id)
      if(edge.owner)this.post(edge.owner,'end',id)
    })
    socket.on('error',()=>socket.terminate())
    socket.on('pong',()=>{if(edge.owner)this.post(edge.owner,'pong',id)})
    let since=0, count=0
    socket.on('message',(raw,binary)=>{
      if(binary)return
      if(Date.now()-since>=1000){since=Date.now();count=0}
      if(++count>160)return
      const data=raw.toString()
      let msg:Request
      try{msg=JSON.parse(data)}catch{return}
      if(!msg||typeof msg.type!=='string')return
      if(msg.type==='ping'&&!edge.opening&&!edge.owner)return
      if(edge.opening||edge.owner){
        // One socket has exactly one entry intent. A second room or book
        // operation always needs a new authenticated route.
        if(['queue','join','create','recover','resume','book','rank'].includes(msg.type))return
        if(edge.owner)this.post(edge.owner,'input',id,data)
        else if(edge.pending.length<12)edge.pending.push(data)
        return
      }
      edge.opening=true
      void this.route(msg,key).then(owner=>{
        if(!this.links.has(id)||socket.readyState!==1)return
        if(!owner){
          const restore=msg.type==='recover'||msg.type==='resume'
          socket.send(restore?notice('房间已关闭或重连已超时','expired'):
            msg.type==='join'?notice('未找到房间，请核对房间码','notfound'):notice('对战场地暂不可用，请稍后重试'))
          socket.close()
          return
        }
        edge.owner=owner
        this.post(owner,'open',id,data,key)
        for(const input of edge.pending)this.post(owner,'input',id,input)
        edge.pending=[]
      }).catch(()=>this.fail())
    })
    socket.send(JSON.stringify(this.hub!.hello()))
  }
  async close(){
    if(this.closed)return
    this.closed=true
    clearInterval(this.timer)
    for(const e of this.links.values())e.socket.terminate()
    for(const p of this.peers.values())p.terminate()
    if(this.healthy&&this.redis.isReady)await this.release([this.readiness,this.lease,...[...this.held].map(k=>this.player(k))])
    for(const client of [this.sub,this.redis])if(client.isOpen)client.destroy()
  }
}

export async function configuredRouter(env:NodeJS.ProcessEnv){
  const mode=env.ROOM_ROUTING||'local'
  if(mode==='local')return
  if(mode!=='redis')throw Error('ROOM_ROUTING 仅支持 local 或 redis')
  if(!env.REDIS_URL||!(/^rediss?:\/\//.test(env.REDIS_URL)||env.HOST==='127.0.0.1'&&env.REDIS_URL.startsWith('/')))throw Error('请配置内网 REDIS_URL')
  try{return await RoomRouter.open(env.REDIS_URL,env.ROOM_NAMESPACE||'badminton')}
  catch{throw Error('Redis 路由启动失败，请检查环境变量和内网连通性')}
}
