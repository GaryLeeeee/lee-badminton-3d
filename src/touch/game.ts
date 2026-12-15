import { emptyInput, STEP, type Skill, type Shot, type Seat } from '../game/model'
import { Match } from '../game/sim'
import { preferenceKey, readPreferences, localPlayers, type Preferences } from './preferences'
import { direction, hitTarget, type Layout, type Action, type Target } from './layout'
import type { Contact, TouchHost, TouchPhase } from './host'

export type Page = 'home' | 'settings' | 'help' | 'playing' | 'paused' | 'quit' | 'result'

export class TouchGame {
  page: Page = 'home'
  readonly prefs: Preferences
  seats: Seat[] = []
  match?: Match
  pressed = new Map<number, Action>()
  private stickId?: number
  stick = direction(0, 0)
  private input = emptyInput()
  private remainder = 0
  private previous: Page = 'home'
  revision = 0

  constructor(private host: Pick<TouchHost, 'read' | 'save'>) {
    this.prefs = readPreferences(host)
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
    if (this.page === 'playing') this.pageTo('paused')
    else this.release()
  }
  act(action: Action) {
    const p = this.prefs
    switch (action) {
      case 'play': this.start(); return
      case 'home':
        this.match = undefined
        this.seats = []
        this.pageTo('home')
        return
      case 'pause': this.pause(); return
      case 'resume': if (this.match) this.pageTo('playing'); return
      case 'quit': this.pageTo('quit'); return
      case 'help': this.previous = this.page; this.pageTo('help'); return
      case 'settings': this.pageTo('settings'); return
      case 'back': this.pageTo(this.page === 'help' ? this.previous : this.page === 'quit' ? 'paused' : 'home'); return
      case 'assist': p.assist = !p.assist; this.input.assist = p.assist; break
      case 'sound': p.sound = !p.sound; break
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
    if (this.page === 'playing') this.match?.setInput(0, this.input)
  }
  private move(layout: Layout, p?: Contact) {
    const pad = layout.pads[0]
    this.stick = p ? direction((p.x - pad.x) / pad.r, (p.y - pad.y) / pad.r) : direction(0, 0)
    this.input.x = this.stick.dx
    this.input.z = this.stick.dz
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
    this.input = {...emptyInput(), assist: this.prefs.assist}
    this.match?.release(0)
    this.match?.setInput(0, this.input)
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
    if (phase === 'start' && this.page === 'playing' && this.stickId === undefined) {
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
        else if (this.page === 'playing') {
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
    if (!this.match || this.page !== 'playing') return
    this.remainder += Math.max(0, Math.min(.12, dt))
    while (this.remainder >= STEP) {
      this.remainder -= STEP
      this.match.step()
      if (this.match.s.phase === 'end') { this.pageTo('result'); break }
    }
  }
}
