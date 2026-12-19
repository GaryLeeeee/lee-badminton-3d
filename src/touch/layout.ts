import { clamp, type Shot } from '../game/model'
import type { Contact, FrameRate, Screen } from './host'
import type { Preferences } from './preferences'
import type { BookAction } from './book'
import type { OutfitAction } from '../game/outfit'
import type { TrainingAction } from '../game/training-center'

export type Control = Shot | 'stick'
export type Action = 'announcements' | TrainingAction | OutfitAction |
  'arena' | 'arena-rules' | 'ranked' | 'quick' | 'seek' | 'confirm-match' | 'cancel-match' | 'refresh-rank' | Control | BookAction | 'records' | 'play' | 'home' | 'pause' | 'resume' | 'help' | 'settings' |
  'controls' | 'right-hand' | 'left-hand' | `fps-${FrameRate}` | 'guide-done' | 'guide-again' |
  'graphics-auto' | 'graphics-low' | 'graphics-high' | `size-${0|1|2}` |
  'back' | 'quit' | 'singles' | 'doubles' | 'sound' | 'realHits' | 'assist' | 'cues' | 'camera' |
  'prev' | 'next' | `target-${5|11|21}` | `bot-${number}-${number}` |
  'friends' | 'nickname' | 'create' | 'join' | 'erase' | 'clear-code' | `digit-${number}` |
  'leave' | 'ready' | 'begin' | 'fill' | 'again' | `seat-${number}` | 'close-seat' |
  'move-seat' | 'kick' | 'invite' | 'accept' | 'decline' | `level-${0|1|2|3}`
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
  // The in-game pause button follows the scoreboard, even when WeChat
  // reports a capsule rectangle that excludes its extra game icon.
  readonly pauseX = 15 + 146 + 32
  readonly panelCloseX: number
  readonly portrait: boolean
  readonly pads: Pad[]
  readonly factor:number
  readonly mirrored:boolean
  constructor(readonly screen: Screen, controls?:Pick<Preferences,'leftHanded'|'controlSize'>) {
    const {width, height, safeArea: safe, menu} = screen
    this.portrait = height > width
    const valid = safe && safe.right > safe.left && safe.bottom > safe.top &&
      safe.right <= width + 2 && safe.bottom <= height + 2
    this.left = valid ? Math.max(0, safe.left) : 0
    this.top = valid ? Math.max(0, safe.top) : 0
    const w = (valid ? safe.right : width) - this.left
    let h = (valid ? safe.bottom : height) - this.top
    // On short displays the capsule can intersect the lobby header. Keep
    // touch targets and painted panels in the same reduced safe rectangle.
    if(menu && menu.left>width*.52 && menu.left-this.left < w/2+275*Math.min(w/700,h/390) &&
      menu.bottom>this.top&&menu.bottom-this.top<h*.2 && h/390<w/700*1.25){
      h-=menu.bottom+5-this.top
      this.top=menu.bottom+5
    }
    this.scale = Math.max(.1, Math.min(w / 700, h / 390))
    this.w = w / this.scale
    this.h = h / this.scale
    this.full = {x: -this.left / this.scale, y: -this.top / this.scale, w: width / this.scale, h: height / this.scale}
    const capsule = menu && menu.bottom>this.top && menu.left > width * .52 && menu.left < width && menu.top < this.top + 60 * this.scale
    const right = capsule ? (menu.left - this.left) / this.scale : this.w
    this.panelCloseX = Math.min(this.w - 35, right - 35)
    this.mirrored=!!controls?.leftHanded
    const k=this.factor=[.86,1,1.17][controls?.controlSize??1]
    const pad=(action:Control,right:boolean,edge:number,bottom:number,radius:number):Pad=>({
      action,x:right!==this.mirrored ? this.w-edge*k : edge*k,y:this.h-bottom*k,r:radius*k
    })
    this.pads = [pad('stick',false,86,82,59),
      pad('auto',true,76,64,45),pad('clear',true,168,57,32),
      pad('drop',true,152,131,31),pad('smash',true,75,162,34)]
  }
  local(p: Contact): Contact {
    return {id: p.id, x: (p.x - this.left) / this.scale, y: (p.y - this.top) / this.scale}
  }
  controlAt(p: Contact): Pad | undefined {
    const direct = this.pads.find(c => Math.hypot(p.x - c.x, p.y - c.y) <= c.r + 5)
    if (direct) return direct
    const edge=this.mirrored?this.w-p.x:p.x
    if (edge >= 0 && edge <= 145*this.factor && p.y >= this.h - 176*this.factor && p.y <= this.h + 4) return this.pads[0]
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
