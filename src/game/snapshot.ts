import { clamp, STEP, type State } from './model'

const tickMs = STEP*1000
function continuous(a:State,b:State){
  return a.phase===b.phase && a.hits===b.hits && a.players.length===b.players.length &&
    a.tick<b.tick && b.tick-a.tick<=9 && a.score[0]===b.score[0] && a.score[1]===b.score[1] &&
    a.players.every((p,i)=>p.bot===b.players[i].bot)
}

// Elapsed time relative to the first snapshot, in simulation milliseconds.
export function sampleSnapshot(a:State|undefined, b:State|undefined, elapsed:number, frozen:boolean) {
  if(!b||!a||frozen||!continuous(a,b))return b
  const alpha=clamp(elapsed/((b.tick-a.tick)*tickMs),0,1)
  if(alpha>=1)return b
  const lerp=(x:number,y:number)=>x+alpha*(y-x)
  const players=b.players.map((to,i)=>{
    const from=a.players[i]
    return {...to,x:lerp(from.x,to.x),z:lerp(from.z,to.z),
      jump:to.jump>from.jump?to.jump:lerp(from.jump??0,to.jump??0),
      dive:to.dive>from.dive||!to.dive?to.dive:lerp(from.dive,to.dive),
      recovery:to.recovery>from.recovery?to.recovery:lerp(from.recovery??0,to.recovery??0),
      swing:to.swing>from.swing?to.swing:lerp(from.swing,to.swing)}
  })
  const ball={x:lerp(a.ball.x,b.ball.x),y:lerp(a.ball.y,b.ball.y),z:lerp(a.ball.z,b.ball.z)}
  const flight=a.flight&&b.flight?{...b.flight,time:lerp(a.flight.time,b.flight.time)}:b.flight
  return {...b,players,ball,flight,timer:lerp(a.timer,b.timer)}
}

// Use the server tick as the playout clock. A pair of snapshots arriving
// together should not restart an animation or push the shuttle backwards.
export class SnapshotBuffer {
  private frames:State[]=[]
  private offset=0
  private jitter=0
  private received=0
  private shown=0
  get latest():State|undefined{return this.frames[this.frames.length-1]}
  clear(){this.frames.length=0}
  hold(){
    const current=this.latest
    if(current){
      this.frames=[current]
      this.shown=current.tick*tickMs
    }
  }
  stalled(now:number){return this.latest?.phase==='rally' && now-this.received>=250}
  push(state:State,now:number){
    const prev=this.latest, time=state.tick*tickMs, gap=now-this.received
    if(prev&&prev.tick>state.tick)return false
    if(!prev||!continuous(prev,state)||gap<0||gap>180){
      this.clear()
      this.offset=now-time
      this.shown=time
      this.jitter=0
    }else{
      const error=now-time-this.offset
      this.offset+=clamp(error,-40,40)*.15
      const variation=Math.abs(gap-(state.tick-prev.tick)*tickMs)
      this.jitter+=(Math.min(variation,30)-this.jitter)*.18
      if(this.frames.length>=4)this.frames.shift()
    }
    this.received=now
    this.frames.push(state)
    return true
  }
  sample(now:number,frozen=false) {
    const last=this.latest
    if(!last)return
    const end=last.tick*tickMs
    if(frozen||last.phase!=='rally'||!last.flight){
      this.shown=end
      return last
    }
    // Allow at most 13 ms beyond a normal 30 Hz interval, then remove the delay as
    // the shuttle approaches the return window. Never extrapolate a hit.
    const left=last.flight.duration-last.flight.time
    const delay=(1000/30+clamp(this.jitter*.8-2,0,13))*clamp((left-.33)/.36,0,1)
    const start=Math.max(this.shown,this.frames[0].tick*tickMs,end-75)
    const time=delay?clamp(now-this.offset-delay,start,end):end
    this.shown=time
    if(time>=end)return last
    let i=this.frames.length-2
    while(i>0&&this.frames[i].tick*tickMs>time)i--
    const a=this.frames[i], b=this.frames[i+1]
    return sampleSnapshot(a,b,time-a.tick*tickMs,false)
  }
}
