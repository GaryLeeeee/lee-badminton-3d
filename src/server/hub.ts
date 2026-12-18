import { randomBytes,randomInt } from 'node:crypto'
import { WebSocket } from 'ws'
import { Match } from '../game/sim'
import { pack } from '../game/frames'
import { asInput, asRules, botNames, makeBot, STEP, userName, type Seat, type Skill, type Rules } from '../game/model'
import { nickname, nicknameHint } from '../game/nickname'
import { canStart, friendCodePattern, FRIEND_GRACE_MS, STAND_IN_MS, type Request, type Room, type RoomCard, type ServerMessage } from '../game/protocol'
import { Discovery, adapters } from './discovery'
import { finishMatch, validCommand, type RecordStore, type RoundCapture, type Settlement } from './records'
import type { RecordStatus } from '../game/records'

type Client = {
  ws:WebSocket; local:boolean; id:string; token:string; match?:Table; browsing:boolean
  live:boolean; budget:number; since:number; lastInput:number; principal?:string; lastActivity:number; compact?:boolean
  renamedAt?:number; reading?:boolean
}
type StandIn = { at:number; seat:Seat; token:string; principal?:string; until:number }
type Table = {
  room:Room; people:Map<string,Client>; game?:Match; missing:Map<string,number>; frame:number; remain:number
  standIns:Map<string,StandIn>; resumeAt?:number; clockAt?:number
  capture?:RoundCapture
  receipts?:Map<string,RecordStatus>
}
type HubOptions = { grace?:number; standInMs?:number } & (
  | {mode:'lan';port:number;discovery:boolean}
  | {mode:'friends'; records?:RecordStore}
)
const makeId = (n=8)=>randomBytes(n).toString('hex')
const ALPHABET='ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function send(c:Client,msg:ServerMessage) {
  if(c.ws.readyState===WebSocket.OPEN)c.ws.send(JSON.stringify(msg))
}
function reject(c:Client,text:string,reason?:'expired'|'notfound'|'retry'){send(c,{type:'notice',text,reason})}
function seatOf(c:Client) { return c.match?.room.seats.findIndex(p=>p?.id===c.id) ?? -1 }
function guest(player:Client, name:string, host=false):Seat {
  return {id:player.id,name:userName(name),ready:host,bot:0,online:true}
}
function friendName(input:unknown,seats:Room['seats'],ownId:string) {
  const name=nickname(input)
  const taken=new Set(seats.filter(s=>s&&s.id!==ownId).map(s=>s!.name.toLowerCase()))
  if(!name){
    let n=1
    while(taken.has('球友'+n))n++
    return '球友'+n
  }
  // Reserve the automatic names, even if the corresponding bot joins later.
  const key=name.toLowerCase()
  if(!taken.has(key)&&!botNames.includes(name)&&!/^球友[1-4]$/.test(name)&&
     !['我','房主','机器人','等待球友','代打'].includes(name))return name
  let n=2
  while(taken.has(key+'·'+n))n++
  return name+'·'+n
}
const openSlot=(lobby:Room,index:number)=>Number.isInteger(index)&&index>=0&&index<lobby.seats.length
const level=(n:unknown):n is Skill=>n===1||n===2||n===3

