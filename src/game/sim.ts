import {
  STEP, clamp, teamOf, other, sideOf, courtWidth, emptyInput, HALF, LONG,
  type Player, type Input, type Rules, type Seat, type Shot, type Stroke, type Team, type Reason, type State
} from './model'
import { arc, direction, fault, hitTime, sample } from './flight'

type Drive = {
  input: Input; request: Shot | ''; buffer: number; boost: boolean; lock: number
  tx: number; tz: number; think: number; strategy: number; late: boolean; aimX: number; aimZ: number
}
const movement = (i: number, bot: number): Player => ({i,bot,x:0,z:0,vx:0,vz:0,swing:0,stroke:'serve',
  reachX:0,reachY:1.2,reachZ:0,dash:0,cool:0})
const ctrl = (): Drive => ({input:emptyInput(),request:'',buffer:0,boost:false,lock:0,tx:0,tz:0,think:0,strategy:0,late:false,aimX:0,aimZ:0})

export const isOver = (score: [number, number], target: number) => {
  const best = Math.max(...score)
  return best >= target && (Math.abs(score[0]-score[1]) >= 2 || best >= (target === 21 ? 30 : target+4))
}
export function isFinalScore(score:[number,number],target:number){
  if(score[0]===score[1] || !score.every(n=>Number.isSafeInteger(n)&&n>=0) || !isOver(score,target))return false
  const previous:[number,number]=[...score]
  previous[score[0]>score[1]?0:1]--
  return !isOver(previous,target)
}
export function canReach(p: Player, ball: {x:number;y:number;z:number}, boost = false) {
  const dx = ball.x - p.x, dz = (ball.z - p.z) * sideOf(p.i)
  const jump = boost || p.dash > 0
  const r = jump ? 1.74 : 1.37
  return ball.y >= .085 && ball.y < (jump ? 3.28 : 2.96) && ball.z * sideOf(p.i) >= .04 &&
    dx*dx + ((dz + .22) * 1.18)**2 < r*r
}

