import type { ArenaMode, QueueState, RankReceipt } from '../game/arena'
import type { Input, Rules, State } from '../game/model'
import { friendCodePattern, FRIEND_GRACE_MS, FRIEND_WINDOW_MS, invitePattern, type Request, type Room, type ServerMessage } from '../game/protocol'
import { sampleSnapshot } from '../game/snapshot'
import { unpack } from '../game/frames'
import type { RecordMode, RecordStatus, WinTotals } from '../game/records'

export interface Wire {
  send(data: string): void
  close(): void
}
export interface Connector {
  connect(events: {message: (text:string) => void; closed: () => void}): Wire
}

type Enter = Extract<Request, {type:'create'|'join'|'resume'|'recover'|'queue'}>
type Event = 'status' | 'room' | 'frame' | 'exit' | 'welcome'
type Marker = {code:string;id:string;at:number}
export interface RecoveryStore {
  read():unknown
  write(value?:Marker):void
}

// One client per device. The transport is supplied by the host, with no DOM,
// wx globals or persistent user identity in the gameplay code.
export class FriendClient {
  room?: Room
  queue?:QueueState
  rating?:RankReceipt
  fromArena=false
  requeued=false
  id = ''
  status: 'idle'|'connecting'|'connected'|'reconnecting' = 'idle'
  notice = ''
  ping = -1
  secondsLeft=0
  latest?: State
  recordMode?:RecordMode
  settlement?:RecordStatus
  private previous?: State
  private sampledAt = 0
  private wire?: Wire
  private generation = 0
  private ticket = ''
  private pending?: Enter
  private deadline = 0
  private lastMessage = 0
  private pingAt = 0
  private retryAt = 0
  private retryUntil = 0
  private suspended = false
  private offline = false
  private failures = 0
  private markAt = 0
  private recovery?:Marker
  private networkType = ''

