import { clamp, STEP, type State } from './model'

// Display at most one sample behind the server. Don't blend across a new
// contact, point, pause, long gap or a different lineup.
export function sampleSnapshot(a:State|undefined, b:State|undefined, elapsed:number, frozen:boolean) {
  if(!b||!a||a.phase!==b.phase||a.hits!==b.hits||a.players.length!==b.players.length||a.tick>=b.tick||b.tick-a.tick>9||frozen)return b
  const alpha=clamp((elapsed+7)/((b.tick-a.tick)*STEP*1000),0,1)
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
