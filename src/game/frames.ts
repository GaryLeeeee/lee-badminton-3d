import type { Flight, Player, State, Vec } from './model'

// Self-contained display frames. Never feed rounded values into Match or
// depend on a previous packet: a congested socket can skip any snapshot.
const fixed=(n:number)=>Math.round(n*1000)/1000
const xyz=({x,y,z}:Vec)=>[fixed(x),fixed(y),fixed(z)] as const
const vector=([x,y,z]:ReturnType<typeof xyz>):Vec=>({x,y,z})
// The first 12 fields stay compatible with V0.5. Append new codes at the
// end of each list. Omit inactive animation fields rather than sending zeros.
const timings=['','early','good','perfect','late'] as const
const techniques=['','jump','feint','dive'] as const
function player(p:Player) {
  const base=[p.bot,fixed(p.x),fixed(p.z),fixed(p.vx),fixed(p.vz),fixed(p.swing),
    p.stroke,fixed(p.reachX),fixed(p.reachY),fixed(p.reachZ),fixed(p.dash),fixed(p.cool),
    fixed(p.stamina),timings.indexOf(p.timing),techniques.indexOf(p.technique)] as const
  if(!p.jump&&!p.recovery&&!p.dive)return base
  const active=[...base,fixed(p.jump),fixed(p.recovery)] as const
  return p.dive?[...active,fixed(p.dive),fixed(p.diveX),fixed(p.diveZ)] as const:active
}
const flight=(f:Flight)=>[xyz(f.from),xyz(f.to),fixed(f.time),fixed(f.duration),fixed(f.k),fixed(f.vy),
  f.by,f.stroke,fixed(f.netTime),f.netHit] as const

export function pack(s:State) {
  return [s.tick,s.phase,fixed(s.timer),s.players.map(player),s.score,s.serve,s.receive,s.right,s.last,
    s.winner,s.reason,xyz(s.ball),s.flight && flight(s.flight),s.hits,s.combo,s.best,s.speed,s.topSpeed,
    s.smashes,fixed(s.elapsed),s.chase,s.limit] as const
}
export type PackedState=ReturnType<typeof pack>

export function unpack(data:PackedState):State {
  const [tick,phase,timer,roster,score,serve,receive,right,last,winner,reason,ball,path,hits,combo,
    best,speed,topSpeed,smashes,elapsed,chase,limit]=data
  // Older clients ignore the tail and older servers omit it.
  const players=roster.map(([bot,x,z,vx,vz,swing,stroke,reachX,reachY,reachZ,dash,cool,
    stamina=100,grade=0,action=0,jump=0,recovery=0,dive=0,diveX=0,diveZ=0],i):Player=>
    ({i,bot,x,z,vx,vz,swing,stroke,reachX,reachY,reachZ,dash,cool,stamina,jump,
      timing:timings[grade]??'',technique:techniques[action]??'',recovery,dive,diveX,diveZ}))
  let flight:Flight|null=null
  if(path) {
    const [from,to,time,duration,k,vy,by,stroke,netTime,netHit]=path
    flight={from:vector(from),to:vector(to),time,duration,k,vy,by,stroke,netTime,netHit}
  }
  return {tick,phase,timer,players,score,serve,receive,right,last,winner,reason,ball:vector(ball),
    flight,hits,combo,best,speed,topSpeed,smashes,elapsed,chase,limit}
}
