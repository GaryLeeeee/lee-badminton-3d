import type { Outfit } from './outfit'

export type Team = 0 | 1
export type Skill = 1 | 2 | 3
export type Seat = { name: string; bot: Skill | 0; id: string; ready: boolean; online: boolean; outfit?: Outfit }
export type Rules = { doubles: boolean; target: 5 | 11 | 21; venue: 0 | 1 | 2 }
export type Shot = 'auto' | 'clear' | 'drop' | 'smash'
export type Stroke = Exclude<Shot, 'auto'> | 'serve' | 'drive' | 'lift'
export type Reason = 'land' | 'out' | 'net' | 'fault' | 'delay'
export type Vec = { x: number; y: number; z: number }
export type Aim = -1 | 0 | 1
export type Input = {
  x: number; z: number; hit: Shot | ''; seq: number; dash: number; assist: boolean
  // A swipe amends one buffered racket action. It never changes footwork.
  gesture?: 'hold' | 'release' | 'cancel'
  aim?: Aim; feint?: boolean
}
export type Timing = '' | 'early' | 'good' | 'perfect' | 'late'
export type Technique = '' | 'jump' | 'feint' | 'dive'
export type Phase = 'serve' | 'rally' | 'point' | 'end'
export interface Player {
  i: number
  bot: number
  x: number; z: number; vx: number; vz: number
  swing: number
  stroke: Stroke | 'air'
  reachX: number; reachY: number; reachZ: number
  dash: number; cool: number
  stamina: number; jump: number; recovery: number
  dive: number; diveX: number; diveZ: number
  timing: Timing; technique: Technique
}
export interface Flight {
  from: Vec
  to: Vec
  time: number
  duration: number
  k: number
  vy: number
  by: number
  stroke: Stroke
  netTime: number
  netHit: boolean
}
export interface State {
  tick: number
  phase: Phase
  timer: number
  players: Player[]
  score: [number, number]
  serve: number
  receive: number
  right: [number, number]
  last: number
  winner: Team | -1
  reason: Reason | ''
  ball: Vec
  flight: Flight | null
  hits: number
  combo: number
  best: number
  speed: number
  topSpeed: [number, number]
  smashes: [number, number]
  elapsed: number
  chase: number
  limit: number
}
export const STEP = 1 / 90
export const HALF = 6.70, WIDE = 3.05, NARROW = 2.59, SHORT = 1.98, LONG = 5.94
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const teamOf = (i: number) => (i & 1) as Team
export const sideOf = (i: number) => 1 - 2 * teamOf(i)
export const other = (t: Team) => (1 - t) as Team
export const courtWidth = (rules: Rules) => rules.doubles ? WIDE : NARROW
export const netHeight = (x: number) => 1.524 + .026 * Math.min(1, (x / WIDE) ** 2)
export const emptyInput = (): Input => ({ x: 0, z: 0, hit: '', seq: 0, dash: 0, assist: true })
export const botNames = ['阿澈', '小柚', '晴川', '小满']
export const skills = ['玩家', '新手', '进阶', '高手']
export const venues = ['蔚蓝海岸', '落日海湾', '星夜球场']
export const names: Record<Stroke | 'air', string> = { serve:'发球', clear:'高远球', drop:'吊球', smash:'杀球', drive:'平抽', lift:'挑球', air:'挥空' }
export const reasonText: Record<Reason, string> = { land:'落地得分', out:'回球出界', net:'击球下网', fault:'发球失误', delay:'发球超时' }
export function makeBot(i: number, level: Skill): Seat {
  return {name: botNames[i], bot:level, id:'bot' + i, ready:true, online:true}
}
export function userName(input: unknown, fallback = '小羽') {
  return [...String(typeof input === 'string' ? input : '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>]/g, '').trim()].slice(0, 12).join('') || fallback
}
export function asRules(raw: any): Rules {
  return {doubles:!!raw?.doubles, target:raw?.target === 5 || raw?.target === 21 ? raw.target : 11,
    venue:raw?.venue === 1 || raw?.venue === 2 ? raw.venue : 0}
}
export function asInput(raw: any): Input {
  const axis = (n: any) => n === -1 || n === 1 ? n : 0
  return {x:axis(raw?.x), z:axis(raw?.z), assist:raw?.assist !== false,
    hit:['auto','clear','drop','smash'].includes(raw?.hit) ? raw.hit : '',
    ...(['hold','release','cancel'].includes(raw?.gesture) ? {gesture:raw.gesture} : {}),
    ...(axis(raw?.aim) ? {aim:axis(raw.aim)} : {}),
    ...(raw?.feint===true ? {feint:true} : {}),
    seq:Number.isSafeInteger(raw?.seq) ? raw.seq : 0, dash:Number.isSafeInteger(raw?.dash) ? raw.dash : 0}
}
