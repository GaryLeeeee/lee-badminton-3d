import { CONFIRM_MS, QUEUE_MS, QUIT_PENALTY, RANK_HISTORY, REPEAT_LIMIT, REPEAT_MINUTES, START_POINTS, TIER_STEP, tiers, deltaText, tier, arenaTarget, type ArenaMode, type Rating } from '../game/arena'
import { clientVersion } from './announcements'
import { ice, ink, lime, tau, white, type Paint } from './paint'

const accents=['#ffb77c','#d6e9ff','#ffdc5b','#4ee9d1','#6fc7ff','#e2abff']
const cyan='#78e7ff'
const modeName=(mode:ArenaMode)=>mode==='ranked'?'排位赛':'快速匹配'

function badge(p:Paint,x:number,y:number,color:string){
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const yy=y-17+i*10, xx=x+side*(47-i*5)
      p.poly([x+side*14,yy+4,xx,yy,xx-side*8,yy+9,x+side*14,yy+12],color)
    }
  }
  const shield=(r:number)=>[x,y-r,x+r*.84,y-r*.59,x+r*.73,y+r*.44,x,y+r,x-r*.73,y+r*.44,x-r*.84,y-r*.59]
  p.poly(shield(35),color)
  p.poly(shield(31),ink)
  p.poly(shield(26),'#204470',color,1)
  p.icon('trophy',x,y-2,28,color)
}

function ratingCard(p:Paint,x:number,y:number,r:Rating){
  const {name,index,next,goal}=tier(r.points), color=accents[index]
  badge(p,x+60,y+52,color)
  p.text(name,x+117,y+30,22,color,'left')
  p.text(r.points+' 分',x+340,y+30,22,white,'right')
  p.rect(x+117,y+51,223,6,3,'#355579')
  const fill=next?Math.max(0,Math.min(1,1-(goal-r.points)/TIER_STEP)):1
  if(fill)p.rect(x+117,y+51,223*fill,6,3,color)
  p.text(next?'距'+next+'还差 '+(goal-r.points)+' 分':'已达最高段位',x+117,y+75,14,ice,'left')
  p.rect(x+15,y+101,330,1,0,'#2c4c6d')
  p.text(r.games+' 场  ·  '+r.wins+' 胜',x+18,y+124,14,white,'left',true,113)
  const recent=r.recent.slice(0,5)
  if(recent.length){
    p.text('近期',x+142,y+124,12,ice)
    recent.forEach((v,i)=>p.text(deltaText(v.delta),x+182+i*36,y+124,14,v.delta>0?lime:v.delta<0?'#ffac85':ice))
  }else p.text('首场排位等你挑战',x+340,y+124,14,ice,'right')
}

function queue(p:Paint){
  const {net,arena:a}=p.g, q=net.queue, offer=q?.offer, ready=q?.accepted
  const {x,y,w}=p.panel(482,350,modeName(a.mode),(a.doubles?'双打  2V2':'单打  1V1'))
  const mid=x+w/2, cy=y+119
  const limit=(offer?CONFIRM_MS:QUEUE_MS)/1000
  p.dot(mid,cy,57,'#0a274a','#32567c',6)
  p.dot(mid,cy,57,undefined,offer?lime:cyan,6,-tau/4,tau*((q?.seconds??limit)/limit-.25))
  if(q){
    p.text(q.seconds,mid,cy-5,43,white)
    p.text(offer?'确认倒计时':'剩余秒数',mid,cy+26,12,ice)
  }else p.icon('feather',mid,cy,57,lime)
  const caption=!q?'正在连接':!offer?'正在寻找球友':ready?'等待其他球友确认':'匹配成功'
  p.text(caption,mid,y+206,22,offer?lime:white)
  const cap=a.doubles?4:2
  const found=offer?q?.ready:q?.players
  p.text(q?(offer?'已确认 ':'已找到 ')+found+' / '+cap+' 人':'正在接入对战服务',mid,y+237,15,ice)
  p.text(offer?(a.mode==='ranked'?'全员确认后开赛，退赛或掉线超时扣 '+QUIT_PENALTY+' 分':'全员确认后倒数 3 秒开赛'):net.requeued?'有球友未确认，已按原排队时间继续匹配':'匹配期间请留在此页，随时可以取消',mid,y+260,13,ice)
  if(offer&&!ready){
    p.button('cancel-match','取消匹配',x+24,y+282,160,46)
    p.button('confirm-match','确认参赛',x+196,y+282,262,46,true,'check',19)
  }else p.button('cancel-match','取消匹配',mid-125,y+282,250,46)
}

function rules(p:Paint){
  const {x,y}=p.panel(593,366,'排位规则','RANKED','arena-rules')
  p.rect(x+22,y+57,549,90,13,'#0a2849','#31577b')
  tiers.forEach((name,i)=>{
    const cx=x+68+i*91
    if(i)p.rect(cx-46,y+77,1,51,0,'#294e75')
    p.text(name,cx,y+85,18,accents[i])
    p.text(i?START_POINTS+i*TIER_STEP+'+':'初始段位',cx,y+120,14,ice)
  })
  const items=[
    ['积分','初始 '+START_POINTS+' 分，胜加负减。对手越强，赢球加分越多。'],
    ['双打','按双方平均分计分，单打和双打各有独立积分。'],
    ['退赛','断线保位 45 秒。超时或中退扣 '+QUIT_PENALTY+' 分，其他人不计分。'],
    ['交手','同一组玩家 '+REPEAT_MINUTES+' 分钟内仅前 '+REPEAT_LIMIT+' 场正常完赛计分。'],
    ['隐私','保存个人积分和近 '+RANK_HISTORY+' 场积分变动，匹配时使用匿名。']
  ]
  items.forEach(([label,line],i)=>{
    p.text(label,x+40,y+171+i*27,15,cyan,'left')
    p.text(line,x+98,y+171+i*27,15,white,'left',false,464)
  })
  p.button('arena-rules','知道了',x+170,y+303,253,43,true,'check')
}

