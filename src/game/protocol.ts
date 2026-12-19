import type { ArenaMode, QueueState, RankCard, RankReceipt } from './arena'
import type { Input, Rules, Seat, Skill, State } from './model'
import { readOutfit, type Outfit } from './outfit'
import type { PackedState } from './frames'
import type { RecordCommand, RecordData, RecordMode, RecordStatus, WinTotals } from './records'

export const PORT=3789, DISCOVERY_PORT=43789
export const FRIEND_VERSION='0.8.0'
export const FRIEND_GRACE_MS=45_000, STAND_IN_MS=75_000
export const FRIEND_WINDOW_MS=FRIEND_GRACE_MS+STAND_IN_MS
export type RoomStage='lobby'|'playing'|'ended'
export type Room = {
  code:string; host:string; rules:Rules; seats:(Seat|null)[]; status:RoomStage
  paused:boolean; waiting:string[]; round:number; techniques?:true; outfits?:true
  arena?:ArenaMode; retired?:number; intro?:true
  invite?:string; nicknames?:true; waitSeconds?:number; countdown?:number; countdownBot?:true; standIns?:number[]; epoch?:number
}
// A newer peer may send options that this renderer does not know yet.
export function normalizeRoomOutfits(room:Room){
  for(const seat of room.seats){
    if(seat&&seat.outfit!==undefined)seat.outfit=seat.bot?undefined:readOutfit(seat.outfit)
  }
}
export type RoomCard = { code:string; title:string; occupied:number; cap:2|4; target:number; address:string }
export type ServerMessage =
  | {type:'hello'; addresses:string[]; local:boolean; v:1; online?:true; records?:RecordMode; arena?:true}
  | {type:'queue'; queue:QueueState}
  | {type:'rank'; card?:RankCard}
  | {type:'rating'; round:number; change:RankReceipt}
  | {type:'book'; data:RecordData}
  | {type:'settled'; round:number; status:RecordStatus; share?:WinTotals}
  | {type:'list'; rooms:RoomCard[]}
  | {type:'welcome'; id:string; token:string; room:Room}
  | {type:'room'; room:Room}
  | {type:'sync'; state:State; round:number}
  | {type:'frame'; state:PackedState; round:number}
  | {type:'notice'; text:string; reason?:'expired'|'notfound'|'retry'}
  | {type:'left'; text:string}
  | {type:'pong'; sent:number}
export type Request =
  | {type:'queue'; mode:ArenaMode; doubles:boolean; outfit?:Outfit; compact?:1}
  | {type:'confirmMatch'; offer:string}
  | {type:'cancelMatch'}
  | {type:'rank'}
  | {type:'book'; command:RecordCommand}
  | {type:'browse'}
  | {type:'ping'; sent:number}
  | {type:'create'; name:string; rules:Rules; outfit?:Outfit; compact?:1}
  | {type:'join'; name:string; code:string; invite?:string; outfit?:Outfit; compact?:1}
  | {type:'resume'; token:string; code:string; compact?:1}
  | {type:'recover'; id:string; code:string; compact?:1}
  | {type:'leave'}
  | {type:'rename'; name:string}
  | {type:'dress'; outfit:Outfit}
  | {type:'move'; at:number}
  | {type:'ready'; ready:boolean}
  | {type:'bot'; at:number; level:Skill|0}
  | {type:'fill'; level:Skill}
  | {type:'kick'; at:number}
  | {type:'rules'; rules:Rules}
  | {type:'start'}
  | {type:'input'; input:Input; round:number; epoch?:number}
  | {type:'pause'; paused:boolean}
  | {type:'reset'}
export function canStart(room:Room) {
  return room.seats.every(seat=>seat?.online && (seat.ready||seat.id===room.host)) && room.status==='lobby'
}
export function privateHost(ip:string) {
  const p=ip.split('.')
  if (p.length!==4 || p.some(x=>!/^\d{1,3}$/.test(x) || +x>255)) return false
  const [a,b]=p.map(Number)
  return a===10 || a===127 || (a===192 && b===168) || (a===172 && b>=16 && b<=31) ||
    (a===169 && b===254) || (a===100 && b>=64 && b<=127)
}
export const codePattern=/^[A-Z2-9]{6}$/
// Friend rooms use a numeric keypad. LAN invitations keep their original format.
export const friendCodePattern=/^[1-9][0-9]{5}$/
export const invitePattern=/^[a-f0-9]{16}$/
export function parseInvite(raw:string) {
  const value=raw.trim()
  if(codePattern.test(value.toUpperCase()))return {address:'',code:value.toUpperCase()}
  try{
    const u=new URL(/^http:\/\//i.test(value)? value : 'http://'+value)
    if(u.protocol!=='http:' || (!privateHost(u.hostname) && u.hostname!=='localhost') || u.username||u.password) return null
    const code=(new URLSearchParams(u.hash.slice(1)).get('join')||u.searchParams.get('join')||u.pathname.replace(/^\//,'')).toUpperCase()
    if(code && !codePattern.test(code))return null
    return {address:u.host+(u.port||/^https?:\/\//i.test(value)?'':':'+PORT),code}
  }catch{return null}
}
