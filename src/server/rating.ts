import { teamOf } from '../game/model'
import { isFinalScore, isOver } from '../game/sim'
import { QUIT_PENALTY, RANK_HISTORY, REPEAT_LIMIT, REPEAT_MINUTES, arenaTarget, type Rating, type RankChange, type RankCard, blankRating } from '../game/arena'

export type RankedGame={
  id:string; keys:string[]; doubles:boolean; started:number; at:number
  score:[number,number]; retired?:number
}
export type Awards=Map<string,RankChange>
export interface RankingStore {
  rank(key:string):Promise<RankCard|undefined>
  award(game:RankedGame):Promise<Awards>
}
export const REPEAT_WINDOW=REPEAT_MINUTES*60_000
export function validRanked(game:RankedGame) {
  const {keys,doubles,score,retired}=game
  const target=arenaTarget('ranked')
  return keys.length===(doubles?4:2) && new Set(keys).size===keys.length && keys.every(Boolean) &&
    Number.isSafeInteger(game.started)&&Number.isSafeInteger(game.at)&&game.started>=0&&game.started<=game.at&&
    /^[0-9a-f]{32}$/.test(game.id) && score.length===2 &&
    (retired===undefined?isFinalScore(score,target):
      Number.isInteger(retired)&&retired>=0&&retired<keys.length&&
      score.every(n=>Number.isSafeInteger(n)&&n>=0)&&!isOver(score,target))
}
export const counted=(c:RankChange)=>c.reason==='win'||c.reason==='loss'||c.reason==='quit'

// One Elo change per side, based on the teams' mean pre-match ratings.
// A withdrawal only penalizes the leaver. It cannot award points to a friend.
export function changes(game:RankedGame,points:number[],repeat:boolean):Awards {
  const mean=(side:0|1)=>game.doubles?(points[side]+points[side+2])/2:points[side]
  const winner=game.score[0]>game.score[1]?0:1
  const expected=1/(1+10**((mean(winner?0:1)-mean(winner))/400))
  const gain=Math.max(1,Math.round(32*(1-expected)))
  return new Map(game.keys.map((key,i)=>{
    const reason=game.retired!==undefined?(i===game.retired?'quit':'void'):
      repeat?'repeat':teamOf(i)===winner?'win':'loss'
    const delta=Math.max(-points[i],reason==='quit'?-QUIT_PENALTY:reason==='win'?gain:reason==='loss'?-gain:0)
    return [key,{reason,points:points[i]+delta,delta}]
  }))
}

type Entry=RankChange & {id:string;at:number}
type Row={totals:Rating;history:Entry[]}
export class MemoryRanking implements RankingStore {
  private players=new Map<string,[Row,Row]>()
  constructor(private since:(key:string)=>number|undefined){}
  private player(key:string){
    const row=():Row=>({totals:blankRating(),history:[]})
    if(!this.players.has(key))this.players.set(key,[row(),row()])
    return this.players.get(key)!
  }
  async rank(key:string){
    if(this.since(key)===undefined)return
    const [a,b]=this.player(key)
    return {singles:structuredClone(a.totals),doubles:structuredClone(b.totals)}
  }
  async award(game:RankedGame):Promise<Awards>{
    if(!validRanked(game)||game.keys.some(k=>(this.since(k)??Infinity)>game.started))return new Map()
    const rows=game.keys.map(k=>this.player(k)[game.doubles?1:0])
    const prior: Awards=new Map()
    rows.forEach(({history},i)=>{
      const found=history.find(e=>e.id===game.id)
      if(found)prior.set(game.keys[i],{points:found.points,delta:found.delta,reason:found.reason})
    })
    if(prior.size)return prior
    const repeat=rows[0].history.filter(e=>e.at>=game.at-REPEAT_WINDOW&&
      (e.reason==='win'||e.reason==='loss')&&rows.slice(1).every(r=>r.history.some(x=>x.id===e.id))).length>=REPEAT_LIMIT
    const result=changes(game,rows.map(r=>r.totals.points),repeat)
    rows.forEach(({totals,history},i)=>{
      const c=result.get(game.keys[i])!
      totals.points=c.points
      if(counted(c))totals.games++
      if(c.reason==='win')totals.wins++
      history.unshift({...c,id:game.id,at:game.at})
      if(history.length>RANK_HISTORY)history.pop()
      totals.recent=history.slice(0,5).map(({points,delta,reason})=>({points,delta,reason}))
    })
    return result
  }
  remove(key:string){this.players.delete(key)}
  clear(){this.players.clear()}
}
