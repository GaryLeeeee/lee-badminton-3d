import { drillBalls, drillNames, drills, levelName, levels, paceNames, targetBalls, type Drill } from '../game/training'
import { modes, summary, tabs, tips } from '../game/training-center'
import { Paint, white, ice, ink, lime, type Icon } from './paint'
import type { Action } from './layout'

const turquoise='#63f5e8', gold='#ffd65d'
const icons:Record<Drill,Icon>={clear:'clear',drop:'drop',jump:'smash',feint:'dash',dive:'feather'}
const tabIcons:Icon[]=['feather','smash','target','trophy']
const muted='#88b3d8'
const stars=(p:Paint,x:number,y:number,n:number,size=16)=>{
  for(let i=0;i<3;i++)p.icon('star',x+(i-1)*(size+3),y,size,i<n?gold:'#497198')
}

// A small court diagram drawn in the same coordinate system as the controls.
function diagram(p:Paint,x:number,y:number,target:boolean){
  const c=p.c
  c.save();c.translate(x,y)
  p.poly([-81,43,-50,-43,50,-43,81,43],'#127c81','#a2eeec',1.7)
  p.poly([-59,43,-38,-43,38,-43,59,43],undefined,'#87dcd4',1.1)
  p.poly([-58,-21,58,-21],undefined,'#87dcd4',1.2)
  p.poly([-72,20,72,20],undefined,'#87dcd4',1.2)
  p.poly([0,-43,0,-21],undefined,'#87dcd4',1.3)
  p.poly([0,20,0,43],undefined,'#87dcd4',1.3)
  p.poly([-68,-15,68,-15,68,2,-68,2],'rgba(0,28,59,.6)')
  p.poly([-68,2,-68,-15,68,-15,68,2],undefined,white,2.3)
  const tx=target?26:-27,ty=target?-32:-22
  c.save();c.translate(tx,ty);c.scale(1,.55)
  p.dot(0,0,16,'#fb6b32',white,1.5);p.dot(0,0,10,'#ef5e23','#fff496',2.4);p.dot(0,0,5,lime)
  c.restore()
  for(let i=1;i<19;i++){
    const f=i/19
    p.dot(-tx+(2*tx)*f,30+(ty-30)*f-38*4*f*(1-f),1.5,white)
  }
  p.dot(-tx,30,6,lime,white,2)
  p.icon('feather',-tx+7,-39,27,lime)
  c.restore()
}

function selector(p:Paint,action:Action,label:string,active:boolean,x:number,y:number,w:number,h:number,icon?:Icon){
  const color=active?ink:white
  p.target(action,x,y,w,h)
  p.rect(x,y,w,h,10,active?turquoise:p.g.isDown(action)?'#286099':'#103258',active?'#bafffe':'#325b82')
  if(icon)p.icon(icon,x+w/2-39,y+h/2,19,active?ink:turquoise)
  p.text(label,x+w/2+(icon?12:0),y+h/2+1,15,color)
}

export function trainingMenu(p:Paint){
  const gym=p.g.gym, {mode}=gym
  const {x,y}=p.panel(620,364,'训练场','TRAINING','back')
  const close=Math.min(x+590,p.l.panelCloseX)
  p.button('train-log','训练记录',close-144,y+11,112,36,false,'chart',14)
  modes.forEach((tab,i)=>selector(p,'train-tab-'+tab as Action,tabs[tab],mode===tab,x+20+i*147,y+59,139,39,tabIcons[i]))
  const left=x+20, top=y+111
  let title='',subtitle='',start='开始训练'
  if(mode==='free'||mode==='target'){
    const target=mode==='target'
    const gradient=p.c.createLinearGradient(left,top,left+580,top+161)
    gradient.addColorStop(0,'#174c87');gradient.addColorStop(1,target?'#15557d':'#12536c')
    p.rect(left,top,580,164,14,gradient,'#3e7ca3')
    for(let i=0;i<3;i++){
      const a=left+303+i*24
      p.poly([a,top+164,a+73,top,a+89,top,a+16,top+164],'rgba(98,218,255,.08)')
    }
    diagram(p,left+464,top+91,target)
    p.text(target?'四角打靶':'连续喂球',left+19,top+29,22,white,'left')
    p.rect(left+122,top+16,74,24,7,'#0c2f56')
    p.text(target?targetBalls+' 球':'不限球数',left+159,top+29,13,lime)
    tips[mode].forEach((line,i)=>p.text(line,left+19,top+62+i*23,15,'#e0f3ff','left',false,316))
    if(target){
      p.icon('trophy',left+30,top+129,24,gold)
      p.text('本机最高   '+gym.data.high+' 分',left+53,top+130,16,gold,'left')
    }else{
      p.text('节奏',left+19,top+131,15,ice,'left')
      paceNames.forEach((label,i)=>selector(p,`train-pace-${i}` as Action,label,i===gym.pace,left+66+i*84,top+111,77,39))
    }
    title=target?'每组四球，四个落点':'不计比赛分数'
    subtitle=target?'靶心额外奖励 50 分':'成绩只保存在本机'
    if(target)start='开始挑战'
  }else if(mode==='skill'){
    drills.forEach((skill,i)=>{
      const xx=left+i*117,active=skill===gym.skill,act=`train-skill-${skill}` as const
      p.target(act,xx,top,111,86)
      p.rect(xx,top,111,86,12,active?'#1c5484':p.g.isDown(act)?'#205680':'#0b284b',active?lime:'#2d537a',active?2:1)
      p.icon(icons[skill],xx+55.5,top+28,32,active?lime:ice)
      p.text(drillNames[skill],xx+55.5,top+62,16,active?lime:white)
      if(active)p.icon('check',xx+96,top+15,15,lime)
    })
    p.rect(left,top+96,580,68,11,'#0a2545')
    p.rect(left+14,top+111,3,38,1.5,turquoise)
    tips[gym.skill].forEach((line,i)=>p.text(line,left+28,top+119+i*23,15,i?ice:white,'left',!i))
    p.text('最佳命中',left+516,top+116,12,ice)
    p.text(gym.data.skills[drills.indexOf(gym.skill)]+' / '+drillBalls,left+516,top+141,20,lime)
    title=drillNames[gym.skill]+'  ·  '+drillBalls+' 球'
    subtitle='用指定动作把球打进界内'
  }else{
    levels.forEach((level,i)=>{
      const xx=left+(i%3)*196,yy=top+Math.floor(i/3)*84
      const active=gym.level===i, open=i<=gym.unlocked
      if(open)p.target(`train-level-${i}`,xx,yy,188,78)
      p.rect(xx,yy,188,78,12,active?'#1a5284':open?'#12335a':'#0b2647',active?lime:'#2a5074',active?2:1)
      p.text('0'+(i+1),xx+14,yy+23,18,active?lime:open?turquoise:muted,'left')
      p.text(level.title,xx+48,yy+23,16,open?white:ice,'left')
      if(open)stars(p,xx+94,yy+54,gym.data.stars[i],19)
      else{
        p.icon('lock',xx+55,yy+54,15,muted)
        p.text('未解锁',xx+102,yy+55,13,muted)
      }
      if(active)p.icon('check',xx+165,yy+23,18,lime)
    })
    title=levelName(gym.level)+'  ·  命中 '+levels[gym.level].stars.join(' / ')+' 球获 1 / 2 / 3 星'
    subtitle='每关 '+drillBalls+' 球，获得 1 星解锁下一关'
    start='开始闯关'
  }
  p.text(title,x+24,y+306,16,white,'left',true,337)
  p.text(subtitle,x+24,y+330,13,ice,'left',false,337)
  p.button('train-start',start,x+377,y+291,223,50,true,'play',19)
}