export function arena(p:Paint){
  const {arena:a,net,available}=p.g
  if(net.status!=='idle')return queue(p)
  if(a.rules)return rules(p)
  const {x,y}=p.panel(608,360,'在线匹配','V'+clientVersion,'back')
  p.button('arena-rules','排位规则',Math.min(x+426,p.l.panelCloseX-162),y+11,116,37,false,'help',14)
  const left=x+22, top=y+61, right=x+226
  for(const [i,mode] of (['quick','ranked'] as const).entries()){
    const yy=top+i*107, on=a.mode===mode
    const grad=p.c.createLinearGradient(left,yy,left+189,yy+96)
    grad.addColorStop(0,on?'#1673c4':'#193c62');grad.addColorStop(1,on?'#0b448a':'#102d50')
    p.target(mode,left,yy,189,96)
    p.rect(left,yy,189,96,14,grad,on?cyan:'#395d80',on?2:1)
    if(on)p.rect(left+1,yy+25,4,46,2,lime)
    p.icon(i?'trophy':'dash',left+30,yy+34,25,on?lime:ice)
    p.text(modeName(mode),left+53,yy+35,20,on?white:ice,'left')
    p.text(arenaTarget(mode)+' 分制  ·  '+(mode==='ranked'?'争夺段位':'轻松热身'),left+19,yy+69,14,ice,'left')
    if(on)p.icon('check',left+166,yy+33,18,lime)
  }
  for(let i=0;i<2;i++){
    const xx=right+i*185, on=Number(a.doubles)===i
    p.target(i?'doubles':'singles',xx,top,175,44)
    p.rect(xx,top,175,44,11,on?'#e9f8ff':'#112f51',on?white:'#3f688e')
    p.icon(i?'double':'single',xx+37,top+22,20,on?ink:ice)
    p.text(i?'双打  2V2':'单打  1V1',xx+103,top+23,17,on?ink:ice)
  }
  const yy=top+56, mid=right+180
  const ranked=a.mode==='ranked'
  p.rect(right,yy,360,147,14,'#0a2849','#2d5276')
  if(!ranked){
    // A miniature perspective court with a shuttle just clearing the net.
    const cx=right+83, cy=yy+76
    p.poly([cx-37,cy-46,cx+37,cy-46,cx+59,cy+43,cx-59,cy+43],'#0b936f','#8ceddd',1.5)
    for(const h of [-27,0,21]){
      const w=48+h*.25
      p.poly([cx-w,cy+h,cx+w,cy+h],undefined,'#a0ecce',1.4)
    }
    for(const side of [-1,1])p.poly([cx,cy+side*22,cx,cy+side*43],undefined,'#b6eddd',1.2)
    p.poly([cx-51,cy-15,cx+51,cy-15,cx+49,cy,cx-49,cy],'#0e455c')
    p.poly([cx-51,cy-15,cx+51,cy-15],undefined,white,2.5)
    p.dot(cx-24,cy+27,7,'#57c3ff',white,2)
    p.dot(cx+18,cy-34,6,'#ff8035',white,2)
    p.icon('feather',cx-9,cy-17,34,lime)
    p.text('真人对战',right+165,yy+41,20,white,'left')
    p.text('随机球场，匿名出场',right+165,yy+79,15,ice,'left')
    p.text('不计积分和好友战绩',right+165,yy+108,15,ice,'left')
  }else if(a.rating)ratingCard(p,right,yy,a.rating)
  else{
    badge(p,mid,yy+45,'#92c0e6')
    p.text(a.busy?'正在读取积分':a.error||'需先开启云端战绩',mid,yy+98,17,white,'center',true,330)
    p.text(a.error?'可先体验快速匹配':'支持仅自己可见，无需上榜',mid,yy+125,14,ice)
  }
  const hint=net.notice||(!available?'联机服务尚未配置，可先体验单机':ranked?'单打、双打独立计分  ·  退赛或掉线超时扣 '+QUIT_PENALTY+' 分':'仅匹配真人  ·  最多等待 60 秒')
  p.text(hint,x+304,y+285,14,net.notice?'#ffbd83':ice,'center',true,560)
  p.button('back','返回首页',left,y+302,189,40,false,'back',16)
  if(!available||a.busy){
    p.rect(right,y+302,360,40,12,'#19385a')
    p.text(a.busy?'读取中…':'服务未配置',mid,y+322,16,ice)
  }else if(ranked&&a.error)p.button('refresh-rank','重新读取',right,y+302,360,40,true,'restart')
  else if(ranked&&!a.card)p.button('records','去开启战绩',right,y+302,360,40,true,'next')
  else p.button('seek','开始匹配',right,y+302,360,40,true,'play',18)
}
