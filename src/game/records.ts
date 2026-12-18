import type { Rules } from './model'

// The board is built for the requesting player. Indexes only refer to this
// response's board, never a login, seat token or server-side player id.
export const HISTORY_SIZE=100
export const PRIVATE_PLAYER=-1, BOT_PLAYER=-2
export type Numbers={hits:number;speed:number;smashes:number}
export type ResultLine=Rules & Numbers & {
  at:number; mine:number; theirs:number; seconds:number; best:number
  opponents:number[]; partner?:number
}
export type WinTotals={ games:number; wins:number }
export type Ranking=WinTotals & { name:string; self:boolean }
export type RecordBook={history:ResultLine[]; board:Ranking[]}
export type RecordProfile={name:string; listed:boolean; wechat:boolean}
export type RecordData=RecordBook & {profile?:RecordProfile}
export type RecordMode='mysql'|'memory'
export type RecordCommand=
  | {op:'read'}
  | {op:'enable';name:string;listed:boolean}
  | {op:'profile';name:string;listed:boolean}
  | {op:'wechat';listed:boolean}
  | {op:'delete'}
export type RecordStatus='pending'|'saved'|'disabled'|'unavailable'|'practice'|'interrupted'|'failed'

export const winRate=(wins:number,games:number)=>games?Math.round(100*wins/games)+'%':'—'
export function summarize(history:ResultLine[]){
  let wins=0, streak=0, best=0, speed=0, smashes=0, hits=0, seconds=0
  for(const [i,line] of history.entries()){
    if(line.mine>line.theirs){
      wins++
      if(i===streak)streak++
    }
    best=Math.max(best,line.best)
    speed=Math.max(speed,line.speed)
    smashes+=line.smashes
    hits+=line.hits
    seconds+=line.seconds
  }
  return {games:history.length,wins,losses:history.length-wins,streak,best,speed,smashes,hits,seconds}
}

export function headToHead(history:ResultLine[],index:number) {
  const meetings=history.filter(line=>line.opponents.includes(index))
  const together=history.filter(line=>line.partner===index)
  return {meetings,together,against:summarize(meetings),paired:summarize(together)}
}
