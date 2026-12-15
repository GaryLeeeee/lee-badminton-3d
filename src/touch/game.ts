import { emptyInput, STEP, teamOf, type State, type Skill, type Shot, type Seat } from '../game/model'
import { FriendClient } from '../online/client'
import { canStart } from '../game/protocol'
import { Match } from '../game/sim'
import { preferenceKey, readPreferences, localPlayers, type Preferences } from './preferences'
import { direction, hitTarget, type Layout, type Action, type Target } from './layout'
import type { Contact, TouchHost, TouchPhase } from './host'

export type Page = 'home' | 'settings' | 'help' | 'playing' | 'paused' | 'quit' | 'result' | 'friends' | 'lobby'

export class TouchGame {
  page: Page = 'home'
  readonly prefs: Preferences
  seats: Seat[] = []
  match?: Match
  readonly net: FriendClient
  code = ''
  selected = -1
  private frame?: State
  private sentAt = 0
  private blocked = false
  pressed = new Map<number, Action>()
  private stickId?: number
  stick = direction(0, 0)
  private input = emptyInput()
  private remainder = 0
  private previous: Page = 'home'
  revision = 0

  constructor(private host: Pick<TouchHost, 'read' | 'save' | 'rooms'>) {
    this.prefs = readPreferences(host)
    this.net = new FriendClient(host.rooms, event => this.onNetwork(event))
  }
  get state() { return this.match?.s ?? this.frame ?? this.net.latest }
  get rules() { return this.match?.rules ?? this.net.room?.rules ?? this.prefs.rules }
  get me() { return Math.max(0,this.net.me) }
  get team() { return teamOf(this.me) }
  get available() { return !!this.host.rooms }
  get waiting() {
    const {room,status} = this.net
    if (!room) return ''
    if (status==='reconnecting') return '正在重新连接'
    if (room.status==='playing' && room.waiting.length) return '等待球友重连'
    if (room.paused && !this.net.host) return '房主已暂停比赛'
    return ''
  }

  private onNetwork(event:'room'|'frame'|'status'|'exit') {
    const {room,latest} = this.net
    if (event==='frame') {
      if (!latest) return
      if (!this.frame) {
        this.frame=latest
        this.input={...emptyInput(),assist:this.prefs.assist}
        this.pageTo('playing')
        this.send()
      }
      if (latest.phase==='end' && this.page!=='result') {
        this.frame=latest
        this.pageTo('result')
      }
      return
    }
    this.revision++
    if (event==='exit') {
      this.frame=undefined; this.seats=[]; this.selected=-1; this.blocked=false
      this.pageTo('friends')
      return
    }
    if (!room) return
    if (event==='room') {
      this.selected=-1
      if (room.status==='lobby') {
        this.frame=undefined; this.seats=[]
        if (this.page!=='lobby') this.pageTo('lobby')
      } else {
        this.seats=room.seats as Seat[]
      }
    }
    const blocked=this.net.frozen
    if (blocked!==this.blocked) {
      this.blocked=blocked
      this.release()
    }
  }

  private roomAction(action:Action):boolean {
    const net=this.net, room=net.room
    if (action==='leave') { net.leave(); return true }
    if (net.busy && action!=='back') return true
    if (this.page==='friends') {
      if (action==='back') { net.leave(); this.pageTo('home'); return true }
      net.notice=''
      if (action.startsWith('digit-') && this.code.length<6) this.code+=action.slice(6)
      else if (action==='erase') this.code=this.code.slice(0,-1)
      else if (action==='clear-code') this.code=''
      else if (action==='create') net.create(this.prefs.rules)
      else if (action==='join') net.join(this.code)
      else return false
    } else if (room && this.page==='lobby') {
      const at=this.selected, seat=room.seats[at]
      if (action.startsWith('seat-')) this.selected=Number(action.slice(5))
      else if (action==='move-seat' && (!seat||seat.bot)) net.send({type:'move',at})
      else if (action==='kick' && net.host) net.send({type:'kick',at})
      else if (action.startsWith('level-') && net.host) net.send({type:'bot',at,level:Number(action.slice(6)) as Skill|0})
      else if (action==='fill' && net.host) net.send({type:'fill',level:2})
      else if (action==='ready' && !net.host) net.send({type:'ready',ready:!room.seats[net.me]?.ready})
      else if (action==='begin' && net.host && canStart(room)) net.send({type:'start'})
      if (!action.startsWith('seat-')) this.selected=-1
    } else if (room && action==='again' && net.host) {
      net.send({type:'reset'})
    } else return false
    this.revision++
    return true
  }

