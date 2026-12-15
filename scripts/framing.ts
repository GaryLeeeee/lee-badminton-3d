import {Match} from '../src/game/sim'
import {makeBot, type State} from '../src/game/model'
import {framing} from '../src/visuals/framing'
const rad=Math.PI/180
for (const still of [false,true]) {
 let worst=1, min=1,max=0,worstFoot=0,maxFoot=0,frames=0,bad=0,footBad=0,depth=0
 for (let m=0;m<32;m++) {
  const doubles=!!(m%2)
  const seats=Array.from({length:doubles?4:2},(_,n)=>makeBot(n,(1+m%3) as 1|2|3))
  const match=new Match({target:11,doubles,venue:0},seats,false,(m+1)*21174)
  const s=match.s
  let follow=0, angle=0
  for(let n=0;n<60000 && s.phase!=='end';n++){
    match.step()
    const calc=framing(s,0,still,1.61,angle,follow,1/90)
    angle=calc.rise;follow=calc.back
    if(s.phase!=='rally')continue
    const size=Math.tan(calc.fov*rad/2)
    const screen=(z:number,y:number)=> .5+Math.tan(Math.atan2(calc.y-y,calc.z-z)-calc.tilt*rad)/size*.5
    const y=screen(s.ball.z,s.ball.y),foot=screen(s.players[0].z+.17,0)
    if(y<worst)worst=y
    if(foot>worstFoot)worstFoot=foot
    if(y<.055)bad++
    if(foot>.98)footBad++
    frames++
    min=Math.min(min,y);max=Math.max(max,y);maxFoot=Math.max(maxFoot,foot);depth=Math.max(depth,s.ball.y)
  }
 }
 console.log({still,min,max,maxFoot,depth,frames,bad,footBad})
}
