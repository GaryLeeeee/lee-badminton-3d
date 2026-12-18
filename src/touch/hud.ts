import { clamp, names, reasonText, teamOf, other, type State } from '../game/model'
import { canReach } from '../game/sim'
import { Paint, lime, ink, glass, white, ice, tau } from './paint'
import { clock } from './menus'
import type { Stage } from '../visuals/stage'

function scoreboard(p: Paint, s: State) {
  const {rules,team,net} = p.g
  const x = 15, y = 12
  p.rect(x,y,146,85,13,glass,'rgba(174,219,255,.50)')
  p.text((rules.doubles?'双打':'单打')+' · '+rules.target+' 分',x+11,y+15,12,ice,'left')
  p.text(clock(s.elapsed),x+135,y+15,12,ice,'right')
  for (let i=0;i<2;i++) {
    const yy=y+39+i*28
    const side=i?other(team):team
    p.rect(x+10,yy-8,3,16,2,side?'#ff8b48':'#51cdff')
    const player=net.room&&!rules.doubles?net.room.seats[side]:undefined
    if(player)p.text(player.name,x+19,yy,14,white,'left',true,74)
    else p.text(i?'对方':'我方',x+22,yy,15,white,'left')
    if (teamOf(s.serve)===side) p.icon('feather',x+(player?103:80),yy,17,lime)
    p.text(s.score[side],x+132,yy,22,white,'right')
  }
  const pauseX=p.l.pauseX
  p.round('pause','pause',pauseX,y+21,20)
  if (net.room) {
    const pingX=pauseX+30
    p.rect(pingX,y+8,76,26,13,glass)
    p.dot(pingX+12,y+21,3,net.ping>160?'#ffae77':lime)
    p.text(net.ping<0?'联机':net.ping+' ms',pingX+43,y+22,12,white)
    if(net.room.arena){
      p.rect(x+154,y+50,106,26,13,glass)
      p.icon(net.room.arena==='ranked'?'trophy':'dash',x+171,y+63,15,lime)
      p.text(net.room.arena==='ranked'?'排位赛':'快速匹配',x+218,y+64,13,white)
    }
    if(net.room.standIns?.length){
      const sides=new Set(net.room.standIns.map(teamOf))
      const side=sides.size>1?'双方':sides.has(team)?'队友':'对方'
      p.rect(x+154,y+50,130,26,13,glass)
      p.text(side+' · 机器人代打',x+219,y+64,12,'#ffbf88')
    }
  }
  if (s.phase==='rally' && s.flight && s.flight.time<.89) {
    p.rect(x,y+92,146,30,10,'rgba(7,30,66,.87)')
    p.text(names[s.flight.stroke],x+12,y+108,13,white,'left')
    p.text(s.speed+' km/h',x+134,y+108,13,lime,'right')
  }
  if (s.combo>1 && s.phase==='rally') {
    const xx=p.l.w/2
    p.rect(xx-44,y,88,27,14,'rgba(9,31,62,.83)')
    p.text('回合  '+s.combo+' 拍',xx,y+14,13)
  }
}

function playerTags(p:Paint, stage:Stage, s:State) {
  const {me,net}=p.g, {w,left,top,scale}=p.l
  const ball=stage.project(s.ball.x,s.ball.y,s.ball.z,me)
  const bx=(ball.x-left)/scale, by=(ball.y-top)/scale
  const placed:{x:number;y:number;r:number}[]=[]
  // Give the local player first choice of label position from either end.
  for(let offset=0;offset<(net.room?s.players.length:1);offset++) {
    const i=(me+offset)%s.players.length, mine=i===me, player=s.players[i]
    const seat=net.room?.seats[i]
    const tag=stage.project(player.x,2.16,player.z,me)
    const name=!seat?'我':mine?'我 · '+seat.name:seat.bot?
      (net.room?.standIns?.includes(i)?'代打 · ':'AI · ')+seat.name:seat.name
    p.c.font='bold 12px sans-serif'
    const width=p.c.measureText(name).width
    const r=clamp(Math.ceil(width/2)+7,14,62)
    const tx=(tag.x-left)/scale, ty=(tag.y-top)/scale-(net.room?13:2)
    let x=clamp(tx,r+2,w-r-2), y=ty
    // Slide a wide tag sideways first. Its pointer stays anchored to the player.
    // If that is not enough, move up by the actual overlap, including the pointer.
    const overlaps=()=>placed.find(t=>Math.abs(t.x-x)<r+t.r+3 && Math.abs(t.y-y)<26)
    const nearBall=()=>Math.hypot(Math.max(0,Math.abs(bx-x)-r),by-y)<22
    for(let attempt=0;attempt<4;attempt++){
      const other=overlaps()
      if(other){
        const side=other.x+(x<other.x?-1:1)*(other.r+r+4)
        if(!attempt && Math.abs(side-tx)<=r-10 && side>r && side<w-r)x=side
        else y=other.y-27
      }else if(nearBall() && net.room)y=by-23
      else break
    }
    if(y<13 || ty-y>54 || Math.abs(x-tx)>r-5 || overlaps() || nearBall())continue
    placed.push({x,y,r})
    const color=mine?lime:teamOf(i)?'#ffb179':'#77d9ff'
    p.rect(x-r,y-10,r*2,20,8,mine?lime:glass,mine?undefined:color)
    p.poly([tx-4,y+10,tx+4,y+10,tx,y+15],color)
    p.text(name,x,y+.5,12,mine?ink:white,'center',true,width>r*2-10?r*2-10:undefined)
  }
}