function metrics(p:Paint,lines:string[][],x:number,y:number,w:number){
  p.rect(x,y,w,120,13,'#092545')
  lines.forEach(([label,value],i)=>{
    const xx=x+(i%3+.5)*w/3, yy=y+Math.floor(i/3)*59
    if(i%3)p.rect(xx-w/6,yy+14,1,34,0,'#274c70')
    p.text(label,xx,yy+18,13,ice)
    p.text(value,xx,yy+43,20,i===2||i===3?lime:white,'center',true,w/3-10)
  })
}

export function trainingLog(p:Paint){
  const gym=p.g.gym, d=gym.data
  if(gym.clearing){
    const {x,y}=p.panel(429,185,'清空训练记录','','train-cancel')
    p.text('本机训练统计和关卡进度将清空，比赛战绩保留。',x+214,y+79,15,ice)
    p.button('train-cancel','取消',x+21,y+118,175,43)
    p.button('train-confirm','确认清空',x+208,y+118,200,43)
    return
  }
  const {x,y}=p.panel(540,362,'训练记录',gym.persistent?'仅本机':'存储不可用','back')
  metrics(p,gym.totals,x+20,y+56,500)
  p.text('专项最佳',x+22,y+201,15,white,'left')
  p.icon('star',x+410,y+201,16,gold)
  p.text('闯关 '+gym.totalStars+' / '+levels.length*3,x+519,y+202,14,gold,'right')
  for(let i=0;i<drills.length;i++){
    const cx=x+70+i*100
    p.text(drillNames[drills[i]],cx,y+231,14,ice)
    p.text(d.skills[i]+' / '+drillBalls,cx,y+254,16)
  }
  p.text('完美击球率按触球次数计算，不含扑救。',x+270,y+281,12,ice)
  if(d.balls)p.button('train-clear','清空记录',x+20,y+300,165,42,false,undefined,15)
  p.button('back','返回训练场',x+(d.balls?198:120),y+300,d.balls?322:300,42,true,'back')
}

export function trainingResults(p:Paint){
  const t=p.g.training!, gym=p.g.gym, s=t.stats, mode=t.course.mode
  const stage=mode==='stage', {headline,note,next,metrics:lines}=summary(t)
  const {x,y}=p.panel(520,361,'训练结算',t.title)
  const mid=x+260
  if(stage){
    p.text(headline,mid-56,y+83,23,white)
    stars(p,mid+62,y+80,t.stars,30)
  }else{
    p.text(headline,mid,y+83,28,lime)
    if(gym.improved)p.text('新纪录',mid+167,y+83,14,gold)
  }
  p.text(note,mid,y+117,14,ice)
  metrics(p,lines,x+20,y+140,480)
  p.text(!s.attempts?'还没有完成喂球':gym.persistent?'已保存在本机  ·  不计入比赛战绩':'本机存储不可用，本次成绩仅当前可见',mid,y+279,13,ice)
  p.button('training','训练场',x+20,y+299,135,42,false,'back',15)
  p.button('train-retry','再练一次',x+165,y+299,160,42,!next,'restart',15)
  p.button(next?'train-next':'home',next?'下一关':'返回首页',x+335,y+299,165,42,next,next?'next':'home',15)
}
