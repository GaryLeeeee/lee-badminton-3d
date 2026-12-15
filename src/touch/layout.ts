import { clamp, type Shot } from '../game/model'
import type { Contact, Screen } from './host'

export type Control = Shot | 'dash' | 'stick'
export type Action = Control | 'play' | 'home' | 'pause' | 'resume' | 'help' | 'settings' |
  'back' | 'quit' | 'singles' | 'doubles' | 'sound' | 'realHits' | 'assist' | 'cues' | 'camera' |
  'prev' | 'next' | `target-${5|11|21}` | `bot-${number}-${number}` |
  'friends' | 'create' | 'join' | 'erase' | 'clear-code' | `digit-${number}` |
  'leave' | 'ready' | 'begin' | 'fill' | 'again' | `seat-${number}` | 'close-seat' |
  'move-seat' | 'kick' | `level-${0|1|2|3}`
export type Rect = { x: number; y: number; w: number; h: number }
export type Target = Rect & {action: Action; circle?: boolean}
export type Pad = {action: Control; x: number; y: number; r: number}

// Design units keep the hit test, canvas and the safe area in one coordinate system.
export class Layout {
  readonly scale: number
  readonly left: number
  readonly top: number
  readonly w: number
  readonly h: number
  readonly full: Rect
  readonly pauseX: number
  readonly portrait: boolean
  readonly pads: Pad[]
  constructor(readonly screen: Screen) {
    const {width, height, safeArea: safe, menu} = screen
    this.portrait = height > width
    const valid = safe && safe.right > safe.left && safe.bottom > safe.top &&
      safe.right <= width + 2 && safe.bottom <= height + 2
    this.left = valid ? Math.max(0, safe.left) : 0
    this.top = valid ? Math.max(0, safe.top) : 0
    const w = (valid ? safe.right : width) - this.left
    const h = (valid ? safe.bottom : height) - this.top
    this.scale = Math.max(.1, Math.min(w / 700, h / 390))
    this.w = w / this.scale
    this.h = h / this.scale
    this.full = {x: -this.left / this.scale, y: -this.top / this.scale, w: width / this.scale, h: height / this.scale}
    const capsule = menu && menu.left > width * .52 && menu.left < width && menu.top < this.top + 60 * this.scale
    const right = capsule ? (menu.left - this.left) / this.scale : this.w
    this.pauseX = Math.min(this.w - 35, right - 35)
    const x = this.w - 76, y = this.h - 64
    this.pads = [
      {action: 'stick', x: 86, y: this.h - 82, r: 59},
      {action: 'dash', x: 171, y: this.h - 118, r: 28},
      {action: 'auto', x, y, r: 45},
      {action: 'clear', x: x - 92, y: y + 7, r: 32},
      {action: 'drop', x: x - 76, y: y - 67, r: 31},
      {action: 'smash', x: x + 1, y: y - 98, r: 34}
    ]
  }
  local(p: Contact): Contact {
    return {id: p.id, x: (p.x - this.left) / this.scale, y: (p.y - this.top) / this.scale}
  }
  controlAt(p: Contact): Pad | undefined {
    const direct = this.pads.find(c => Math.hypot(p.x - c.x, p.y - c.y) <= c.r + 5)
    if (direct) return direct
    if (p.x >= 0 && p.x <= 145 && p.y >= this.h - 176 && p.y <= this.h + 4) return this.pads[0]
  }
}

export function hitTarget(targets: Target[], p: Contact): Action | undefined {
  for (let i = targets.length - 1; i >= 0; i--) {
    const {x, y, w, h, circle, action} = targets[i]
    if (p.x < x || p.y < y || p.x > x + w || p.y > y + h) continue
    if (!circle || Math.hypot((p.x - x - w / 2) / w, (p.y - y - h / 2) / h) <= .5) return action
  }
}

export function direction(x: number, y: number) {
  const distance = Math.hypot(x, y)
  const scale = 1 / Math.max(1, distance)
  const axis = (n: number) => distance < .19 || Math.abs(n) < distance * .38 ? 0 : Math.sign(n)
  return {x: clamp(x * scale, -1, 1), y: clamp(y * scale, -1, 1), dx: axis(x), dz: axis(y)}
}