export class Hub {
  readonly clients=new Set<Client>()
  readonly tables=new Map<string,Table>()
  private lan?:Discovery
  private attempts=new Map<string,{since:number; count:number}>()
  private readonly records?:RecordStore
  private readonly jobs=new Set<Promise<void>>()
  private readonly writes=new Map<string,Promise<void>>()
  private last=performance.now()
  private lastClean=0
  private lastPing=0
  private timer:ReturnType<typeof setInterval>
  private readonly grace:number
  private readonly standInMs:number
  private readonly lobbyGrace:number
  private readonly online:boolean
  private readonly port:number
  constructor(options:HubOptions) {
    this.online=options.mode==='friends'
    if(options.mode==='friends')this.records=options.records
    this.grace=options.grace??(this.online?FRIEND_GRACE_MS:18000)
    this.standInMs=this.online?(options.standInMs??STAND_IN_MS):0
    this.lobbyGrace=options.grace??(this.online?120000:this.grace)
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
      m.missing.set(c.id,Date.now()+(m.room.status==='playing'?this.grace:this.lobbyGrace))
      this.freeze(m)
      this.update(m);this.sync(m)
    })
    if(this.online)send(c,{type:'hello',local:false,v:1,online:true,addresses:[],records:this.records?.mode})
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
  private sync(m:Table){
    if(!m.game)return
    const state=m.game.s,round=m.room.round
    let raw:string|undefined, compact:string|undefined
    for(const c of m.people.values()){
      if(c.ws.readyState!==WebSocket.OPEN)continue
      // Drop stale intermediate positions before they build up on a slow link.
      if(c.ws.bufferedAmount>=(c.compact?8192:64000) && state.phase!=='end' && !m.missing.size && !m.resumeAt)continue
      if(c.compact)c.ws.send(compact??=JSON.stringify({type:'frame',state:pack(state),round} satisfies ServerMessage))
      else c.ws.send(raw??=JSON.stringify({type:'sync',state,round} satisfies ServerMessage))
    }
  }
  private freeze(m:Table) {
    if(!m.game||m.room.status!=='playing')return
    for(const p of m.game.s.players){
      const id=m.room.seats[p.i]?.id
      // Compact clients reset both counters on an epoch change. This also
      // clears a dash sent just before the peer learned about the freeze.
      m.game.release(p.i,!id||!m.people.get(id)?.compact)
    }
    if(this.online){
      m.room.countdownBot=undefined
      m.room.epoch=(m.room.epoch??0)+1
      m.remain=0
      // Zero means pending. Only the last returning player starts the clock.
      m.resumeAt=0
    }
  }
  private refresh(m:Table,now=Date.now()) {
    m.room.waiting=m.room.seats.filter(p=>p&&!p.online).map(p=>p!.name)
    if(!this.online)return
    const room=m.room
    room.standIns=m.standIns.size?[...m.standIns.values()].map(s=>s.at):undefined
    const until=m.missing.size?Math.min(...m.missing.values()):undefined
    room.waitSeconds=until?Math.max(0,Math.ceil((until-now)/1000)):undefined
    if(m.resumeAt===0&&!m.missing.size&&!room.paused)m.resumeAt=now+3000
    if(m.resumeAt && now>=m.resumeAt)m.resumeAt=undefined
    if(m.resumeAt===undefined)room.countdownBot=undefined
    room.countdown=m.resumeAt?Math.ceil((m.resumeAt-now)/1000):undefined
    const next=until||m.resumeAt
    const seconds=room.waitSeconds??room.countdown
    m.clockAt=next&&seconds?next-(seconds-1)*1000:undefined
  }
  private update(m:Table,listing=true) {
    this.refresh(m)
    for(const peer of m.people.values()) send(peer,{type:'room',room:m.room})
    if(listing)this.roomChange()
  }
  private welcome(c:Client,m:Table){
    c.match=m;c.browsing=false;m.people.set(c.id,c)
    this.refresh(m)
    send(c,{type:'welcome',id:c.id,token:c.token,room:m.room})
    this.update(m);this.sync(m)
    const status=m.receipts?.get(c.id)
    if(status&&m.room.status==='ended')send(c,{type:'settled',round:m.room.round,status})
  }
  private create(c:Client,name:string,rules:Rules){
    if(!this.online&&!c.local)return reject(c,'请在运行游戏的房主电脑上创建房间')
    if(this.tables.size>=8)return reject(c,'房间已满，请先关闭不用的房间')
    let code=''
    do{
      code=this.online?String(randomInt(100000,1000000)):Array.from({length:6},()=>ALPHABET[randomInt(ALPHABET.length)]).join('')
    } while(this.tables.has(code))
    const seats:(Seat|null)[]=Array(rules.doubles?4:2).fill(null)
    seats[0]=guest(c,this.online?friendName(name,seats,c.id):name,true)
    const room:Room={code,host:c.id,seats,rules,status:'lobby',waiting:[],paused:false,round:0}
    if(this.online){room.invite=makeId();room.nicknames=true}
    const m:Table={room,people:new Map(),missing:new Map(),standIns:new Map(),frame:0,remain:0}
    this.tables.set(code,m)
    this.lan?.start()
    this.welcome(c,m)
  }
  private expire(m:Table,now:number) {
    let changed=false
    for(const [id,reserve] of m.standIns)if(reserve.until<=now){
      m.standIns.delete(id);changed=true
    }
    if(changed)this.update(m,false)
    for(const [id,until] of m.missing){
      if(until>now)continue
      const c=m.people.get(id)
      if(!c)continue
      // With nobody watching, keep the match frozen instead of having two
      // robots finish it while both phones are in the background.
      const reclaimUntil=until+(m.room.status==='playing'?this.standInMs:0)
      if(m.missing.size===m.people.size && now<reclaimUntil)continue
      const at=seatOf(c), seat=m.room.seats[at]
      if(this.online&&m.room.status==='playing')m.room.countdownBot=true
      if(seat&&now<reclaimUntil){
        m.standIns.set(id,{at,seat,token:c.token,principal:c.principal,until:reclaimUntil})
      }
      this.leave(c)
    }
  }
  private resume(c:Client,m:Table|undefined,msg:Extract<Request,{type:'resume'|'recover'}>) {
    const expired=()=>reject(c,'房间已关闭或重连已超时','expired')
    if(!m)return expired()
    const now=Date.now()
    this.expire(m,now)
    // A cold launch only carries a public seat locator. Recovery requires
    // the same gateway identity and a disconnected seat, never a name/code.
    const matches=(id:string,owner:{token:string;principal?:string})=>owner.principal===c.principal &&
      (msg.type==='resume'?msg.token===owner.token:this.online&&!!c.principal&&msg.id===id)
    const prev=[...m.people.values()].find(p=>matches(p.id,p))
    const reserve=[...m.standIns.values()].find(r=>matches(r.seat.id,r))
    if(prev){
      const at=seatOf(prev)
      if(at<0)return expired()
      if(msg.type==='recover'&&!m.missing.has(prev.id))return reject(c,'等待原连接释放','retry')
      prev.match=undefined;this.clients.delete(prev);prev.ws.close(1000,'reconnected')
      c.id=prev.id
      if(msg.type==='resume')c.token=prev.token
      m.missing.delete(c.id)
      m.room.seats[at]!.online=true
      if(msg.type==='recover'||c.compact)m.game?.release(at)
    }else if(reserve&&m.game&&m.room.status==='playing'&&m.room.seats[reserve.at]?.bot){
      const {at,seat}=reserve
      m.standIns.delete(seat.id)
      c.id=seat.id
      if(msg.type==='resume')c.token=reserve.token
      m.room.seats[at]={...seat,online:true,bot:0}
      m.game.s.players[at].bot=0
      m.game.release(at)
    }else return expired()
    this.freeze(m)
    this.welcome(c,m)
  }
  private leave(c:Client,message='') {
    const m=c.match
    if(!m)return
    const at=seatOf(c), room=m.room
    if(room.status==='playing' && m.capture)m.capture.interrupted=true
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
    this.update(m);this.sync(m)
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
  private track(task:Promise<void>){
    this.jobs.add(task)
    void task.then(()=>this.jobs.delete(task),()=>this.jobs.delete(task))
  }
  async drain(){await Promise.allSettled([...this.jobs])}
  private async book(c:Client,input:unknown){
    const key=c.principal, command=validCommand(input)
    if(!this.records||!key||c.match||!command)return reject(c,'无法处理这次战绩请求')
    const bucket='book:'+key, quota=this.attempts.get(bucket)
    if(!quota||Date.now()-quota.since>=60000)this.attempts.set(bucket,{since:Date.now(),count:1})
    else if(++quota.count>45)return reject(c,'操作太频繁，请稍后再试')
    if(c.reading)return
    c.reading=true
    try{
      // A player can leave a finished room and open their book immediately.
      await this.writes.get(key)
      const data=await this.records.request(key,command)
      send(c,{type:'book',data})
    }catch{
      reject(c,'战绩服务暂不可用，请稍后重试')
    }finally{c.reading=false}
  }
  private settle(m:Table){
    const store=this.records,capture=m.capture
    m.capture=undefined
    if(!store||!capture||!m.game)return
    const round=m.room.round
    const notify=(fallback:RecordStatus,saved?:Settlement)=>{
      if(m.room.round!==round||m.room.status!=='ended')return
      m.receipts=new Map()
      for(const peer of m.people.values()){
        const status=peer.principal&&saved?.has(peer.principal)?'saved':fallback
        m.receipts.set(peer.id,status)
        const share=peer.principal?saved?.get(peer.principal):undefined
        send(peer,{type:'settled',round,status,share})
      }
    }
    const record=finishMatch(m.game,capture)
    if(typeof record==='string')return notify(record)
    // Only the authoritative simulation can submit a result. Never block
    // the simulation loop on storage, nor keep a mutable room as the record.
    const task=store.settle(record).then(saved=>notify('disabled',saved)).catch(()=>notify('failed'))
    for(const {key} of record.players)this.writes.set(key,task)
    this.track(task.finally(()=>{
      for(const {key} of record.players)if(this.writes.get(key)===task)this.writes.delete(key)
    }))
  }
  private handle(c:Client,msg:Request) {
    if(msg.type==='ping') {if(Number.isFinite(msg.sent))send(c,{type:'pong',sent:msg.sent});return}
    c.lastActivity=Date.now()
    if(msg.type==='book'){this.track(this.book(c,msg.command));return}
    if(!c.match){
      if(msg.type==='browse') {
        if(this.online)return reject(c,'好友房仅支持房间码加入')
        if(c.local)this.lan?.start()
        c.browsing=true;this.list(c);return
      }
      if(this.online && (msg.type==='join'||msg.type==='create'||msg.type==='resume'||msg.type==='recover')){
        c.compact=msg.compact===1
        const key=c.principal||c.id
        const quota=this.attempts.get(key)
        if(!quota||c.lastActivity-quota.since>=60000)this.attempts.set(key,{since:c.lastActivity,count:1})
        else if(++quota.count>24)return reject(c,'操作太频繁，请稍后再试')
        if(msg.type!=='create'&&(typeof msg.code!=='string'||!friendCodePattern.test(msg.code)))
          return reject(c,'请输入正确的六位房间码','notfound')
        if(c.principal){
          for(const table of this.tables.values())for(const peer of table.people.values()){
            if(peer.principal!==c.principal)continue
            if((msg.type==='resume'||msg.type==='recover')&&msg.code===table.room.code)continue
            return reject(c,'你已在房间中，请先退出或稍后重试')
          }
        }
      }
      if(msg.type==='create')return this.create(c,msg.name,asRules(msg.rules))
      if(msg.type==='resume'||msg.type==='recover')return this.resume(c,this.tables.get(String(msg.code).toUpperCase()),msg)
      if(msg.type==='join'){
        const m=this.tables.get(String(msg.code).toUpperCase())
        if(this.online&&msg.invite!==undefined&&(!m||msg.invite!==m.room.invite))return reject(c,'邀请已过期，请好友重新分享','notfound')
        if(!m)return reject(c,this.online?'未找到房间，请核对房间码':'未找到房间，请核对房间码或邀请链接','notfound')
        if(m.room.status!=='lobby')return reject(c,'这间房正在对战，等本局结束再加入')
        const seat=m.room.seats.findIndex(p=>p===null)
        if(seat<0)return reject(c,'座位已满，可以请房主移除一名机器人')
        const player=guest(c,this.online?friendName(msg.name,m.room.seats,c.id):msg.name)
        const taken=new Set(m.room.seats.map(seat=>seat?.name))
        if(!this.online&&taken.has(player.name)) {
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
      if(room.status==='playing' && !room.paused && !m.missing.size && m.resumeAt===undefined &&
          room.round===msg.round && (!c.compact||room.epoch===msg.epoch)){
        m.game?.setInput(me,asInput(msg.input));c.lastInput=Date.now()
      }
      return
    }
    if(msg.type==='pause' && room.status==='playing' && host){
      room.paused=!!msg.paused
      if(room.paused&&m.resumeAt)m.resumeAt=0
      for(const p of m.game!.s.players)m.game!.release(p.i,true)
      this.update(m,false);return
    }
    if(msg.type==='reset' && host && room.status!=='lobby'){
      m.game=undefined;m.capture=undefined;m.receipts=undefined;room.status='lobby';room.paused=false
      m.resumeAt=room.epoch=undefined;m.standIns.clear()
      this.resetReady(room);this.update(m);return
    }
    if(room.status!=='lobby')return
    if(this.online&&msg.type==='rename'){
      if(nickname(msg.name)===undefined)return reject(c,nicknameHint)
      const seat=room.seats[me]!
      const name=friendName(msg.name,room.seats,c.id)
      if(name===seat.name)return
      if(c.renamedAt&&c.lastActivity-c.renamedAt<800)return reject(c,'改名太快了，请稍后再试')
      c.renamedAt=c.lastActivity
      seat.name=name
      this.update(m,false)
      return
    }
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
      if(this.records)m.capture={id:makeId(16),started:Date.now(),keys:room.seats.map(s=>s?m.people.get(s.id)?.principal:undefined)}
      m.frame=m.remain=0;room.status='playing';room.paused=false;room.round++
      this.update(m);this.sync(m)
    }
  }
  private pulse(){
    const now=performance.now(),elapsed=Math.min(.12,(now-this.last)/1000)
    this.last=now
    const stamp=Date.now()
    for (const m of this.tables.values()) {
      if(m.missing.size||m.resumeAt!==undefined){
        if(m.clockAt!==undefined&&stamp>=m.clockAt)this.update(m,false)
        continue
      }
      const g=m.game
      if(!g||m.room.status!=='playing'||m.room.paused)continue
      m.remain+=elapsed
      let publish=false
      while(m.remain>=STEP){
        m.remain-=STEP
        const oldPhase=g.s.phase,oldHit=g.s.hits
        g.step()
        const interval=this.online&&g.s.phase!=='rally'?9:3
        if(++m.frame%interval===0||oldPhase!==g.s.phase||oldHit!==g.s.hits)publish=true
        if(g.s.phase==='end')break
      }
      if(publish)this.sync(m)
      if(g.s.phase==='end'){m.room.status='ended';m.standIns.clear();this.update(m);this.settle(m)}
    }
    if(now-this.lastClean>360){
      this.lastClean=now
      this.lan?.tick()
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
        this.expire(m,stamp)
        if(m.game)for(const c of m.people.values())if(c.lastInput&&stamp-c.lastInput>1300){
          m.game.release(seatOf(c),true);c.lastInput=0
        }
      }
    }
    if(now-this.lastPing>(this.online?2200:4800)) {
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