  private save() {
    try { this.host.save(preferenceKey, this.prefs) } catch { /* Play without persistence. */ }
  }
  private pageTo(next: Page) {
    this.release()
    this.page = next
    this.revision++
  }
  private start() {
    this.seats = localPlayers(this.prefs)
    this.match = new Match({...this.prefs.rules}, this.seats)
    this.input = {...emptyInput(), assist: this.prefs.assist}
    this.remainder = 0
    this.pageTo('playing')
  }
  pause() {
    if (this.page === 'playing' && !this.waiting) {
      if (this.net.host) this.net.send({type:'pause',paused:true})
      this.pageTo('paused')
    }
    else this.release()
  }
  hide(keepSocket=false) {
    if (this.match) this.pause()
    else { this.release(); this.net.hide(keepSocket) }
  }
  act(action: Action) {
    const p = this.prefs
    if (this.roomAction(action)) return
    switch (action) {
      case 'friends':
        this.code=''; this.net.notice=''; this.pageTo('friends'); return
      case 'play': if (!this.net.room) this.start(); return
      case 'home':
        if (this.net.room) this.net.leave()
        this.match = undefined
        this.seats = []
        this.pageTo('home')
        return
      case 'pause': this.pause(); return
      case 'resume':
        if (this.net.host) this.net.send({type:'pause',paused:false})
        if (this.match || this.frame) this.pageTo('playing')
        return
      case 'quit': this.pageTo('quit'); return
      case 'help': this.previous = this.page; this.pageTo('help'); return
      case 'settings': this.pageTo('settings'); return
      case 'back': this.pageTo(this.page === 'help' ? this.previous : this.page === 'quit' ? 'paused' : 'home'); return
      case 'assist': p.assist = !p.assist; this.input.assist = p.assist; break
      case 'sound': p.sound = !p.sound; break
      case 'realHits': p.realHits = !p.realHits; break
      case 'cues': p.cues = !p.cues; break
      case 'camera': p.camera = p.camera ? 0 : 1; break
      case 'singles': case 'doubles': p.rules.doubles = action === 'doubles'; break
      case 'prev': case 'next':
        p.rules.venue = ((p.rules.venue + (action === 'prev' ? 2 : 1)) % 3) as 0 | 1 | 2
        break
      default:
        if (action.startsWith('target-')) p.rules.target = Number(action.split('-')[1]) as 5 | 11 | 21
        else if (action.startsWith('bot-')) {
          const [, index, level] = action.split('-')
          p.bots[+index] = +level as Skill
        } else return
    }
    this.save()
    this.revision++
  }
  private send() {
    if (this.page !== 'playing') return
    if (this.match) this.match.setInput(0, this.input)
    else if (this.frame) { this.sentAt=Date.now(); this.net.input(this.input) }
  }
  private move(layout: Layout, p?: Contact) {
    const pad = layout.pads[0]
    this.stick = p ? direction((p.x - pad.x) / pad.r, (p.y - pad.y) / pad.r) : direction(0, 0)
    if (this.input.x===this.stick.dx && this.input.z===this.stick.dz) return
    this.input.x = this.stick.dx; this.input.z = this.stick.dz
    this.send()
  }
  private stroke(hit: Shot | 'dash') {
    if (hit === 'dash') this.input.dash++
    else {
      this.input.hit = hit
      this.input.seq++
    }
    this.send()
    // The engine buffers the edge. Holding a finger never queues a later return.
    this.input.hit = ''
  }
  release() {
    this.stickId = undefined
    this.pressed.clear()
    this.stick = direction(0, 0)
    this.input = {...emptyInput(), assist: this.prefs.assist,
      seq:this.frame?this.input.seq:0, dash:this.frame?this.input.dash:0}
    this.match?.release(0)
    this.match?.setInput(0, this.input)
    if (this.frame) this.send()
    this.revision++
  }
  isDown(action: Action) {
    for (const pressed of this.pressed.values()) if (pressed === action) return true
    return false
  }
  touch(phase: TouchPhase, contacts: Contact[], layout: Layout, targets: Target[]) {
    if (layout.portrait) return
    if (phase === 'cancel' && !contacts.length) { this.release(); return }
    const points = contacts.map(p => layout.local(p))
    // A single multi-touch event may contain both an aim and a hit.
    if (phase === 'start' && this.page === 'playing' && !this.waiting && this.stickId === undefined) {
      const stick = points.find(p => layout.controlAt(p)?.action === 'stick')
      if (stick) {
        this.stickId = stick.id
        this.pressed.set(stick.id, 'stick')
        this.move(layout, stick)
      }
    }
    for (const p of points) {
      if (phase === 'start') {
        if (this.pressed.has(p.id)) continue
        const action = hitTarget(targets, p)
        if (action) this.pressed.set(p.id, action)
        else if (this.page === 'playing' && !this.waiting) {
          const pad = layout.controlAt(p)
          if (pad && pad.action !== 'stick') {
            this.pressed.set(p.id, pad.action)
            this.stroke(pad.action)
          }
        }
      } else if (phase === 'move') {
        if (p.id === this.stickId) this.move(layout, p)
      } else {
        const action = this.pressed.get(p.id)
        this.pressed.delete(p.id)
        if (p.id === this.stickId) {
          this.stickId = undefined
          this.move(layout)
        } else if (phase === 'end' && action && action === hitTarget(targets, p)) {
          this.act(action)
          break
        }
      }
    }
    this.revision++
  }
  advance(dt: number) {
    if (this.net.room) {
      if (this.frame) this.frame=this.net.sample()
      if (this.page==='playing' && Date.now()-this.sentAt>=400) this.send()
      return
    }
    if (!this.match || this.page !== 'playing') return
    this.remainder += Math.max(0, Math.min(.12, dt))
    while (this.remainder >= STEP) {
      this.remainder -= STEP
      this.match.step()
      if (this.match.s.phase === 'end') { this.pageTo('result'); break }
    }
  }
}