export class Match {
  s: State
  controls: Drive[]
  // Individual records stay on the authority. Team counters in the wire
  // snapshots include the partner's shots and cannot stand in for these.
  readonly performance:{hits:number;smashes:number;speed:number}[]
  private seed: number
  constructor(readonly rules: Rules, seats: Seat[], timed = false, seed = (Math.random()*0xffffffff)>>>0) {
    this.seed = seed || 123
    this.s = {
      tick:0,phase:'serve',timer:0,players:seats.map((seat,i)=>movement(i,seat.bot)),score:[0,0],
      serve:0,receive:1,right:[0,1],last:-1,winner:-1,reason:'',ball:{x:0,y:0,z:0},flight:null,
      hits:0,combo:0,best:0,speed:0,topSpeed:[0,0],smashes:[0,0],elapsed:0,chase:-1,limit:timed?20:0,
    }
    this.controls = this.s.players.map(ctrl)
    this.performance = this.s.players.map(()=>({hits:0,smashes:0,speed:0}))
    this.setup()
  }
  private rand() {
    let n = this.seed
    n ^= n << 13; n ^= n >>> 17; n ^= n << 5
    this.seed = n
    return (n >>> 0) / 4294967296
  }
  private setup() {
    const s = this.s, t = teamOf(s.serve), box = s.score[t] % 2 ? -1 : 1
    s.receive = s.right[other(t)] ^ (this.rules.doubles && box < 0 ? 2 : 0)
    s.phase = 'serve'
    s.flight = null; s.timer = 0; s.combo = 0; s.reason = ''; s.winner = -1; s.chase = -1
    for (const p of s.players) {
      const sign = sideOf(p.i), isServer = p.i === s.serve, isReceiver = p.i === s.receive
      p.x = (isServer || isReceiver ? 1.18 : -1.42) * box * sign
      p.z = sign * (isServer ? 3.23 : isReceiver ? 3.68 : 4.45)
      p.vx = p.vz = p.dash = p.cool = p.swing = 0
      const c = this.controls[p.i]
      c.boost = false; c.buffer = 0; c.request = ''; c.lock = 0
      c.think = 1.1 + this.rand()*.38
    }
    const server = s.players[s.serve]
    s.ball = {x:server.x - .41*sideOf(s.serve), y:1.02, z:server.z-.37*sideOf(s.serve)}
  }
  setInput(i: number, input: Input) {
    const c = this.controls[i], s = this.s
    if (!c) return
    if (input.seq !== c.input.seq && input.hit && (s.phase === 'serve' || s.phase === 'rally')) {
      c.request = input.hit; c.buffer = s.phase === 'serve' ? 1 : .58
      c.aimX = input.x; c.aimZ = input.z
    }
    if (input.dash !== c.input.dash && s.phase === 'rally') c.boost = true
    c.input = {...input}
  }
  release(i: number, keepSequence = false) {
    const c = this.controls[i]
    if (!c) return
    // Drop pending actions on pause, but retain the interception point and
    // reaction delay assigned to this player for the current flight.
    // A held network input is re-sent periodically. Reusing its sequence
    // counters prevents an old dash from triggering again after a pause.
    const {seq,dash,assist}=c.input
    c.input = {...emptyInput(),assist,seq:keepSequence?seq:0,dash:keepSequence?dash:0}
    c.request = ''; c.buffer = 0; c.boost = false; c.aimX = c.aimZ = 0
  }
  private point(winner: Team, why: Reason) {
    const s = this.s, serving = teamOf(s.serve)
    s.score[winner]++
    if (this.rules.doubles && serving === winner) s.right[winner] ^= 2
    s.serve = s.right[winner] ^ (this.rules.doubles && (s.score[winner] & 1) ? 2 : 0)
    s.timer = 0; s.winner = winner; s.reason = why; s.phase = 'point'; s.chase = -1
    for (const p of s.players) { p.vx = p.vz = p.dash = 0 }
  }
  // Only the nearest teammate chases a return. Other players can intercept
  // any legal return, but the designated receiver alone may return a serve.
  private assign() {
    const s = this.s, f = s.flight!
    const chaseTime = hitTime(f,1.65), place = sample(f,chaseTime)
    let cost = Infinity
    s.chase = -1
    for (const p of s.players) {
      const c = this.controls[p.i], sign = sideOf(p.i), receiving = teamOf(p.i) !== teamOf(f.by)
      c.think = p.bot ? [0,.34,.225,.125][p.bot] * (.74 + .58*this.rand()) : .14
      c.strategy = this.rand()
      if (!receiving || (f.stroke === 'serve' && s.receive !== p.i)) continue
      const tx = place.x - sign*.24, tz = place.z + sign*.37
      const distance = Math.hypot(tx-p.x, tz-p.z)
      const value = distance + (p.bot ? .34 : 0) - (p.dash > 0 ? .5 : 0)
      if (value < cost) { s.chase = p.i; cost = value }
      // Pressure comes from having to change direction or cover a corner.
      // It accumulates slowly within a rally, and resets between points.
      const attack = f.stroke === 'smash' ? .28 : f.stroke === 'drive' ? .09 : f.stroke === 'drop' ? .10 : 0
      const stretch = Math.max(0, distance / chaseTime - 2.4) * .038
      const angle = Math.max(0, Math.abs(f.to.x) - 1.38) * .086
      const pressure = (attack + stretch + angle) * [0,1.12,.78,.49][p.bot]
      const tired = Math.max(0, s.combo - 6) * [0,.028,.018,.012][p.bot]
      c.late = f.stroke !== 'serve' && c.strategy < pressure + tired + [0,.108,.046,.012][p.bot]
      if (c.late) c.think += .22
      const spread = [0,.96,.62,.28][p.bot]
      c.tx = tx + (this.rand()-.5)*spread
      c.tz = tz + (this.rand()-.5)*spread
    }
  }
  private move(p: Player, c: Drive) {
    const s = this.s, f = s.flight!, sign = sideOf(p.i), incoming = teamOf(p.i) !== teamOf(f.by)
    const moving = !p.bot && (c.input.x || c.input.z)
    const speed = [5.85,3.44,4.56,5.62][p.bot]
    let vx = 0, vz = 0
    if (moving) {
      const scale = speed * sign / Math.hypot(c.input.x,c.input.z)
      vx = c.input.x * scale; vz = c.input.z * scale
    } else if (p.bot || c.input.assist) {
      let tx = 0, tz = 3.55 * sign
      if (this.rules.doubles) {
        const mate = s.players[p.i^2]
        tx = (p.x > mate.x || (p.x === mate.x && p.i < mate.i) ? 1 : -1)*1.45
        tz = (p.z*sign < mate.z*sign ? 2.82 : 4.22)*sign
      }
      if (incoming && s.chase === p.i && f.time >= c.think) {
        tx = c.tx; tz = c.tz
        if (f.time > f.duration - .22) { tx += (f.to.x-tx)*.64; tz += (f.to.z-tz)*.62 }
        if (p.bot === 3 && Math.hypot(tx-p.x,tz-p.z) > 2.38 && f.duration-f.time < .55) c.boost = true
      } else if (incoming && f.time < c.think) {
        tx = p.x; tz = p.z
      } else if (incoming && this.rules.doubles) {
        const partner = this.controls[s.chase]
        if (partner) {
          tx = partner.tx > 0 ? -1.38 : 1.38
          tz = Math.abs(partner.tz) > 3.85 ? 2.54*sign : 4.34*sign
        }
      }
      const d = Math.max(.001, Math.hypot(tx-p.x, tz-p.z))
      const factor = Math.min((incoming ? 1 : .82)*speed*(p.bot?1:.64)/d, 10)
      vx = (tx-p.x)*factor; vz = (tz-p.z)*factor
    }
    if (c.boost && p.cool <= 0 && Math.hypot(vx,vz) > .2) { p.dash = .18; p.cool = 1.85 }
    c.boost = false
    const accel = p.dash > 0 ? .45 : .25, gain = p.dash > 0 ? 1.98 : 1
    p.vx += (vx*gain - p.vx)*accel; p.vz += (vz*gain - p.vz)*accel
    const sideLimit = courtWidth(this.rules) + .68
    p.x = clamp(p.x + p.vx * STEP,-sideLimit,sideLimit)
    p.z = sign * clamp(sign*(p.z + p.vz * STEP), .46, HALF+.52)
  }
  private separate() {
    for (let t = 0; t < 2; t++) {
      const a = this.s.players[t], b = this.s.players[t+2]
      const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx,dz)
      if (d < .88) {
        const x = d > .001 ? dx/d : 1, z = d > .001 ? dz/d : 0
        const gap = (.88 - d)*.5
        a.x = clamp(a.x+x*gap,-3.73,3.73); b.x = clamp(b.x-x*gap,-3.73,3.73)
        const sign = sideOf(t)
        a.z = sign * clamp((a.z+z*gap)*sign,.46,7.22); b.z = sign * clamp((b.z-z*gap)*sign,.46,7.22)
      }
    }
  }
  private botShot(p: Player, serve: boolean): Shot {
    const s = this.s, r = this.rand(), skill = p.bot
    if (serve) return r < (this.rules.doubles ? .7 : .32) ? 'drop' : 'clear'
    if (s.ball.y > 2.15 && r < [0,.10,.27,.49][skill]) return 'smash'
    if (r > [0,.82,.68,.60][skill] && s.ball.y > 1.24) return 'drop'
    return 'clear'
  }
  private hit(p: Player, request: Shot) {
    const c = this.controls[p.i], s = this.s, sign = sideOf(p.i), t = teamOf(p.i)
    const serve = s.phase === 'serve', w = courtWidth(this.rules)
    const origin = {...s.ball}, h = origin.y, deep = Math.abs(origin.z)
    const skill = p.bot, auto = request === 'auto'
    const aim = skill ? 0 : c.input.x || c.aimX, length = skill ? 0 : c.input.z || c.aimZ
    let stroke: Stroke = 'clear', x = 0, z = 0, time = 0, margin = .16
    if (serve) {
      stroke = 'serve'
      const short = request === 'drop' || (auto && length < 0)
      const box = s.score[t] % 2 ? -1 : 1
      x = -box * (aim ? (aim === -box ? w-.45 : .44) : .96 + this.rand()*.48)
      z = short ? 2.46 + this.rand()*.36 : (this.rules.doubles ? LONG : HALF) - .68 - this.rand()*.44
      time = short ? .89 : 1.48; margin = short ? .17 : .38
    } else {
      const emergency = h < .91
      if (emergency || h < 1.26 && request !== 'drop') stroke = 'lift'
      else if (request === 'smash') stroke = h >= 1.92 && (deep < 5.25 || h > 2.32) ? 'smash' : 'drive'
      else if (request === 'drop') stroke = 'drop'
      else if (auto && h > 2.46 && deep < 3.95) stroke = 'smash'
      else if (auto && h < 1.85 && h > 1.44 && deep < 3.25) stroke = 'drive'
      else stroke = 'clear'
      let opponentX = s.players[other(t)].x * sign
      if (this.rules.doubles) opponentX = (opponentX + s.players[other(t)+2].x * sign)*.5
      const away = Math.abs(opponentX) < .28 ? (this.rand() > .5 ? 1 : -1) : (opponentX > 0 ? -1 : 1)
      if (skill) {
        const aimAway = this.rand() < [0,.37,.65,.91][skill]
        const dir = aimAway ? away : this.rand() > .5 ? 1 : -1
        x = dir * (w * [0,.56,.69,.82][skill] + (this.rand()-.5)*.68)
        if (this.rand() < .17) x *= .29
      } else x = aim ? aim*(w-.35) : away * w * (.35 + this.rand()*.25)
      if (stroke === 'clear' || stroke === 'lift') {
        time = (stroke === 'lift' ? 1.33 : 1.52) + .09*this.rand()
        z = 5.83 + .5*length + (this.rand()-.5)*.4
      } else if (stroke === 'drop') {
        time = .74 + deep*.048
        z = 1.24 + .5*length + .46*this.rand(); margin = .10
      } else if (stroke === 'smash') {
        time = .36 + deep*.034
        z = 4.28 + .9*length + 1.08*this.rand(); margin = .035
      } else {
        time = .62 + deep*.032; z = 4.84 + .73*length + .72*this.rand(); margin = .065
      }
      // Late, stretched strokes lose precision. Beginners also leave more space
      // and occasionally misjudge length, even when they reach the shuttle.
      const distance = Math.hypot(origin.x-p.x, origin.z-p.z)
      const spread = [auto ? .25 : .14,1.12,.54,.24][skill] + (emergency ? .65 : 0) + Math.max(0,distance-.96)*.92
      z += (this.rand()-.5)*spread
      x += (this.rand()-.5)*spread
      if (emergency && request !== 'clear' && this.rand() < .18) { z = 2.5; time = .65; margin = -.32 }
      if (skill && this.rand() < [0,.05,.022,.012][skill]) {
        if (stroke === 'drop' || stroke === 'drive') { time *= .64; margin = -.21 }
        else z = HALF + this.rand()*.45 + .11
      }
    }
    s.flight = arc(origin,{x:x*sign,y:0,z:-sign*z},time,stroke,p.i,margin)
    s.phase = 'rally'; s.timer = 0; s.last = p.i; s.hits++; s.combo++; s.best = Math.max(s.combo,s.best)
    const v = direction(s.flight)
    s.speed = Math.round(3.6 * Math.hypot(v.x,v.y,v.z))
    s.topSpeed[t] = Math.max(s.topSpeed[t],s.speed)
    if (stroke === 'smash') s.smashes[t]++
    if (!p.bot) {
      const stats=this.performance[p.i]
      stats.hits++
      stats.speed=Math.max(stats.speed,s.speed)
      if(stroke==='smash')stats.smashes++
    }
    p.swing = .37; p.stroke = stroke
    p.reachX = origin.x-p.x; p.reachZ = origin.z-p.z; p.reachY = origin.y
    c.lock = .26; c.buffer = 0; c.request = ''; c.aimX = c.aimZ = 0
    this.assign()
  }
  step() {
    const s = this.s
    if (s.phase === 'end') return
    s.tick++; s.timer += STEP; s.elapsed += STEP
    for (const p of s.players) {
      p.swing = Math.max(0,p.swing-STEP); p.dash = Math.max(0,p.dash-STEP); p.cool = Math.max(0,p.cool-STEP)
      const c = this.controls[p.i]
      c.lock = Math.max(0,c.lock-STEP)
      if (c.buffer > 0 && (c.buffer -= STEP) <= 0) {
        if (c.request && s.phase === 'rally' && teamOf(p.i) !== teamOf(s.last) ) {
          p.stroke = 'air'; p.swing = .30; p.reachX = .79*sideOf(p.i); p.reachZ = -.38*sideOf(p.i); p.reachY = 1.55
        }
        c.request = ''; c.aimX = c.aimZ = 0
      }
    }
    if (s.phase === 'point') {
      if (s.timer >= 1.68) {
        if (isOver(s.score,this.rules.target)) {s.phase = 'end'; s.timer = 0}
        else this.setup()
      }
      return
    }
    if (s.phase === 'serve') {
      const p = s.players[s.serve], c = this.controls[s.serve]
      if (p.bot && s.timer >= c.think) this.hit(p, this.botShot(p,true))
      else if (!p.bot && c.request && s.timer >= .42) this.hit(p,c.request)
      else if (s.limit && s.timer >= s.limit) this.point(other(teamOf(p.i)),'delay')
      return
    }
    const f = s.flight!
    f.time = Math.min(f.time + STEP,f.duration)
    s.ball = sample(f)
    const hitting = teamOf(f.by), returning = other(hitting)
    if (f.netHit && f.time >= f.netTime) {
      f.time = f.netTime; s.ball = sample(f)
      this.point(returning,'net')
      return
    }
    if (f.time >= f.duration || s.ball.y <= .001) {
      const why = fault(f,this.rules,s.score[hitting])
      this.point(why ? returning : hitting, why || 'land')
      return
    }
    for (const p of s.players) this.move(p,this.controls[p.i])
    if (this.rules.doubles) this.separate()
    if (s.ball.z*sideOf(returning) <= 0) return
    // Iterate humans first, then the covering bot, then an emergency partner.
    let best: Player | undefined, bestCost = Infinity
    for (const p of s.players) {
      if (teamOf(p.i) !== returning || (f.stroke === 'serve' && p.i !== s.receive)) continue
      const c = this.controls[p.i]
      if (c.lock || !canReach(p,s.ball)) continue
      const d = Math.hypot(p.x-s.ball.x,p.z-s.ball.z)
      const active = c.request
      if (p.bot) {
        if (f.time < c.think || (s.chase !== p.i && f.duration-f.time > .115)) continue
        const maxY = [0,2.18,2.51,2.78][p.bot] + .14*c.strategy
        if (s.ball.y > maxY || (d > 1.06 && f.duration-f.time > .16) || f.time < f.netTime+.027) continue
        if (fault(f, this.rules, s.score[hitting]) && c.strategy < [0,.32,.66,.91][p.bot]) continue
        if (c.late) {
          if (p.swing === 0 && f.duration-f.time < .13) { p.stroke = 'air'; p.swing = .29; p.reachX = s.ball.x-p.x; p.reachY = s.ball.y+.4; p.reachZ = s.ball.z-p.z }
          continue
        }
      } else {
        if (!active) continue
        if (d > 1.1 && f.duration-f.time > .18 && s.ball.y > 1) continue
        if (s.ball.y > 2.82 && active !== 'smash') continue
      }
      const cost = d + (p.bot ? 3 : 0)
      if (cost < bestCost) {bestCost = cost; best = p}
    }
    if (best) {
      const c = this.controls[best.i]
      this.hit(best, best.bot ? this.botShot(best,false) : c.request || 'auto')
    }
  }
}
