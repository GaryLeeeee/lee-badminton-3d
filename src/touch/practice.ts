import { BOT_PLAYER, HISTORY_SIZE, type ResultLine } from '../game/records'
import { isFinalScore, type Match } from '../game/sim'
import type { TouchHost } from './host'

export const practiceKey='feather-practice-v1'
type LocalStorage=Pick<TouchHost,'read'|'save'>

// Rebuild a practice line rather than trusting arbitrary stored fields.
function practiceLine(raw:unknown):ResultLine|undefined {
  if(!raw || typeof raw!=='object')return
  const {at,doubles,target,venue,mine,theirs,seconds,best,hits,speed,smashes}=raw as ResultLine
  if(![at,mine,theirs,seconds,best,hits,speed,smashes].every(n=>Number.isSafeInteger(n)&&n>=0) ||
    typeof doubles!=='boolean' || ![5,11,21].includes(target)||![0,1,2].includes(venue) ||
    at>8.64e15||!isFinalScore([mine,theirs],target))return
  return {at,doubles,target,venue,mine,theirs,seconds,best,hits,speed,smashes,
    opponents:doubles?[BOT_PLAYER,BOT_PLAYER]:[BOT_PLAYER],partner:doubles?BOT_PLAYER:undefined}
}

export class Practice {
  history:ResultLine[]=[]
  persistent=true
  private finished=new WeakSet<Match>()
  constructor(private storage:LocalStorage) {
    try{
      const raw=storage.read(practiceKey)
      if(Array.isArray(raw))for(const item of raw.slice(0,HISTORY_SIZE)){
        const line=practiceLine(item)
        if(line)this.history.push(line)
      }
    }catch{this.persistent=false}
  }
  finish(match:Match) {
    const s=match.s
    if(s.phase!=='end'||this.finished.has(match))return
    this.finished.add(match)
    const line=practiceLine({...match.rules,...match.performance[0],at:Date.now(),
      mine:s.score[0],theirs:s.score[1],seconds:Math.round(s.elapsed),best:s.best})
    if(!line)return
    this.history=[line,...this.history.slice(0,HISTORY_SIZE-1)]
    this.persist()
  }
  clear(){
    this.history=[]
    this.persist()
  }
  private persist(){
    try{this.storage.save(practiceKey,this.history);this.persistent=true}
    catch{this.persistent=false}
  }
}
