import { defaultOutfit, readOutfit, type Outfit } from '../game/outfit'
import { asRules, makeBot, type Rules, type Seat, type Skill } from '../game/model'
import { nickname } from '../game/nickname'
import type { FrameRate, TouchHost } from './host'

export const preferenceKey = 'badminton.touch.v1'
export type Preferences = {
  rules: Rules
  nickname: string
  outfit: Outfit
  bots: Skill[]
  assist: boolean
  cues: boolean
  sound: boolean
  realHits: boolean
  camera: 0 | 1
  leftHanded:boolean
  controlSize:0|1|2
  frameRate:FrameRate
  graphics:'auto'|'low'|'high'
  guided:boolean
}

export function readPreferences(host: Pick<TouchHost, 'read'>): Preferences {
  let data: Partial<Preferences> = {}
  try {
    const saved = host.read(preferenceKey)
    if (saved && typeof saved === 'object') data = saved
  } catch { /* Storage is optional. */ }
  return {
    rules: asRules(data.rules),
    outfit:readOutfit(data.outfit)??defaultOutfit,
    nickname:nickname(data.nickname)??'',
    bots: [0, 1, 2, 3].map(i => {
      const level = data.bots?.[i]
      return level === 1 || level === 2 || level === 3 ? level : i === 2 ? 2 : 1
    }),
    assist: data.assist !== false, cues: data.cues !== false, sound: data.sound !== false,
    realHits: data.realHits !== false, camera: data.camera === 1 ? 1 : 0,
    leftHanded:data.leftHanded===true, guided:data.guided===true,
    frameRate:data.frameRate===30||data.frameRate===45?data.frameRate:60,
    controlSize:data.controlSize===0||data.controlSize===2?data.controlSize:1,
    graphics:data.graphics==='low'||data.graphics==='high'?data.graphics:'auto'
  }
}

export function localPlayers(p: Preferences): Seat[] {
  const player: Seat = {id: 'player', name: '我', outfit:p.outfit, bot: 0, ready: true, online: true}
  return Array.from({length: p.rules.doubles ? 4 : 2}, (_, i) => i ? makeBot(i, p.bots[i]) : player)
}