  constructor(private connector: Connector | undefined, private changed: (event:Event) => void,
    private store?:RecoveryStore, private share?:(totals:WinTotals)=>void) {}
  get host() { return !!this.room && this.room.host === this.id }
  get me() { return this.room?.seats.findIndex(s => s?.id === this.id) ?? -1 }
  get frozen() { return this.status !== 'connected' || !!this.room?.paused || !!this.room?.waiting.length || !!this.room?.countdown }
  get busy() { return this.status === 'connecting' || this.status === 'reconnecting' }
  seek(mode:ArenaMode,doubles:boolean){this.enter({type:'queue',mode,doubles})}
  confirm(){
    const offer=this.queue?.offer
    if(offer&&!this.queue?.accepted)this.send({type:'confirmMatch',offer})
  }
  create(rules:Rules,name='') { this.enter({type:'create',rules:{...rules},name}) }
  join(code:string,invite?:string,name='') {
    if (invite!==undefined && (!invitePattern.test(invite)||!friendCodePattern.test(code))) return this.error('邀请无效，请好友重新分享')
    if (!friendCodePattern.test(code)) return this.error('请输入正确的六位房间码')
    this.enter({type:'join',code,name,invite})
  }
  private mark(now:number) {
    if (!this.store || !(this.room?.invite||this.room?.arena) || this.status!=='connected') return
    this.markAt=now+10000
    try { this.store.write({code:this.room.code,id:this.id,at:now}) } catch { /* Storage may be disabled. */ }
  }
  recover() {
    if (!this.store || !this.connector || this.status!=='idle') return
    const now=Date.now()
    try {
      const m=this.store.read() as Partial<Marker>|undefined
      if (!m) return
      if (typeof m.code!=='string'||!friendCodePattern.test(m.code)||typeof m.id!=='string'||!/^[a-f0-9]{16}$/.test(m.id)||
          typeof m.at!=='number'||!Number.isFinite(m.at)||m.at>now||now-m.at>FRIEND_WINDOW_MS+10000) {
        this.store.write(); return
      }
      this.recovery={code:m.code,id:m.id,at:m.at}
    } catch { return }
    this.status='reconnecting'
    this.retryUntil=Math.min(now+FRIEND_WINDOW_MS,this.recovery.at+FRIEND_WINDOW_MS+10000)
    this.tick(now)
    return this.recovery?.code
  }
  private error(text:string) {
    this.notice=text
    this.changed('status')
  }
  private enter(action:Enter) {
    if (this.status!=='idle') return
    if (!this.connector) return this.error('联机服务尚未配置，可先体验单机')
    if (this.offline) return this.error('网络不可用，请联网后再试')
    this.notice=''
    this.fromArena=action.type==='queue'
    this.status='connecting'
    this.dial(action)
  }
  private dial(action:Enter) {
    this.close()
    const key=this.generation
    const now=Date.now()
    this.pending=action
    this.deadline=now+(this.status==='reconnecting'?6000:12000)
    this.lastMessage=now
    this.changed('status')
    try {
      const wire=this.connector!.connect({
        message: data => { if(key===this.generation)this.receive(data) },
        closed: () => { if(key===this.generation)this.disconnected() }
      })
      if (key!==this.generation) wire.close()
      else this.wire=wire
    } catch { this.disconnected() }
  }
  private close() {
    this.generation++
    const old=this.wire
    this.wire=undefined
    this.pending=undefined
    try { old?.close() } catch { /* Socket was already closed by the host. */ }
  }
  private finish(reason:string) {
    this.close()
    if(this.room||this.recovery)try{this.store?.write()}catch{ /* Session is also time limited. */ }
    this.recovery=undefined
    this.room=this.latest=this.previous=undefined
    this.queue=this.rating=undefined
    this.requeued=false
    this.recordMode=this.settlement=undefined
    this.status='idle'
    this.ticket=this.id=''
    this.retryUntil=this.retryAt=this.failures=this.secondsLeft=0
    this.ping=-1
    this.notice=reason
    this.changed('exit')
    if(this.status==='idle')this.fromArena=false
  }
  leave() {
    if (this.status==='connected') this.send(this.queue?{type:'cancelMatch'}:{type:'leave'})
    this.finish('')
  }
  private disconnected() {
    this.close()
    if (!this.recovery && (!this.ticket || !this.room)) return this.finish('无法连接对战服务，请稍后重试')
    const now=Date.now()
    if (!this.retryUntil) {
      const window=this.room?.arena?FRIEND_GRACE_MS:FRIEND_WINDOW_MS
      this.retryUntil=now+window
      this.secondsLeft=window/1000
    }
    this.status='reconnecting'
    this.retryAt=now+Math.min(6000,500*2**Math.min(4,this.failures++))
    this.ping=-1
    this.changed('status')
  }
  network(connected:boolean,type='') {
    const switched=connected && !!this.networkType && !!type && type!==this.networkType
    this.offline=!connected
    this.networkType=connected?type:''
    if (this.status==='idle') return
    if ((!connected||switched&&this.status==='connected') && this.wire) this.disconnected()
    if (connected && this.status==='reconnecting') {
      this.retryAt=0
      this.tick()
    }
  }
  hide(keepSocket=false) {
    this.suspended=true
    this.mark(Date.now())
    if (!keepSocket && this.wire) this.disconnected()
  }
  show() {
    if (this.suspended && this.status==='connected') {
      this.lastMessage=Date.now()
      this.pingAt=0
    }
    this.suspended=false
    this.retryAt=0
    this.tick()
  }
  tick(now=Date.now()) {
    if (this.suspended || this.status==='idle') return
    if (this.status==='reconnecting') {
      if(now>=this.retryUntil)return this.finish('重连超时，请重新进入房间')
      const seconds=Math.ceil((this.retryUntil-now)/1000)
      if(this.secondsLeft!==seconds){this.secondsLeft=seconds;this.changed('status')}
    }
    if (this.offline) return
    if (this.wire) {
      if (this.busy ? now>=this.deadline : now-this.lastMessage>(this.room?.status==='playing'&&!this.frozen?3500:8500)) this.disconnected()
      else if (this.status==='connected' && now>=this.pingAt) {
        this.pingAt=now+2500
        this.send({type:'ping',sent:now})
        if(now>=this.markAt)this.mark(now)
      }
    } else if (this.status==='reconnecting' && now>=this.retryAt) {
      if(this.recovery)this.dial({type:'recover',id:this.recovery.id,code:this.recovery.code})
      else if(this.room)this.dial({type:'resume',token:this.ticket,code:this.room.code})
    }
  }
  send(msg:Request) {
    if (!this.wire || this.status!=='connected') return
    if (msg.type!=='ping') this.notice=''
    this.write(msg)
  }
  private write(msg:Request) {
    try { this.wire?.send(JSON.stringify(msg)) } catch { this.disconnected() }
  }
  input(input:Input) {
    if (this.room?.status==='playing' && !this.frozen) this.send({type:'input',round:this.room.round,epoch:this.room.epoch,input})
  }
  sample(now=Date.now()) {
    const flight=this.latest?.flight
    // Gradually remove the interpolation delay before a return. Use only
    // positions already received from the server, never guess the next hit.
    const lead=flight?Math.min(27,Math.max(0,(.55-(flight.duration-flight.time))*90)):0
    return sampleSnapshot(this.previous,this.latest,now-this.sampledAt+lead,this.frozen)
  }
  private receive(text:string) {
    let msg:ServerMessage
    try { msg=JSON.parse(text) } catch { return }
    if (!msg || typeof msg.type!=='string') return
    const now=this.lastMessage=Date.now()
    switch(msg.type) {
      case 'hello': {
        if (!this.pending) return
        if (msg.v!==1 || !msg.online) return this.finish('对战服务版本不匹配，请更新游戏')
        this.recordMode=msg.records
        if(this.pending.type==='queue'&&!msg.arena)return this.finish('服务尚未开放匹配，可以先玩好友对战')
        const ask=this.pending
        this.pending=undefined
        this.write({...ask,compact:1})
        return
      }
      case 'queue':
        if(this.room||!this.fromArena)return
        if(msg.queue.offer)this.requeued=false
        else if(this.queue?.offer)this.requeued=true
        this.queue=msg.queue
        this.status='connected'
        this.changed('status')
        return
      case 'rating':
        if(this.room?.arena==='ranked'&&this.room.status==='ended'&&this.room.round===msg.round){
          this.rating=msg.change
          this.changed('status')
        }
        return
      case 'welcome':
        this.queue=undefined
        this.fromArena=!!msg.room.arena
        this.id=msg.id
        this.ticket=msg.token
        this.status='connected'
        this.notice=''
        this.pingAt=this.retryUntil=this.failures=this.secondsLeft=0
        this.recovery=undefined
        this.previous=undefined
        this.updateRoom(msg.room,true)
        this.mark(now)
        return
      case 'room':
        if (this.room?.code===msg.room.code) this.updateRoom(msg.room)
        return
      case 'settled':
        if(this.room?.status==='ended' && this.room.round===msg.round){
          this.settlement=msg.status
          if(msg.status==='saved'&&msg.share)this.share?.(msg.share)
          this.changed('status')
        }
        return
      case 'frame':
      case 'sync': {
        if (!this.room || this.room.status==='lobby' || msg.round!==this.room.round) return
        let state:State
        try { state=msg.type==='frame'?unpack(msg.state):msg.state } catch { return }
        if (state?.players?.length!==this.room.seats.length || (this.latest && this.latest.tick>state.tick)) return
        this.previous=this.latest
        this.latest=state
        if(state.phase==='end' && !this.settlement&&!this.room.arena)this.settlement=this.recordMode?'pending':'unavailable'
        this.sampledAt=now
        this.changed('frame')
        return
      }
      case 'notice':
        if (this.recovery && msg.reason==='retry') {
          if(this.failures>=5)return this.finish('原设备仍在线，请先在原设备退出房间')
          return this.disconnected()
        }
        if (this.busy || msg.reason==='expired') this.finish(msg.text)
        else this.error(msg.text)
        return
      case 'left': this.finish(msg.text); return
      case 'pong':
        this.ping=Math.max(0,now-msg.sent)
        this.changed('status')
        return
    }
  }
  private updateRoom(room:Room,welcome=false) {
    if (room.status==='lobby' || room.round!==this.room?.round) {
      this.previous=this.latest=undefined
      this.settlement=undefined
    }
    this.room=room
    if (this.me<0) return this.finish('你的座位已失效')
    this.changed(welcome?'welcome':'room')
  }
}
