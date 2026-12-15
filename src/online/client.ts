import type { Input, Rules, State } from '../game/model'
import { friendCodePattern, type Request, type Room, type ServerMessage } from '../game/protocol'
import { sampleSnapshot } from '../game/snapshot'

export interface Wire {
  send(data: string): void
  close(): void
}
export interface Connector {
  connect(events: {message: (text:string) => void; closed: () => void}): Wire
}

type Enter = Extract<Request, {type:'create'|'join'|'resume'}>
type Event = 'status' | 'room' | 'frame' | 'exit'

// One client per device. The transport is supplied by the host, with no DOM,
// wx globals or persistent user identity in the gameplay code.
export class FriendClient {
  room?: Room
  id = ''
  status: 'idle'|'connecting'|'connected'|'reconnecting' = 'idle'
  notice = ''
  ping = -1
  latest?: State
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

  constructor(private connector: Connector | undefined, private changed: (event:Event) => void) {}
  get host() { return !!this.room && this.room.host === this.id }
  get me() { return this.room?.seats.findIndex(s => s?.id === this.id) ?? -1 }
  get frozen() { return this.status !== 'connected' || !!this.room?.paused || !!this.room?.waiting.length }
  get busy() { return this.status === 'connecting' || this.status === 'reconnecting' }
  create(rules:Rules) { this.enter({type:'create',rules:{...rules},name:''}) }
  join(code:string) {
    if (!friendCodePattern.test(code)) return this.error('请输入正确的六位房间码')
    this.enter({type:'join',code,name:''})
  }
  private error(text:string) {
    this.notice=text
    this.changed('status')
  }
  private enter(action:Enter) {
    if (this.status!=='idle') return
    if (!this.connector) return this.error('联机服务尚未配置，可先体验单机')
    this.notice=''
    this.status='connecting'
    this.dial(action)
  }
  private dial(action:Enter) {
    this.close()
    const key=this.generation
    const now=Date.now()
    this.pending=action
    this.deadline=now+12000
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
    this.room=this.latest=this.previous=undefined
    this.status='idle'
    this.ticket=this.id=''
    this.retryUntil=this.retryAt=0
    this.ping=-1
    this.notice=reason
    this.changed('exit')
  }
  leave() {
    if (this.status==='connected') this.send({type:'leave'})
    this.finish('')
  }
  private disconnected() {
    this.close()
    if (!this.ticket || !this.room) return this.finish('无法连接对战服务，请稍后重试')
    const now=Date.now()
    if (!this.retryUntil) this.retryUntil=now+17500
    this.status='reconnecting'
    this.retryAt=now+900
    this.changed('status')
  }
  hide(keepSocket=false) {
    this.suspended=true
    if ((!keepSocket && this.status==='connected') || this.status==='connecting') this.disconnected()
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
    if (this.status==='reconnecting' && now>=this.retryUntil) return this.finish('重连超时，请重新进入房间')
    if (this.wire) {
      if ((this.busy && now>=this.deadline) || now-this.lastMessage>12000) this.disconnected()
      else if (this.status==='connected' && now>=this.pingAt) {
        this.pingAt=now+2500
        this.send({type:'ping',sent:now})
      }
    } else if (this.status==='reconnecting' && this.room && now>=this.retryAt) {
      this.dial({type:'resume',token:this.ticket,code:this.room.code})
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
    if (this.room?.status==='playing' && !this.frozen) this.send({type:'input',round:this.room.round,input})
  }
  sample(now=Date.now()) {
    return sampleSnapshot(this.previous,this.latest,now-this.sampledAt,this.frozen)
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
        const ask=this.pending
        this.pending=undefined
        this.write(ask)
        return
      }
      case 'welcome':
        this.id=msg.id
        this.ticket=msg.token
        this.status='connected'
        this.notice=''
        this.pingAt=this.retryUntil=0
        this.previous=undefined
        this.updateRoom(msg.room)
        return
      case 'room':
        if (this.room?.code===msg.room.code) this.updateRoom(msg.room)
        return
      case 'sync':
        if (!this.room || this.room.status==='lobby' || msg.round!==this.room.round ||
            msg.state.players.length!==this.room.seats.length || (this.latest && this.latest.tick>msg.state.tick)) return
        this.previous=this.latest
        this.latest=msg.state
        this.sampledAt=now
        this.changed('frame')
        return
      case 'notice':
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
  private updateRoom(room:Room) {
    if (room.status==='lobby' || room.round!==this.room?.round) this.previous=this.latest=undefined
    this.room=room
    if (this.me<0) return this.finish('你的座位已失效')
    this.changed('room')
  }
}
