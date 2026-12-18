import { clamp, sideOf, teamOf, type Player, type Shot, type State } from './model'
import { jumpCost } from './technique'

export type ReturnPlan = { shot: Shot; lane: number; feint: boolean }

// Compare the four corners from the hitter's view. In doubles a corner is only
// open if neither opponent covers it. No future input or actual landing data.
export function planReturn(s: State, p: Player, roll: number): ReturnPlan {
  const level = p.bot, sign = sideOf(p.i), high = s.ball.y > 2.15
  const calm = p.stamina >= jumpCost
  if (level < 2 || roll > (level === 3 ? .9 : .62)) {
    const shot = high && calm && roll < .12 ? 'smash' : roll > .82 && s.ball.y > 1.24 ? 'drop' : 'clear'
    return {shot,lane:0,feint:false}
  }
  let best = -Infinity, lane = 0, short = false
  const flank = s.ball.x * sign > 0 ? -1 : 1
  for (const x of [flank,-flank]) {
    for (const depth of [5.95,1.48]) {
      let cover = Infinity
      for (const opponent of s.players) {
        if (teamOf(opponent.i) === teamOf(p.i)) continue
        const anticipate = level === 3 ? .18 : .08
        const ox = (opponent.x + opponent.vx * anticipate) * sign
        const oz = -(opponent.z + opponent.vz * anticipate) * sign
        const distance = Math.hypot(ox - x * 2.04, oz - depth)
        const fatigue = clamp(1 - opponent.stamina/100,0,1)
        cover = Math.min(cover, distance * (1 + fatigue * .24))
      }
      if (cover > best) { best = cover; lane = x; short = depth < 2 }
    }
  }
  if (s.ball.y < 1.38 || !calm) return {shot:'clear',lane,feint:false}
  if (short && high && level === 3 && roll < .19) return {shot:'smash',lane,feint:true}
  if (high && roll < (short ? .29 : .47)) return {shot:'smash',lane,feint:false}
  return {shot:short?'drop':'clear',lane,feint:false}
}
