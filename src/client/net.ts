import { codePattern, parseInvite, type Room, type Request, type ServerMessage } from '../game/protocol'
import { clamp, STEP, type State } from '../game/model'
import type { NetworkInfo } from './ui'
import { offline } from './prefs'

const storage='feather.rush.resume'
type RecordKey={token:string;address:string;code:string}
type NetEvent='rooms'|'hello'|'room'|'error'|'disconnect'|'left'|'frame'
export class Link {
  info:NetworkInfo={status:'连接中',local:!offline(),address:location.host,addresses:[],rooms:[],ping:-1}
  id=''
  room?:Room
  private ws?:WebSocket
  private openTimer=0
  private reconnect=0
  private stopAt=0
  private heartbeat=0
  private token?:RecordKey
  private current?:State
  private prev?:State
  private last=0
  private pending?:Request
  private requested=false
  private retries=0
  constructor(private onEvent:(kind:NetEvent,detail?:string)=>void){}
  get ready(){return this.ws?.readyState===WebSocket.OPEN}
  get online(){return this.ready&&!!this.room&&this.info.status==='已连接'}
  get joining(){return this.requested || !!this.pending}
  get resuming(){return !!this.token&&!this.online}
  get latest(){return this.current}
  private save(record?:RecordKey) {
    this.token=record
    try{if(record)sessionStorage.setItem(storage,JSON.stringify(record));else sessionStorage.removeItem(storage)}catch{}
  }
  restore(){
    try{
      const token=JSON.parse(sessionStorage.getItem(storage)||'null')
      if(!token||!parseInvite(token.address)?.address||!codePattern.test(token.code)||!token.token)return false
      this.save(token);this.connect(token.address,{type:'resume',token:token.token,code:token.code});return true
    }catch{return false}
  }
  browse(address=location.host){
    if(this.info.address===address&&this.ready){this.send({type:'browse'});return}
    if(!address){this.info.status='单文件';this.onEvent('rooms');return}
    this.connect(address,{type:'browse'})
  }
  request(msg:Request,address=location.host){
    if(this.joining&&this.pending?.type!=='browse')return
    if(address===this.info.address && this.ready) {
      this.requested=true;this.send(msg)
    } else this.connect(address,msg)
  }
  send(msg:Request){
    if(this.ready)this.ws!.send(JSON.stringify(msg))
  }
  leave(){
    if(this.room)this.send({type:'leave'})
    this.clear()
  }
  private clear(){
    this.stopSocket();this.save()
    this.id='';this.room=this.prev=this.current=undefined
    this.requested=false;this.retries=0;this.stopAt=0;this.pending=undefined
    this.info={status:'连接中',local:!offline(),address:location.host,addresses:[],rooms:[],ping:-1}
  }
  private stopSocket(){
    clearTimeout(this.openTimer);clearTimeout(this.reconnect);clearInterval(this.heartbeat)
    const ws=this.ws;this.ws=undefined
    if(ws){ws.onclose=ws.onmessage=ws.onerror=ws.onopen=null;ws.close()}
  }
  private connect(address:string,action:Request){
    this.stopSocket();this.pending=action;this.requested=false
    this.info.status='连接中'
    if(this.info.address!==address){
      this.info.address=address;this.info.local=false;this.info.addresses=[];this.info.rooms=[]
    }
    this.onEvent('rooms')
    try{
      const ws=this.ws=new WebSocket('ws://'+address+'/play')
      ws.onmessage=ev=>{
        if(this.ws!==ws)return
        let msg:ServerMessage
        try{msg=JSON.parse(ev.data)}catch{return}
        if(msg?.type==='hello'){
          if(msg.v!==1||!Array.isArray(msg.addresses))return
          clearTimeout(this.openTimer)
          this.info.addresses=msg.addresses
          this.info.local=!!msg.local&&address===location.host
          if(!this.token)this.info.status='已连接'
          this.heartbeat=window.setInterval(()=>this.send({type:'ping',sent:performance.now()}),2000)
          this.send({type:'ping',sent:performance.now()})
          const ask=this.pending;this.pending=undefined
          if(ask){this.requested=ask.type!=='browse';this.send(ask)}
          this.onEvent('hello');return
        }
        this.handle(msg)
      }
      ws.onerror=()=>{}
      ws.onclose=()=>{if(ws===this.ws)this.fail()}
      this.openTimer=window.setTimeout(()=>{if(this.ws===ws)this.fail()},3500)
    }catch{this.fail()}
  }
  private fail(){
    this.stopSocket();this.requested=false;this.pending=undefined
    if(this.token){
      if(!this.stopAt)this.stopAt=Date.now()+17500
      if(Date.now()<this.stopAt) {
        this.info.status='正在重连';this.onEvent('disconnect')
        const {code,token,address}=this.token
        this.reconnect=window.setTimeout(()=>this.connect(address,{type:'resume',code,token}),Math.min(2000,450*(++this.retries)))
        return
      }
      this.clear();this.onEvent('left','连接已断开，请重新加入房间');return
    }
    this.info.status='连接失败';this.onEvent('rooms')
    this.onEvent('error','无法连接，请核对局域网地址和房主的游戏窗口')
  }
  private handle(msg:ServerMessage) {
    switch(msg.type) {
      case 'list':
        if(!Array.isArray(msg.rooms))return
        this.info.rooms=msg.rooms
        this.onEvent('rooms');break
      case 'welcome':
        this.room=msg.room;this.id=msg.id
        this.requested=false;this.info.status='已连接';this.retries=0;this.stopAt=0
        this.save({address:this.info.address,code:msg.room.code,token:msg.token})
        this.onEvent('room');break
      case 'room':
        if(!this.id)return
        if(msg.room.round!==this.room?.round||msg.room.status==='lobby')this.current=this.prev=undefined
        this.room=msg.room;this.onEvent('room');break
      case 'sync':
        if(this.room?.round!==msg.round)return
        this.prev=this.current;this.current=msg.state;this.last=performance.now()
        this.onEvent('frame');break
      case 'left':
        this.clear();this.onEvent('left',msg.text);break
      case 'notice':
        this.requested=false
        if(msg.reason==='expired'){this.clear();this.onEvent('left',msg.text)}
        else this.onEvent('error',msg.text)
        break
      case 'pong':this.info.ping=Math.round(Math.max(0,performance.now()-msg.sent));break
    }
  }
  // Present at most one network sample behind the authoritative server. Never
  // blend a serve reset or a new racket contact with the previous trajectory.
  sample(now:number) {
    const a=this.prev,b=this.current
    if(!b||!a||a.phase!==b.phase||a.hits!==b.hits||a.tick>=b.tick||b.tick-a.tick>9||this.room?.paused||this.room?.waiting.length)return b
    const alpha=clamp((now-this.last+7)/((b.tick-a.tick)*STEP*1000),0,1)
    if(alpha>=1)return b
    const lerp=(x:number,y:number)=>x+alpha*(y-x)
    const players=b.players.map((to,i)=>{
      const from=a.players[i]
      return {...to,x:lerp(from.x,to.x),z:lerp(from.z,to.z),swing:to.swing>from.swing?to.swing:lerp(from.swing,to.swing)}
    })
    const ball={x:lerp(a.ball.x,b.ball.x),y:lerp(a.ball.y,b.ball.y),z:lerp(a.ball.z,b.ball.z)}
    const flight=a.flight&&b.flight?{...b.flight,time:lerp(a.flight.time,b.flight.time)}:b.flight
    return {...b,players,ball,flight,timer:lerp(a.timer,b.timer)}
  }
}
