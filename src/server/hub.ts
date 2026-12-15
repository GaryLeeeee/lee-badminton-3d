import { randomBytes,randomInt } from 'node:crypto'
import { WebSocket } from 'ws'
import { Match } from '../game/sim'
import { asInput, asRules, makeBot, STEP, userName, type Seat, type Skill, type Rules } from '../game/model'
import { canStart, friendCodePattern, type Request, type Room, type RoomCard, type ServerMessage } from '../game/protocol'
import { Discovery, adapters } from './discovery'

type Client = {
  ws:WebSocket; local:boolean; id:string; token:string; match?:Table; browsing:boolean
  live:boolean; budget:number; since:number; lastInput:number; principal?:string; lastActivity:number
}
type Table = { room:Room; people:Map<string,Client>; game?:Match; missing:Map<string,number>; frame:number; remain:number }
type HubOptions = { grace?:number } & (
  | {mode:'lan';port:number;discovery:boolean}
  | {mode:'friends'}
)
const makeId = (n=8)=>randomBytes(n).toString('hex')
const ALPHABET='ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function send(c:Client,msg:ServerMessage) {
  if(c.ws.readyState===WebSocket.OPEN)c.ws.send(JSON.stringify(msg))
}
function reject(c:Client,text:string,reason?:'expired'|'notfound'){send(c,{type:'notice',text,reason})}
function seatOf(c:Client) { return c.match?.room.seats.findIndex(p=>p?.id===c.id) ?? -1 }
function guest(player:Client, name:string, host=false):Seat {
  return {id:player.id,name:userName(name),ready:host,bot:0,online:true}
}
const openSlot=(lobby:Room,index:number)=>Number.isInteger(index)&&index>=0&&index<lobby.seats.length
const level=(n:unknown):n is Skill=>n===1||n===2||n===3

