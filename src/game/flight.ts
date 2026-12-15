import { clamp, courtWidth, HALF, LONG, netHeight, SHORT, sideOf, type Flight, type Reason, type Rules, type Stroke, type Vec } from './model'

// Exact integration of a damped arc. Feather drag bleeds off horizontal
// speed quickly, so a clear drops much more steeply than it leaves the racket.
const gravity = 17.8, verticalDrag = 1.14
const terminal = gravity / verticalDrag
const span = (k: number, time: number) => -Math.expm1(-k * time) / k
function height(f: Flight, t: number) {
  return f.from.y + (f.vy + terminal) * span(verticalDrag, t) - terminal * t
}
export function sample(f: Flight, time = f.time): Vec {
  const t = clamp(time, 0, f.duration), a = span(f.k, t) / span(f.k, f.duration)
  return {x:f.from.x + (f.to.x - f.from.x) * a, y:Math.max(0, height(f, t)), z:f.from.z + (f.to.z - f.from.z) * a}
}
export function direction(f: Flight, time = f.time): Vec {
  const ds = Math.exp(-f.k * time) / span(f.k, f.duration)
  return {x:(f.to.x - f.from.x) * ds, y:(f.vy + terminal) * Math.exp(-verticalDrag * time) - terminal, z:(f.to.z - f.from.z) * ds}
}
export function hitTime(f: Flight, h: number) {
  let left = Math.max(0, Math.log(Math.max(1, (f.vy + terminal) / terminal)) / verticalDrag), right = f.duration
  for (let n = 0; n < 11; n++) {
    const mid = (left + right) * .5
    if (height(f, mid) > h) left = mid
    else right = mid
  }
  return right
}
export function arc(from: Vec, to: Vec, duration: number, stroke: Stroke, by: number, margin = .13) {
  const k = stroke === 'smash' ? 1.95 : stroke === 'clear' || stroke === 'lift' ? 1.28 : 1.5
  const f: Flight = {from, to, time:0, duration, k, vy:0, by, stroke, netTime:0, netHit:false}
  const ratio = clamp(from.z / (from.z - to.z), 0, 1)
  // Select the lowest legal trajectory for this stroke while preserving aim.
  for (let n = 0; n < 50; n++) {
    f.vy = (to.y - from.y + terminal * f.duration) / span(verticalDrag, f.duration) - terminal
    f.netTime = -Math.log1p(-ratio * -Math.expm1(-k * f.duration)) / k
    const at = sample(f, f.netTime), net = netHeight(at.x) + .025
    f.netHit = at.y < net
    if (at.y >= net + margin || f.duration > 2.34) break
    f.duration += .024
  }
  return f
}
// A shuttle touching any part of the boundary counts as in.
export function fault(f: Flight, rules: Rules, servingScore: number): Reason | '' {
  const {x,z} = f.to, side = sideOf(f.by), depth = -side * z
  if (depth < 0 || depth > HALF + .02 || Math.abs(x) > courtWidth(rules) + .02)
    return f.stroke === 'serve' ? 'fault' : 'out'
  if (f.stroke === 'serve') {
    const box = servingScore % 2 ? -1 : 1
    if (depth < SHORT - .02 || depth > (rules.doubles ? LONG : HALF) + .02 || -x * side * box < -.02) return 'fault'
  }
  return ''
}
