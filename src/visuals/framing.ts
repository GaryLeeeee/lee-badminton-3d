import { clamp, type State, sideOf } from '../game/model'
export function framing(s:State,me:number,still:boolean,ratio:number,angle:number,follow:number,dt:number){
  const sign=sideOf(me)
  const p=s.players[me]
  const near=still?.7:clamp((sign*p.z-4.45)*.39,-.17,1.05)
  const lift=!still&&s.phase==='rally'?clamp((s.ball.y-2.65+sign*s.ball.z*.13)*1.84,0,8.75):0
  const back=near+(follow-near)*Math.exp(-7.5*dt)
  const rise=lift+(angle-lift)*Math.exp(-(lift>angle?13:5.5)*dt)
  const fov=(still?60.8:53.5+rise*.72)+Math.max(0,1.3-ratio)*17
  const y=still?8.42:6.98, z=11.88+back
  const toBall=Math.atan2(y-s.ball.y,z-sign*s.ball.z)*180/Math.PI
  const safe=toBall+Math.atan(.875*Math.tan(fov*Math.PI/360))*180/Math.PI
  const tilt=still?31.26:Math.min(31.97-rise*.74,safe)
  return {rise,back,fov,tilt,y,z}
}
