import { MemoryRanking, type RankingStore } from './rating'
import { teamOf, type Rules } from '../game/model'
import { nickname } from '../game/nickname'
import { isFinalScore, type Match } from '../game/sim'
import { BOT_PLAYER, HISTORY_SIZE, PRIVATE_PLAYER, type Numbers, type RecordCommand, type RecordData,
  type RecordMode, type RecordProfile, type RecordStatus, type ResultLine, type WinTotals } from '../game/records'

export type Participant=Numbers & {key:string;slot:number}
export type FinishedMatch=Rules & {
  id:string; started:number; at:number; best:number; seconds:number; score:[number,number]
  bots:number; players:Participant[]
}
export type Aggregate={key:string;name:string;games:number;wins:number}
export type Settlement=Map<string,WinTotals|undefined>
export interface RecordStore {
  mode:RecordMode
  readonly ranking?:RankingStore
  request(owner:string,command:RecordCommand):Promise<RecordData>
  settle(match:FinishedMatch):Promise<Settlement>
  close():Promise<void>
}

export const emptyBook=():RecordData=>({history:[],board:[]})
export function validCommand(raw:unknown):RecordCommand|undefined {
  if(!raw||typeof raw!=='object')return
  const cmd=raw as RecordCommand
  if(cmd.op==='read'||cmd.op==='delete')return {op:cmd.op}
  if(cmd.op==='wechat'&&typeof cmd.listed==='boolean')return {op:'wechat',listed:cmd.listed}
  if(cmd.op!=='enable'&&cmd.op!=='profile')return
  const name=nickname(cmd.name)
  if(name===undefined || typeof cmd.listed!=='boolean')return
  return {op:cmd.op,name,listed:cmd.listed}
}

export type RoundCapture={id:string;started:number;keys:(string|undefined)[];interrupted?:boolean}
export function finishMatch(match:Match, round:RoundCapture, at=Date.now()):FinishedMatch|RecordStatus {
  const {s,rules}=match
  if(round.interrupted || s.phase!=='end'|| !isFinalScore(s.score,rules.target) ||
     (s.score[0]>s.score[1]?0:1)!==s.winner || !s.hits)return 'interrupted'
  const players:Participant[]=[]
  let bots=0
  for(const {i,bot} of s.players){
    if(bot){bots|=1<<i;continue}
    const key=round.keys[i]
    if(!key || players.some(p=>p.key===key))return 'interrupted'
    players.push({key,slot:i,...match.performance[i]})
  }
  if(new Set(players.map(p=>teamOf(p.slot))).size<2)return 'practice'
  return {...rules,id:round.id,started:round.started,at,seconds:Math.round(s.elapsed),best:s.best,
    score:[...s.score],bots,players}
}

// Names are resolved at read time. Revoking visibility or deleting a player
// removes them from all peers' lists, including earlier matches.
export function makeBook(owner:string,profile:RecordProfile, games:FinishedMatch[], stats:Aggregate[]):RecordData {
  // Disambiguate before sorting by results, so a win doesn't exchange two
  // people's names. Keep UI labels for hidden participants and bots reserved.
  const ranks=profile.listed?stats.slice().sort((a,b)=>a.key.localeCompare(b.key)):[]
  const indices=new Map<string,number>(), labels=new Map<string,string>()
  const counts=new Map<string,number>([['未公开',1],['机器人',1],['我',1]])
  for(const {key,name} of ranks){
    const display=name||'匿名球友', lower=display.toLowerCase()
    const n=(counts.get(lower)??0)+1
    counts.set(lower,n)
    labels.set(key,display+(n>1?'·'+n:''))
  }
  ranks.sort((a,b)=>b.wins-a.wins || a.games-b.games)
  const board=ranks.map(({key,wins,games},i)=>{
    indices.set(key,i)
    return {self:key===owner,name:labels.get(key)!,wins,games}
  })
  const history=games.map<ResultLine>(game=>{
    const {slot,speed,hits,smashes}=game.players.find(p=>p.key===owner)!
    const side=teamOf(slot)
    const index=(at:number)=>{
      if(game.bots&(1<<at))return BOT_PLAYER
      const p=game.players.find(player=>player.slot===at)
      return p?(indices.get(p.key)??PRIVATE_PLAYER):PRIVATE_PLAYER
    }
    return {at:game.at,doubles:game.doubles,target:game.target,venue:game.venue,mine:game.score[side],
      theirs:game.score[1-side],seconds:game.seconds,best:game.best,speed,hits,smashes,
      opponents:game.doubles?[index(1-side),index(3-side)]:[index(1-side)],
      partner:game.doubles?index(slot^2):undefined}
  })
  return {profile:{name:profile.name,listed:profile.listed,wechat:profile.wechat},history,board}
}

// A temporary store for local previews and explicitly selected trial servers.
export class MemoryRecords implements RecordStore {
  readonly mode='memory'
  readonly ranking=new MemoryRanking(key=>this.people.get(key)?.since)
  private people=new Map<string,RecordProfile & {since:number;games:FinishedMatch[]}>()
  private matches=new Map<string,FinishedMatch>()
  private remove(player:string,game:FinishedMatch){
    game.players=game.players.filter(p=>p.key!==player)
    if(!game.players.length)this.matches.delete(game.id)
  }
  async request(owner:string,command:RecordCommand):Promise<RecordData>{
    let member=this.people.get(owner)
    if(command.op==='delete'){
      if(member)for(const game of member.games)this.remove(owner,game)
      this.people.delete(owner)
      this.ranking.remove(owner)
      return emptyBook()
    }
    if(command.op==='enable'&&!member){
      member={name:command.name,listed:command.listed,wechat:false,since:Date.now(),games:[]}
      this.people.set(owner,member)
    }
    if(!member)return emptyBook()
    if(command.op==='profile'){member.name=command.name;member.listed=command.listed}
    if(command.op==='wechat')member.wechat=command.listed
    const stats:Aggregate[]=[]
    if(member.listed){
      const keys=new Set(member.games.flatMap(g=>g.players.map(p=>p.key)))
      for(const key of keys){
        const user=this.people.get(key)
        if(!user?.listed)continue
        stats.push({key,name:user.name,...this.totals(key)})
      }
    }
    return makeBook(owner,member,member.games,stats)
  }
  private totals(key:string):WinTotals{
    const {games}=this.people.get(key)!
    const wins=games.filter(game=>{
      const side=teamOf(game.players.find(p=>p.key===key)!.slot)
      return game.score[side]>game.score[1-side]
    }).length
    return {games:games.length,wins}
  }
  private saved(players:Participant[]):Settlement{
    return new Map(players.map(({key})=>[key,this.people.get(key)?.wechat?this.totals(key):undefined]))
  }
  async settle(game:FinishedMatch){
    const previous=this.matches.get(game.id)
    if(previous)return this.saved(previous.players)
    const players=game.players.filter(p=>(this.people.get(p.key)?.since??Infinity)<=game.started)
    const record={...game,players}
    if(players.length)this.matches.set(game.id,record)
    for(const {key} of players){
      const {games}=this.people.get(key)!
      games.unshift(record)
      games.sort((a,b)=>b.at-a.at||b.id.localeCompare(a.id))
      if(games.length>HISTORY_SIZE)this.remove(key,games.pop()!)
    }
    return this.saved(players)
  }
  async close(){this.matches.clear();this.people.clear();this.ranking.clear()}
}