export class Hub {
  readonly clients=new Set<Client>()
  readonly tables=new Map<string,Table>()
  private lan?:Discovery
  private attempts=new Map<string,{since:number; count:number}>()
  private last=performance.now()
  private lastClean=0
  private lastPing=0
  private timer:ReturnType<typeof setInterval>
  private readonly grace:number
  private readonly online:boolean
  private readonly port:number
  constructor(options:HubOptions) {
    this.online=options.mode==='friends'
    this.grace=options.grace??18000
    this.port=options.mode==='lan'?options.port:0
    if(options.mode==='lan'&&options.discovery)this.lan=new Discovery(options.port,()=>this.cards(),()=>this.lists())
    this.timer=setInterval(()=>this.pulse(),1000/120)
    this.timer.unref()
  }
  connect(ws:WebSocket,local:boolean,principal?:string) {
    const c:Client={ws,id:makeId(),token:makeId(24),local,principal,browsing:false,live:true,budget:0,since:0,lastInput:0,lastActivity:Date.now()}
    this.clients.add(c)
    ws.on('message',(buf,binary)=>{
      if(binary||!this.clients.has(c))return
      if(Date.now()-c.since>1000){c.budget=0;c.since=Date.now()}
      if(++c.budget>160)return
      try{
        const msg=JSON.parse(buf.toString())
        if(msg && typeof msg.type==='string')this.handle(c,msg)
      }catch{reject(c,'消息格式有误')}
    })
    ws.on('error',()=>ws.terminate())
    ws.on('pong',()=>{c.live=true})
    ws.on('close',()=>{
      this.clients.delete(c)
      if(!c.match)return
      const m=c.match,seat=m.room.seats[seatOf(c)]
      if(!seat)return
      seat.online=false
      m.missing.set(c.id,Date.now()+this.grace)
      // The entire table is frozen during the grace period. Discard any
      // queued inputs on both teams before play resumes.
      if(m.game)for(const p of m.game.s.players)m.game.release(p.i,true)
      this.update(m)
    })
    if(this.online)send(c,{type:'hello',local:false,v:1,online:true,addresses:[]})
    else send(c,{type:'hello',local,v:1,addresses:adapters().map(a=>a.ip+':'+this.port)})
  }
  private cards():RoomCard[]{
    return [...this.tables.values()].filter(m=>m.room.status==='lobby' && m.room.seats.some(p=>p?.id===m.room.host&&p.online)).map(({room})=>({
      code:room.code,title:room.seats.find(p=>p?.id===room.host)?.name||'房主',address:'',
      cap:room.rules.doubles?4:2,occupied:room.seats.filter(Boolean).length,target:room.rules.target
    }))
  }
  private list(c:Client){
    send(c,{type:'list',rooms:[...this.cards(),...c.local&&this.lan?this.lan.list():[]]})
  }
  private lists() {for(const c of this.clients)if(c.browsing)this.list(c)}
  private roomChange() {this.lists();this.lan?.announce()}
  private sync(m:Table,only?:Client){
    if(!m.game)return
    const data=JSON.stringify({type:'sync',state:m.game.s,round:m.room.round} satisfies ServerMessage)
    for(const c of (only?[only]:m.people.values())){
      if(c.ws.readyState===WebSocket.OPEN && (c.ws.bufferedAmount<64000 || m.game.s.phase==='end'))c.ws.send(data)
    }
  }
  private update(m:Table,listing=true) {
    m.room.waiting=m.room.seats.filter(p=>p&&!p.online).map(p=>p!.name)
    for(const peer of m.people.values()) send(peer,{type:'room',room:m.room})
    if(listing)this.roomChange()
  }
  private welcome(c:Client,m:Table){
    c.match=m;c.browsing=false;m.people.set(c.id,c)
    m.room.waiting=m.room.seats.filter(p=>p&&!p.online).map(p=>p!.name)
    send(c,{type:'welcome',id:c.id,token:c.token,room:m.room})
    this.update(m);this.sync(m,c)
  }
  private create(c:Client,name:string,rules:Rules){
    if(!this.online&&!c.local)return reject(c,'请在运行游戏的房主电脑上创建房间')
    if(this.tables.size>=8)return reject(c,'房间已满，请先关闭不用的房间')
    let code=''
    do{
      code=this.online?String(randomInt(100000,1000000)):Array.from({length:6},()=>ALPHABET[randomInt(ALPHABET.length)]).join('')
    } while(this.tables.has(code))
    const seats:(Seat|null)[]=Array(rules.doubles?4:2).fill(null);seats[0]=guest(c,name,true)
    const room:Room={code,host:c.id,seats,rules,status:'lobby',waiting:[],paused:false,round:0}
    const m:Table={room,people:new Map(),missing:new Map(),frame:0,remain:0}
    this.tables.set(code,m)
    this.lan?.start()
    this.welcome(c,m)
  }
  private leave(c:Client,message='') {
    const m=c.match
    if(!m)return
    const at=seatOf(c), room=m.room
    m.people.delete(c.id);m.missing.delete(c.id);c.match=undefined
    c.token=makeId(24)
    send(c,{type:'left',text:message})
    if(!m.people.size) {
      this.tables.delete(room.code);this.roomChange();return
    }
    if(at>=0){
      if(m.game&&room.status!=='lobby'){
        room.seats[at]=makeBot(at,2);m.game.s.players[at].bot=2;m.game.release(at)
      }else room.seats[at]=null
    }
    if(c.id===room.host) {
      const next=room.seats.find(p=>p&&!p.bot&&p.online)??room.seats.find(p=>p&&!p.bot)
      if(next){room.host=next.id;next.ready=true;room.paused=false}
    }
    this.update(m)
  }
  private resetReady(room:Room){
    for(const seat of room.seats)if(seat&&!seat.bot)seat.ready=room.host===seat.id
  }
  private changeRules(m:Table,rules:Rules,c:Client){
    const r=m.room
    if(rules.doubles!==r.rules.doubles){
      if(rules.doubles)r.seats.push(null,null)
      else {
        const humans=r.seats.filter((p):p is Seat=>!!p&&!p.bot)
        if(humans.length>2)return reject(c,'还有超过两名玩家，无法切换单打')
        const host=humans.find(p=>p.id===c.id)!
        const guest=humans.find(p=>p.id!==c.id)
        r.seats=[host,guest||null]
      }
    }
    r.rules=rules;this.resetReady(r);this.update(m)
  }
  private handle(c:Client,msg:Request) {
    if(msg.type==='ping') {if(Number.isFinite(msg.sent))send(c,{type:'pong',sent:msg.sent});return}
    c.lastActivity=Date.now()
    if(!c.match){
      if(msg.type==='browse') {
        if(this.online)return reject(c,'好友房仅支持房间码加入')
        if(c.local)this.lan?.start()
        c.browsing=true;this.list(c);return
      }
      if(this.online && (msg.type==='join'||msg.type==='create'||msg.type==='resume')){
        const key=c.principal||c.id
        const quota=this.attempts.get(key)
        if(!quota||c.lastActivity-quota.since>=60000)this.attempts.set(key,{since:c.lastActivity,count:1})
        else if(++quota.count>24)return reject(c,'操作太频繁，请稍后再试')
        if(msg.type!=='create'&&(typeof msg.code!=='string'||!friendCodePattern.test(msg.code)))
          return reject(c,'请输入正确的六位房间码','notfound')
        if(c.principal && msg.type!=='resume'){
          for(const table of this.tables.values())for(const peer of table.people.values()){
            if(peer.principal===c.principal)return reject(c,'你已在房间中，请先退出或稍后重试')
          }
        }
      }
      // Use room-scoped aliases, never the WeChat identity or user-supplied text.
      if(msg.type==='create')return this.create(c,this.online?'球友1':msg.name,asRules(msg.rules))
      if(msg.type==='join'||msg.type==='resume'){
        const m=this.tables.get(String(msg.code).toUpperCase())
        if(msg.type==='resume'){
          const prev=m && [...m.people.values()].find(p=>p.token===msg.token && p.principal===c.principal)
          if(!m || !prev || (m.missing.get(prev.id)??Infinity)<=Date.now())return reject(c,'房间已关闭或重连已超时','expired')
          const at=seatOf(prev)
          if(at<0)return reject(c,'座位已失效','expired')
          prev.match=undefined;this.clients.delete(prev);prev.ws.close(1000,'reconnected')
          c.id=prev.id;c.token=prev.token;m.missing.delete(prev.id)
          m.room.seats[at]!.online=true
          this.welcome(c,m);return
        }
        if(!m)return reject(c,this.online?'未找到房间，请核对房间码':'未找到房间，请核对房间码或邀请链接','notfound')
        if(m.room.status!=='lobby')return reject(c,'这间房正在对战，等本局结束再加入')
        const seat=m.room.seats.findIndex(p=>p===null)
        if(seat<0)return reject(c,'座位已满，可以请房主移除一名机器人')
        const player=guest(c,this.online?'球友':msg.name)
        const taken=new Set(m.room.seats.map(seat=>seat?.name))
        if(this.online)for(let j=1;j<=4;j++)if(!taken.has('球友'+j)){player.name='球友'+j;break}
        if(taken.has(player.name)) {
          const base=[...player.name].slice(0,10).join('')
          for(let j=2;j<=8;j++)if(!taken.has(base+j)){player.name=base+j;break}
        }
        m.room.seats[seat]=player
        this.welcome(c,m);return
      }
      return
    }
    const m=c.match, room=m.room, host=c.id===room.host, me=seatOf(c)
    if(msg.type==='leave')return this.leave(c)
    if(me<0)return
    if(msg.type==='input'){
      if(room.status==='playing' && !room.paused && !m.missing.size && room.round===msg.round){
        m.game?.setInput(me,asInput(msg.input));c.lastInput=Date.now()
      }
      return
    }
    if(msg.type==='pause' && room.status==='playing' && host){
      room.paused=!!msg.paused
      for(const p of m.game!.s.players)m.game!.release(p.i,true)
      this.update(m,false);return
    }
    if(msg.type==='reset' && host && room.status!=='lobby'){
      m.game=undefined;room.status='lobby';room.paused=false
      this.resetReady(room);this.update(m);return
    }
    if(room.status!=='lobby')return
    if(msg.type==='move' && openSlot(room,msg.at) && msg.at!==me) {
      const seat=room.seats[msg.at]
      if(seat&&!seat.bot)return reject(c,'座位已经有人了')
      room.seats[msg.at]=room.seats[me];room.seats[me]=seat?makeBot(me,seat.bot as Skill):null
      this.resetReady(room);this.update(m);return
    }
    if(msg.type==='ready'&&!host){room.seats[me]!.ready=!!msg.ready;this.update(m,false);return}
    if(!host)return reject(c,'此操作需要房主执行')
    if(msg.type==='rules')return this.changeRules(m,asRules(msg.rules),c)
    if(msg.type==='bot'&&openSlot(room,msg.at) && (!room.seats[msg.at]||room.seats[msg.at]?.bot)) {
      if(msg.level!==0&&!level(msg.level))return
      room.seats[msg.at]=msg.level?makeBot(msg.at,msg.level):null
      this.resetReady(room);this.update(m);return
    }
    if(msg.type==='fill' && level(msg.level)){
      room.seats.forEach((p,i)=>{if(!p)room.seats[i]=makeBot(i,msg.level)})
      this.resetReady(room);this.update(m);return
    }
    if(msg.type==='kick'&&openSlot(room,msg.at)&&msg.at!==me) {
      const target=m.people.get(room.seats[msg.at]?.id||'')
      if(target)this.leave(target,'房主已将你移出房间')
      return
    }
    if(msg.type==='start') {
      if(!canStart(room))return reject(c,'请补齐双方阵容，并等待玩家准备')
      m.game=new Match(room.rules,room.seats as Seat[],true)
      m.frame=m.remain=0;room.status='playing';room.paused=false;room.round++
      this.update(m);this.sync(m)
    }
  }
  private pulse(){
    const now=performance.now(),elapsed=Math.min(.12,(now-this.last)/1000)
    this.last=now
    for (const m of this.tables.values()) {
      const g=m.game
      if(!g||m.room.status!=='playing'||m.room.paused||m.missing.size)continue
      m.remain+=elapsed
      let publish=false
      while(m.remain>=STEP){
        m.remain-=STEP
        const oldPhase=g.s.phase,oldHit=g.s.hits
        g.step()
        if(++m.frame%3===0||oldPhase!==g.s.phase||oldHit!==g.s.hits)publish=true
        if(g.s.phase==='end')break
      }
      if(publish)this.sync(m)
      if(g.s.phase==='end'){m.room.status='ended';this.update(m)}
    }
    if(now-this.lastClean>360){
      this.lastClean=now
      this.lan?.tick()
      const stamp=Date.now()
      if(this.online){
        for(const [key,q] of this.attempts)if(stamp-q.since>=60000)this.attempts.delete(key)
        for(const c of this.clients){
          const timeout=c.match?20*60_000:30_000
          if(stamp-c.lastActivity>timeout){
            if(c.match)this.leave(c,'长时间未操作，已退出房间')
            c.ws.close(1000,'idle')
          }
        }
      }
      for(const m of this.tables.values()){
        for(const [id,until] of m.missing)if(until<=stamp){
          const c=m.people.get(id)
          if(c)this.leave(c)
        }
        if(m.game)for(const c of m.people.values())if(c.lastInput&&stamp-c.lastInput>1300){
          m.game.release(seatOf(c),true);c.lastInput=0
        }
      }
    }
    if(now-this.lastPing>4800) {
      this.lastPing=now
      for(const c of this.clients) {
        if(!c.live) c.ws.terminate()
        else if(c.ws.readyState===WebSocket.OPEN){c.live=false;c.ws.ping()}
      }
    }
  }
  close(){
    clearInterval(this.timer)
    for(const c of this.clients){c.match=undefined;c.ws.terminate()}
    this.lan?.close()
  }
}
