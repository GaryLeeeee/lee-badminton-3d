import { names, reasonText, teamOf, other, type State } from '../game/model'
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
    p.text(i?'对方':'我方',x+22,yy,15,white,'left')
    if (teamOf(s.serve)===side) p.icon('feather',x+80,yy,17,lime)
    p.text(s.score[side],x+132,yy,22,white,'right')
  }
  if (net.room) {
    p.rect(x+154,y,80,25,12,glass)
    p.dot(x+166,y+12,3,net.ping>160?'#ffae77':lime)
    p.text(net.ping<0?'联机':net.ping+' ms',x+199,y+13,12,white)
  }
  p.round('pause','pause',p.l.pauseX,33,20)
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
      const xx=x+dx*35, yy=y+dy*35
      p.dot(xx,yy+3,24,'rgba(6,25,57,.60)')
      p.dot(xx,yy,24,down?lime:'rgba(218,243,255,.92)',white,1.6)
      p.dot(xx,yy,17,undefined,down?'#9ac835':'#94bdda',1)
      continue
    }
    const auto=action==='auto', smash=action==='smash', dash=action==='dash'
    const serving=s.phase==='serve' && s.serve===p.g.me
    const title=auto?(serving?'发球':'击球'):smash?'杀球':action==='clear'?'高远':action==='drop'?(serving?'短发':'吊球'):'冲刺'
    const bg=auto?lime:smash?'#fb653b':'rgba(7,35,74,.85)'
    const fg=auto?ink:white
    if (ready && auto) {
      p.dot(x,y,r+6,'rgba(213,255,69,.24)',white,2.5)
      p.dot(x,y,r+10,undefined,'rgba(220,255,98,.54)',2)
    }
    p.dot(x,y+3,r,'rgba(5,22,56,.40)')
    p.dot(x,y,r,down?white:bg,auto?'#efffa0':smash?'#ffd492':'rgba(203,238,255,.86)',1.7)
    const cool=s.players[p.g.me].cool
    if (dash && cool>0) {
      p.dot(x,y,r-2,undefined,lime,3,-Math.PI/2,(1-cool/1.85)*tau-Math.PI/2)
      p.text(cool.toFixed(1),x,y+1,16,down?ink:white)
      continue
    }
    p.icon(action,x,y-(auto?12:9),auto?26:19,down?ink:fg)
    p.text(title,x,y+(auto?14:10),auto?20:14,down?ink:fg)
  }
}

export function playing(p: Paint, stage: Stage) {
  const s=p.g.state!, {w,h,scale,left,top}=p.l
  const {me:index,team}=p.g
  const me=s.players[index]
  const receiving=s.phase==='rally' && teamOf(s.last)!==team && (s.flight?.stroke!=='serve' || s.receive===index)
  const ready=receiving && canReach(me,s.ball)
  const soon=receiving && s.chase===index && s.flight && s.flight.duration-s.flight.time<.50
  const hint=p.g.prefs.cues && !!(ready || soon)
  const serve=s.phase==='serve'
  const center=w/2
  if (s.phase!=='point') {
    const tag=stage.project(me.x,2.16,me.z,index)
    const x=(tag.x-left)/scale,y=(tag.y-top)/scale
    const ball=stage.project(s.ball.x,s.ball.y,s.ball.z,index)
    if (y>17 && Math.hypot(ball.x-tag.x,ball.y-tag.y)>27*scale) {
      p.rect(x-14,y-13,28,20,8,lime)
      p.poly([x-5,y+6,x+5,y+6,x,y+12],lime)
      p.text('我',x,y-2,12,ink)
    }
  }
  scoreboard(p,s)
  sticks(p,s,hint)
  if (s.phase==='point') {
    const win=s.winner===team
    const yy=h*.41
    p.rect(center-117,yy-44,234,88,16,'rgba(4,24,53,.92)',win?lime:'#ffae77',1.4)
    p.text(win?'我方得分  +1':'对方得分  +1',center,yy-12,23,win?lime:'#ffb581')
    p.text((s.reason?reasonText[s.reason]:'得分')+'  ·  '+s.combo+' 拍',center,yy+19,14)
  } else if (serve || hint) {
    const message=serve ? s.serve===index?'点击右侧「发球」':teamOf(s.serve)===team?'队友发球':s.receive===index?'准备接发球':'队友接发球'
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
}