function sticks(p: Paint, s: State, ready: boolean) {
  for (const pad of p.l.pads) {
    const {x,y,action}=pad
    const down=p.g.isDown(action)
    const r=pad.r-(down && action!=='stick'?3:0)
    if (action==='stick') {
      const {x:dx,y:dy}=p.g.stick
      p.dot(x,y,r,'rgba(8,32,68,.56)','rgba(227,249,255,.71)',2)
      p.dot(x,y,r-8,undefined,'rgba(218,244,255,.24)')
      for (let i=0;i<4;i++) {
        const c=p.c
        c.save(); c.translate(x,y); c.rotate(tau*i/4)
        p.poly([-6,-r+19,0,-r+12,6,-r+19],undefined,'rgba(221,242,255,.82)',2.4)
        c.restore()
      }
      const xx=x+dx*r*.59, yy=y+dy*r*.59
      p.dot(xx,yy+3,r*.41,'rgba(6,25,57,.60)')
      p.dot(xx,yy,r*.41,down?lime:'rgba(218,243,255,.92)',white,1.6)
      p.dot(xx,yy,r*.29,undefined,down?'#9ac835':'#94bdda',1)
      continue
    }
    const auto=action==='auto', smash=action==='smash'
    const serving=s.phase==='serve' && s.serve===p.g.me
    const title=auto?(serving?'发球':'击球'):smash?'杀球':action==='clear'?'高远':serving?'短发':'吊球'
    const bg=auto?lime:smash?'#fb653b':'rgba(7,35,74,.85)'
    const fg=auto?ink:white
    if (ready && auto) {
      p.dot(x,y,r+6,'rgba(213,255,69,.24)',white,2.5)
      p.dot(x,y,r+10,undefined,'rgba(220,255,98,.54)',2)
    }
    p.dot(x,y+3,r,'rgba(5,22,56,.40)')
    p.dot(x,y,r,down?white:bg,auto?'#efffa0':smash?'#ffd492':'rgba(203,238,255,.86)',1.7)
    const k=p.l.factor
    p.icon(action,x,y-(auto?12:9)*k,(auto?26:19)*k,down?ink:fg)
    p.text(title,x,y+(auto?14:10)*k,(auto?20:14)*k,down?ink:fg)
  }
}

export function playing(p: Paint, stage: Stage) {
  const s=p.g.state!, {w,h}=p.l
  const {me:index,team}=p.g
  const me=s.players[index]
  const receiving=s.phase==='rally' && teamOf(s.last)!==team && (s.flight?.stroke!=='serve' || s.receive===index)
  const ready=receiving && canReach(me,s.ball)
  const soon=receiving && s.chase===index && s.flight && s.flight.duration-s.flight.time<.50
  const hint=p.g.prefs.cues && !!(ready || soon)
  const serve=s.phase==='serve'
  const center=w/2
  if (s.phase!=='point')playerTags(p,stage,s)
  scoreboard(p,s)
  sticks(p,s,hint)
  if (s.phase==='point') {
    const win=s.winner===team
    const yy=h*.41
    p.rect(center-117,yy-44,234,88,16,'rgba(4,24,53,.92)',win?lime:'#ffae77',1.4)
    p.text(win?'我方得分  +1':'对方得分  +1',center,yy-12,23,win?lime:'#ffb581')
    p.text((s.reason?reasonText[s.reason]:'得分')+'  ·  '+s.combo+' 拍',center,yy+19,14)
  } else if (serve || hint) {
    const message=serve ? s.serve===index?(p.l.mirrored?'点击左侧「发球」':'点击右侧「发球」'):teamOf(s.serve)===team?'队友发球':s.receive===index?'准备接发球':'队友接发球'
      : ready?'现在击球！':'准备回击'
    const bw=serve?166:118
    p.rect(center-bw/2,h-45,bw,32,16,ready?lime:glass,ready?white:'rgba(184,219,255,.55)')
    p.text(message,center,h-28,14,ready?ink:white)
    if (serve && s.limit>0) {
      const left=Math.max(0,Math.ceil(s.limit-s.timer))
      p.rect(center-45,h-76,90,24,12,glass)
      p.text('发球 '+left+' s',center,h-63,13,left<=5?'#ff9967':ice)
    }
  }
  if(!p.g.prefs.guided&&(serve || (receiving&&!hint))){
    const y=h-(serve&&s.limit>0?115:81)
    const message=serve&&s.serve===index?(p.g.prefs.assist?'拖动摇杆移动，松开自动追球':'拖动摇杆移动到落点附近'):'脚下白圈亮起时点「击球」'
    p.rect(center-113,y,226,32,16,'rgba(5,32,62,.94)','#73b2de')
    p.text(message,center-12,y+17,13,ice)
    p.icon('close',center+94,y+16,17)
    p.target('guide-done',center+72,y-3,42,38)
  }
}
