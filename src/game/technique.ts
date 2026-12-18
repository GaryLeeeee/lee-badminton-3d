import { clamp, names, sideOf, teamOf, type Player, type State, type Timing } from './model'
import { sample } from './flight'

export const jumpCost = 28
export const diveCost = 22
export const diveTime = .82
export const recoveryTime = .28
export const airTime = .56
export const swipeWindow = .135
export const timingText: Record<Timing, string> = {
  '':'', early:'偏早', good:'稳健', perfect:'完美', late:'偏晚'
}
export function strokeName(s: State) {
  const f = s.flight
  if (!f) return ''
  const technique = s.players[f.by]?.technique
  if (technique === 'dive') return '扑救'
  return technique === 'jump' ? '跳杀' : technique === 'feint' ? '假杀真吊' : names[f.stroke]
}

// Flight and racket reach use the same take-off clock, including on a replayed frame.
export function jumpHeight(remaining: number) {
  if (!remaining) return 0
  const t = clamp(remaining / airTime, 0, 1)
  return 4 * .76 * t * (1 - t)
}

export function receiving(s: State, i: number) {
  return s.phase === 'rally' && teamOf(i) !== teamOf(s.last) &&
    (s.flight?.stroke !== 'serve' || i === s.receive)
}

export function canReach(p: Player, ball: State['ball']) {
  const dx = ball.x - p.x, dz = (ball.z - p.z) * sideOf(p.i)
  const r = p.dash > 0 ? 1.74 : 1.37
  const height = Math.max(p.dash > 0 ? 3.28 : 2.96, 2.63 + jumpHeight(p.jump) - .18*(dx*dx+dz*dz))
  return ball.y >= .085 && ball.y < height && ball.z * sideOf(p.i) >= .04 &&
    dx*dx + ((dz + .22) * 1.18)**2 < r*r
}

// Start showing the cue before take-off. Predict only as far as the overhead
// contact, so a high ball across the court doesn't offer an impossible jump.
export function jumpWindow(s: State, p: Player) {
  const f = s.flight
  if (!f || !receiving(s,p.i) || p.dive || p.recovery || p.dash) return false
  if (p.jump > 0) return s.ball.y >= 2.18
  const left = f.duration - f.time
  if (!Number.isFinite(p.stamina) || p.stamina < jumpCost || left > .74 || s.ball.y < 2.82 ||
      (f.stroke !== 'clear' && f.stroke !== 'lift' && f.stroke !== 'serve')) return false
  const overhead = sample(f,Math.max(f.time,f.duration-.36))
  const sign = sideOf(p.i)
  return overhead.z*sign > 0 && Math.hypot(overhead.x-p.x,overhead.z+sign*.29-p.z) <=
    1.04 + Math.max(0,left-.36)*3.8
}

// Test a short, reachable lunge toward a falling shuttle. A dive commits
// movement only. Contact is still tested against the live shuttle every tick.
export function diveTarget(s: State, p: Player, preview=false) {
  const f = s.flight
  if (!f || !receiving(s,p.i) || p.dive || p.jump || p.recovery || p.dash ||
      !Number.isFinite(p.stamina) || p.stamina < diveCost || canReach(p,s.ball)) return
  const left = f.duration - f.time
  // Give the player time to react to a probable save. The authority always
  // tests again from the actual position when the shuttle gets low enough.
  if (left < .075 || (preview ? left > .36 : left > .20 || s.ball.y > 1.36)) return
  const mate=s.players[p.i^2]
  if (mate && receiving(s,mate.i) && (mate.dive>diveTime-.17 ||
      !mate.recovery && !mate.dive && canReach(mate,s.ball))) return
  const at = sample(f,preview?f.duration-.04:f.time+Math.min(.085,left-.024))
  const dx = at.x-p.x, dz = at.z-p.z, d = Math.hypot(dx,dz)
  if (at.y < .105 || at.y >= s.ball.y || d < 1.24 || d > 2.08 ||
      dz*sideOf(p.i) > .54 || at.z*sideOf(p.i) < .04) return
  return {x:dx/d,z:dz/d}
}

export function divingReach(s: State, p: Player) {
  const t = diveTime-p.dive, dx = s.ball.x-p.x, dz = s.ball.z-p.z
  return t >= .04 && t < .17 && s.ball.y >= .085 && s.ball.y <= 1.13 &&
    s.ball.z*sideOf(p.i) >= .04 && dx*p.diveX+dz*p.diveZ > 0 &&
    Math.abs(dx*p.diveZ-dz*p.diveX) < .72 && Math.hypot(dx,dz) < 1.44
}

// The buffer preserves accessibility. Precise timing and positioning reward
// placement and pace, but late saves and ordinary taps remain playable.
export function grade(age: number, height: number, distance: number): Timing {
  if (height < 1.18 || distance > 1.31) return 'late'
  if (age > .36) return 'early'
  if (age <= .265 && height >= 1.43 && distance <= 1.05) return 'perfect'
  return 'good'
}
