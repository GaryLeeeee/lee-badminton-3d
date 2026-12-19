import { defaultOutfit, readOutfit, type Outfit } from '../game/outfit'
import { asRules,makeBot,userName,type Rules,type Seat,type Skill } from '../game/model'
import type { VideoPrefs } from '../visuals/stage'

export type Prefs = VideoPrefs & {
  name:string; outfit:Outfit; sound:boolean; realHits:boolean; assist:boolean; rules:Rules; bots:Skill[]
  second:-1|1|2; labels:boolean
}
export const storageKey='feather.rush.v1'
export function readPrefs():Prefs{
  let raw:any = {}
  try{raw=JSON.parse(localStorage.getItem(storageKey)||'{}')??{}}catch{}
  const rules=asRules(raw.rules)
  return {name:userName(raw.name),outfit:readOutfit(raw.outfit)??defaultOutfit,sound:raw.sound!==false,realHits:raw.realHits!==false,assist:raw.assist!==false,rules,
    bots:[0,1,2,3].map(i=>raw.bots?.[i]===1?1:raw.bots?.[i]===3?3:2),
    second:raw.second===1?1:raw.second===2&&rules.doubles?2:-1,
    labels:raw.labels!==false,quality:raw.quality===0?0:raw.quality===2?2:1,
    camera:raw.camera===1?1:0,cues:raw.cues!==false,fx:raw.fx!==false}
}
export function savePrefs(p:Prefs){try{localStorage.setItem(storageKey,JSON.stringify(p));return true}catch{return false}}
export function localSeats(p:Prefs){
  return Array.from({length:p.rules.doubles?4:2},(_,i):Seat=>i===0||i===p.second?
    {id:'player'+i,outfit:i===0?p.outfit:undefined,name:i===0?p.name:'玩家 2',online:true,ready:true,bot:0}:makeBot(i,p.bots[i]))
}
export type Session={rules:Rules;seats:Seat[];me:number;second:number;online:boolean}
export const offline=()=>location.protocol==='file:'

