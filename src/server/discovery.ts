import {createSocket, type RemoteInfo, type Socket} from 'node:dgram'
import {networkInterfaces} from 'node:os'
import {randomBytes} from 'node:crypto'
import { DISCOVERY_PORT,codePattern,privateHost, type RoomCard } from '../game/protocol'
import {userName} from '../game/model'

export function adapters() {
  return Object.entries(networkInterfaces()).flatMap(([name,list])=>(list||[])
    .filter(a=>!a.internal && a.family==='IPv4' && privateHost(a.address))
    .map(a=>({ip:a.address, name, broadcast:a.address.split('.').map((n,i)=>+n|(255^+a.netmask.split('.')[i])).join('.')})))
    .sort((a,b)=>priority(a.name)-priority(b.name))
}
const priority=(name:string)=>/^(en\d|wi-?fi|eth|以太网|WLAN)/i.test(name)?0: /utun|tun|vpn|bridge|vmware|vbox|docker|wsl|virtual/i.test(name)?2:1
export const cleanIP = (raw='')=>raw.replace(/^::ffff:/,'').replace(/^::1$/,'127.0.0.1')
const prefix='FeatherRush/1 '
// Some hosts don't reflect their own broadcast to a second local game process.
// This extra path is confined to the loopback interface, with zero multicast TTL.
const localGroup='239.255.78.88'
export class Discovery {
  private sock?:Socket
  private id=randomBytes(6).toString('hex')
  private remote = new Map<string,{stamp:number,card:RoomCard,source:string}>()
  private loopback=false
  private last=0
  private ready=false
  constructor(private port:number,private rooms:()=>RoomCard[],private notify:()=>void){}
  start() {
    if(this.sock)return
    const sock=this.sock=createSocket({type:'udp4',reuseAddr:true})
    sock.on('error',()=>{ /* Manual invitations remain usable on networks without UDP. */ })
    sock.on('message',(data,from)=>this.onPacket(data,from))
    sock.bind(DISCOVERY_PORT,'0.0.0.0',()=>{
      try{
        sock.setBroadcast(true)
        try{
          sock.setMulticastTTL(0)
          sock.setMulticastInterface('127.0.0.1')
          sock.addMembership(localGroup,'127.0.0.1')
          this.loopback=true
        }catch{ /* LAN broadcast still works without a multicast-capable loopback. */ }
        this.ready=true
        this.announce()
      }catch{}
    })
    sock.unref()
  }
  private onPacket(data:Buffer,from:RemoteInfo) {
    if(data.length>1900 || !privateHost(from.address) || !data.toString().startsWith(prefix))return
    try {
      const info=JSON.parse(data.subarray(prefix.length).toString())
      if(info.id===this.id || typeof info.id!=='string' || !Number.isInteger(info.port) || info.port<1024 || info.port>65535 || !Array.isArray(info.rooms))return
      const ip=from.address+':'+info.port
      let changed=false
      const seen=new Set<string>()
      for(const room of info.rooms.slice(0,8)){
        if(typeof room?.code!=='string'||!codePattern.test(room.code)||![2,4].includes(room.cap)||!Number.isInteger(room.occupied)||room.occupied<1||room.occupied>room.cap||![5,11,21].includes(room.target)) continue
        const card:RoomCard={code:room.code,title:userName(room.title),occupied:room.occupied,cap:room.cap,target:room.target,address:ip}
        const key=ip+'/'+room.code
        seen.add(key)
        if(this.remote.size>=80 && !this.remote.has(key))continue
        if(JSON.stringify(this.remote.get(key)?.card)!==JSON.stringify(card))changed=true
        this.remote.set(key,{stamp:Date.now(),card,source:info.id})
      }
      for(const [key,val] of this.remote)if(val.card.address===ip && !seen.has(key)){this.remote.delete(key);changed=true}
      if(changed)this.notify()
    }catch{}
  }
  list(){
    const result=new Map<string,RoomCard>()
    for(const {card,source} of this.remote.values()){
      const key=source+'/'+card.code
      if(!result.has(key)||!card.address.startsWith('127.'))result.set(key,card)
    }
    return [...result.values()]
  }
  tick(){
    if(!this.sock)return
    let changed=false
    const now=Date.now()
    for(const [k,item] of this.remote)if(now-item.stamp>5100){this.remote.delete(k);changed=true}
    if(changed)this.notify()
    if(this.rooms().length && now-this.last>=1450)this.announce()
  }
  announce(){
    if(!this.ready)return
    this.last=Date.now()
    const payload=Buffer.from(prefix+JSON.stringify({id:this.id,port:this.port,rooms:this.rooms().slice(0,8)}))
    const addresses=new Set(adapters().filter(a=>priority(a.name)<2).map(a=>a.broadcast))
    if(this.loopback)addresses.add(localGroup)
    for (const addr of addresses) {
      try{this.sock?.send(payload,DISCOVERY_PORT,addr,()=>{})}catch{}
    }
  }
  close(){
    try{this.sock?.close()}catch{}
    this.sock=undefined;this.ready=false;this.loopback=false
  }
}
