import type { Outfit } from '../game/outfit'

// The seat owns the base colours and number, the player owns everything else.
const teams = [
  {main:0x1466f9,deep:0x12358f,trim:0x53f2ff,ink:0x0a2254,number:'07'},
  {main:0xff4935,deep:0xc62247,trim:0xffce34,ink:0x4b1940,number:'11'},
  {main:0x06b6dc,deep:0x006398,trim:0xd4fe44,ink:0x123767,number:'19'},
  {main:0xff7a21,deep:0xc83832,trim:0xffec7a,ink:0x4b2334,number:'23'}
]
const haircuts = [
  {hair:0x19213e,lite:0x354670,shade:0x101831,iris:'#23577c'},
  {hair:0x602738,lite:0x9b4244,shade:0x3b192c,iris:'#a34317'},
  {hair:0x363269,lite:0x6b5bab,shade:0x231d4c,iris:'#56479f'},
  {hair:0xb64e23,lite:0xffab39,shade:0x762e1f,iris:'#7f3f1e'}
]
export const complexions=[0xffbe8e,0xffdfc5,0xd98959,0x925032]
const trims=[0,0xbfff34,0xff8dce,0xffcc3d]
export const css=(color:number)=>'#'+color.toString(16).padStart(6,'0')

export function palette(at:number,o:Outfit) {
  const team=teams[at]
  return {...team,...haircuts[o.character],skin:complexions[o.tone],trim:trims[o.skin]||team.trim,
    girl:o.character===1||o.character===2}
}
export type Palette=ReturnType<typeof palette>

export function racketColors(at:number,o:Outfit) {
  const k=teams[at]
  switch(o.racket){
    case 1: return {ink:0x064648,main:0x00d8ad,trim:0xd4ff24,strings:0xd4ffe2}
    case 2: return {ink:0x411a90,main:0x33e7ff,trim:0xff51b9,strings:0xffcaee}
    case 3: return {ink:0x171524,main:0xb27412,trim:0xffd04b,strings:0xffe5a7}
    default:return {ink:k.ink,main:k.main,trim:k.trim,strings:0xe4fbff}
  }
}
