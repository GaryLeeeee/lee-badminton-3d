import { asRules, makeBot, type Rules, type Seat, type Skill } from '../game/model'
import type { TouchHost } from './host'

export const preferenceKey = 'badminton.touch.v1'
export type Preferences = {
  rules: Rules
  bots: Skill[]
  assist: boolean
  cues: boolean
  sound: boolean
  realHits: boolean
  camera: 0 | 1
}

export function readPreferences(host: Pick<TouchHost, 'read'>): Preferences {
  let data: Partial<Preferences> = {}
  try {
    const saved = host.read(preferenceKey)
    if (saved && typeof saved === 'object') data = saved
  } catch { /* Storage is optional. */ }
  return {
    rules: asRules(data.rules),
    bots: [0, 1, 2, 3].map(i => {
      const level = data.bots?.[i]
      return level === 1 || level === 2 || level === 3 ? level : i === 2 ? 2 : 1
    }),
    assist: data.assist !== false, cues: data.cues !== false, sound: data.sound !== false,
    realHits: data.realHits !== false, camera: data.camera === 1 ? 1 : 0
  }
}

export function localPlayers(p: Preferences): Seat[] {
  const player: Seat = {id: 'player', name: '我', bot: 0, ready: true, online: true}
  return Array.from({length: p.rules.doubles ? 4 : 2}, (_, i) => i ? makeBot(i, p.bots[i]) : player)
}
