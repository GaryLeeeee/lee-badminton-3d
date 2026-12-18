import { venues } from '../game/model'
import { BOT_PLAYER, HISTORY_SIZE, summarize, winRate, type ResultLine } from '../game/records'
import { PAGE_SIZE, type PlayerBook } from './book'
import type { Action } from './layout'
import { clock } from './menus'
import { white, ice, lime, tau, type Paint } from './paint'

const blue='#78dafe', orange='#ffb785', dim='#0a2444'
const pad=(n:number)=>String(n).padStart(2,'0')
function when(at:number,full=false){
  const d=new Date(at)
  return (full?d.getFullYear()+'/':'')+pad(d.getMonth()+1)+'/'+pad(d.getDate())+'  '+pad(d.getHours())+':'+pad(d.getMinutes())
}
const player=(b:PlayerBook,i:number)=>i===BOT_PLAYER?'机器人':b.board[i]?.name??'未公开'
const opponents=(b:PlayerBook,line:ResultLine)=>b.local?'机器人练习':line.opponents.map(i=>player(b,i)).join(' / ')

function tabs(p:Paint,x:number,y:number,items:[Action,string][],active:Action,w=600,h=40){
  p.rect(x,y,w,h,12,dim,'#2b537c')
  const width=w/items.length
  items.forEach(([id,label],i)=>{
    const xx=x+i*width,selected=active===id
    p.target(id,xx,y,width,h)
    if(selected||p.g.isDown(id))p.rect(xx+3,y+3,width-6,h-6,9,selected?'#206ac0':'#224e76',selected?'#68caff':undefined)
    p.text(label,xx+width/2,y+h/2+1,15,selected?white:ice)
  })
}
function alias(p:Paint,x:number,y:number){
  const b=p.g.book
  const name=b.data?.profile?.name??b.name
  if(b.canEdit)p.target('edit-profile',x,y,254,42)
  p.rect(x,y,254,42,11,p.g.isDown('edit-profile')?'#235785':'#163d63','#4878a0')
  p.icon('single',x+19,y+21,20,blue)
  p.text(name||'匿名球友',x+37,y+22,16,white,'left',true,139)
  if(b.canEdit){
    p.icon('edit',x+196,y+21,17,lime)
    p.text('修改',x+223,y+22,13,lime)
  }
}
function consent(p:Paint,x:number,y:number){
  const b=p.g.book
  p.rect(x,y+61,600,132,15,'#14497a','#376a96')
  for(let i=0;i<4;i++)p.poly([x+490+22*i,y+62,x+427+22*i,y+192],undefined,'#215883',9)
  p.dot(x+523,y+127,48,'#0e345c','#2e6c99',3)
  p.icon('trophy',x+523,y+127,52,lime)
  p.text('开启好友房战绩',x+20,y+90,22,white,'left')
  p.text('从下一局起，保存玩家标识、战绩昵称和最近 '+HISTORY_SIZE+' 场记录',x+20,y+123,14,ice,'left',false)
  p.text('参加排位时另存积分和赛果，均可在资料管理中删除',x+20,y+150,14,ice,'left',false)
  p.text('战绩昵称',x+4,y+228,15,white,'left')
  alias(p,x+81,y+206)
  p.text('独立于房间昵称，可留空',x+353,y+228,14,ice,'left',false)
  if(b.social.warning){
    p.button('wx-clear','重试移除微信榜数据',x+150,y+255,300,38,false,'restart',15)
  }else p.text(b.notice||'上球友榜后，与同场上榜的球友互见昵称和战绩。微信好友榜单独开启。',x+300,y+274,14,b.notice?orange:ice)
  p.button('private','仅自己可见',x,y+300,245,47,false,'single',17)
  p.button('publish','开启并上球友榜',x+257,y+300,343,47,true,'trophy',17)
}

function overview(p:Paint,x:number,y:number){
  const b=p.g.book,s=summarize(b.history)
  const grad=p.c.createLinearGradient(x,y,x+257,y+166)
  grad.addColorStop(0,'#146acd');grad.addColorStop(1,'#0f407a')
  p.rect(x,y+110,262,170,16,grad,'#498cd0')
  p.text(b.local?'单机练习':b.data?.profile?.name||'匿名球友',x+18,y+135,17,white,'left',true,160)
  p.text('近 '+s.games+' 场',x+242,y+135,14,ice,'right')
  const cx=x+72,cy=y+211
  p.dot(cx,cy,47,undefined,'#3972a7',8)
  if(s.wins)p.dot(cx,cy,47,undefined,lime,8,-tau/4,tau*(s.wins/s.games-.25))
  p.text(winRate(s.wins,s.games),cx,cy-6,24,white)
  p.text('胜率',cx,cy+18,12,ice)
  p.text(s.wins+' 胜',x+146,y+177,21,lime,'left')
  p.text(s.losses+' 负',x+146,y+211,19,white,'left')
  p.text('当前连胜  '+s.streak,x+146,y+248,15,ice,'left')
  const metrics:[string,number,string][]=[
    ['最快球速',s.speed,'km/h'],['最长回合',s.best,'拍'],['个人杀球',s.smashes,'次'],['个人击球',s.hits,'次']
  ]
  metrics.forEach(([label,value,unit],i)=>{
    const xx=x+274+i%2*168,yy=y+110+Math.floor(i/2)*90
    p.rect(xx,yy,158,80,13,dim,'#30537b')
    p.text(label,xx+15,yy+21,14,ice,'left')
    p.icon((['dash','clear','smash','feather'] as const)[i],xx+135,yy+21,17,blue)
    p.text(value,xx+15,yy+54,26,white,'left',true,88)
    p.text(unit,xx+141,yy+56,14,ice,'right',false)
  })
  if(!s.games){
    p.icon('feather',x+121,y+322,21,lime)
    p.text(b.local?'完成一场单机比赛，就能在这里看到战绩':'下一场好友对战正常完赛后，就能看到战绩',x+319,y+323,16,ice)
    return
  }
  p.text('近期表现',x+1,y+323,15,white,'left')
  const recent=b.history.slice(0,8).reverse()
  recent.forEach((r,i)=>{
    const won=r.mine>r.theirs,xx=x+83+i*38
    p.target(`match-${recent.length-1-i}`,xx-2,y+303,37,42)
    p.rect(xx,y+308,31,31,8,won?'#184d56':'#503749')
    p.text(won?'胜':'负',xx+15.5,y+324,15,won?lime:orange)
  })
  p.button('history','查看记录',x+452,y+301,148,43,false,'next',15)
}

function pager(p:Paint,x:number,y:number,caption:string){
  const b=p.g.book
  p.text(caption,x+2,y+337,13,ice,'left',false,337)
  if(b.length<=PAGE_SIZE)return
  const current=1+Math.floor(b.offset/PAGE_SIZE),pages=Math.ceil(b.length/PAGE_SIZE)
  if(current>1)p.button('newer','上一页',x+354,y+318,86,36,false,undefined,14)
  p.text(current+' / '+pages,x+477,y+337,14,ice)
  if(current<pages)p.button('older','下一页',x+514,y+318,86,36,false,undefined,14)
}

function rows(p:Paint,x:number,y:number,lines:ResultLine[],compact:boolean){
  const b=p.g.book
  const dy=compact?33:43
  if(!lines.length){
    p.text(compact?'还没有相关记录':'暂无比赛记录',x+300,y+76,17,ice)
    return
  }
  lines.slice(b.offset,b.offset+PAGE_SIZE).forEach((r,i)=>{
    const act=`match-${b.offset+i}` as const
    const top=y+i*dy,cy=top+(dy-4)/2,won=r.mine>r.theirs
    p.target(act,x,top-2,600,dy)
    p.rect(x,top,600,dy-4,9,p.g.isDown(act)?'#225888':i%2?'#102f52':'#133961')
    p.text(won?'胜':'负',x+23,cy+1,15,won?lime:orange)
    p.text(r.mine+' ∶ '+r.theirs,x+83,cy+1,18,white)
    p.text((r.doubles?'双打':'单打')+' · '+r.target+' 分',x+138,cy+1,14,ice,'left')
    p.text(opponents(b,r),x+236,cy+1,14,white,'left',true,195)
    p.text(when(r.at),x+553,cy+1,13,ice,'right',false)
    p.icon('next',x+580,cy,18,blue)
  })
}

function detail(p:Paint,x:number,y:number,r:ResultLine){
  const b=p.g.book,won=r.mine>r.theirs
  p.button('detail-back','返回',x,y+108,94,38,false,'back',15)
  p.text(venues[r.venue]+'    '+(r.doubles?'双打':'单打')+' · '+r.target+' 分制',x+114,y+128,15,white,'left')
  p.text(when(r.at,true),x+600,y+128,14,ice,'right')
  p.rect(x,y+159,600,103,15,dim,'#315980')
  p.text('我方',x+106,y+191,15,blue)
  p.text(r.partner===undefined?'我':'我  /  '+player(b,r.partner),x+106,y+227,16,white,'center',true,183)
  p.text(won?'胜利':'失利',x+300,y+184,15,won?lime:orange)
  p.text(r.mine+' ∶ '+r.theirs,x+300,y+224,36,white)
  p.text('对方',x+493,y+191,15,orange)
  p.text(opponents(b,r),x+493,y+227,16,white,'center',true,186)
  const metrics=[['用时',clock(r.seconds)],['最长回合',r.best+' 拍'],['个人击球',r.hits+' 次'],
    ['个人杀球',r.smashes+' 次'],['个人最快',r.speed+' km/h']]
  metrics.forEach(([label,value],i)=>{
    const cx=x+60+120*i
    p.text(label,cx,y+291,14,ice)
    p.text(value,cx,y+325,18,white)
  })
}

function ranking(p:Paint,x:number,y:number){
  const b=p.g.book,duel=b.duel
  if(duel&&b.rival!==undefined){
    const name=b.board[b.rival].name
    p.button('detail-back','球友榜',x,y+106,102,37,false,'back',14)
    p.text(name,x+123,y+126,17,lime,'left',true,213)
    const s=b.paired?duel.paired:duel.against
    p.text('我方胜率  '+winRate(s.wins,s.games),x+596,y+126,15,ice,'right')
    tabs(p,x,y+147,[['vs','交手   '+duel.against.wins+' 胜  '+duel.against.losses+' 负'],
      ['paired','搭档   '+duel.paired.wins+' 胜  '+duel.paired.losses+' 负']],b.paired?'paired':'vs',600,35)
    rows(p,x,y+187,b.lines,true)
    pager(p,x,y,'仅统计双方都保留的共同对局')
    return
  }
  if(!b.data?.profile?.listed){
    p.icon('trophy',x+300,y+145,44,lime)
    p.text('加入球友榜',x+300,y+191,22)
    p.text('与同场上榜的球友互见战绩昵称、胜场、场次和胜率',x+300,y+229,15,ice)
    p.text('可查看交手与搭档记录，也可随时退出',x+300,y+254,14,ice)
    p.button('list-toggle','加入球友榜',x+175,y+286,250,48,true,'trophy',17)
    return
  }
  const me=b.board.findIndex(p=>p.self)
  p.text('同场球友  ·  按近 '+HISTORY_SIZE+' 场胜场排序',x+2,y+121,14,ice,'left')
  p.text(me<0?'完赛后上榜':'我的名次  '+(me+1)+' / '+b.board.length,x+598,y+121,14,lime,'right')
  if(!b.board.length)p.text('和球友完成一局对战后，再来看看吧',x+300,y+217,17,ice)
  b.board.slice(b.offset,b.offset+PAGE_SIZE).forEach(({name,games,wins,self},i)=>{
    const rank=b.offset+i,act=`peer-${rank}` as const
    const top=y+140+i*43,cy=top+20
    if(!self)p.target(act,x,top-2,600,43)
    p.rect(x,top,600,39,9,self?'#184e5c':p.g.isDown(act)?'#225888':'#133961',self?'#61b9a4':undefined)
    if(!rank)p.icon('trophy',x+27,cy,20,lime)
    else p.text(rank+1,x+27,cy,16,ice)
    p.text((self?'我 · ':'')+name,x+60,cy+1,16,self?lime:white,'left',true,213)
    p.text(games+' 场',x+304,cy,15,ice)
    p.text(wins+' 胜',x+390,cy,16,lime)
    p.text(winRate(wins,games),x+477,cy,15)
    if(!self){p.text('交手',x+549,cy,14,blue);p.icon('next',x+580,cy,17,blue)}
  })
  pager(p,x,y,'同胜场时场次少者优先，点球友看交手记录')
}

function wechat(p:Paint,x:number,y:number){
  const b=p.g.book,{social}=b,enabled=b.data?.profile?.wechat
  if(social.state==='showing'&&social.canvas){
    p.text(social.warning||'与同玩微信好友分享近 '+HISTORY_SIZE+' 场的场次、胜场和胜率',x+1,y+115,14,social.warning?orange:ice,'left')
    const info=social.warning?(enabled?'待同步':'待移除'):enabled?(b.history.length?'已上榜':'完赛后上榜'):'仅查看'
    p.text(info,x+599,y+115,14,social.warning?orange:lime,'right')
    p.social={canvas:social.canvas,x,y:y+132,w:600,h:176}
    p.button('wx-list',enabled?'退出微信榜':'同步并上榜',x,y+316,181,38,!enabled,'trophy',15)
    if(social.warning&&!enabled)p.button('wx-clear','重试移除',x+195,y+316,116,38,false,'restart',14)
    else p.button('wx-view','刷新',x+195,y+316,116,38,false,'restart',15)
    p.button('wx-prev','上一页',x+345,y+316,121,38,false,'back',14)
    p.button('wx-next','下一页',x+479,y+316,121,38,false,'next',14)
    return
  }
  const denied=social.state==='denied'
  p.icon('double',x+300,y+148,42,lime)
  p.text(!social.available?'请在微信小游戏中查看':denied?'暂未获得微信好友权限':'微信好友榜',x+300,y+192,21)
  p.text('授权后可查看同玩且已上榜的微信好友，好友信息只在微信内展示',x+300,y+230,15,ice)
  p.text(social.state==='error'?'读取失败，请重试':enabled?'已选择分享个人场次和胜场，可在资料管理中退出':'查看不会自动上榜，分享场次和胜场需另行开启',
    x+300,y+255,14,ice)
  if(!social.available)return
  if(social.state==='asking')p.text('正在打开…',x+300,y+307,17,lime)
  else p.button(denied?'wx-settings':'wx-view',denied?'打开微信设置':'授权查看',x+175,y+286,250,48,true,'double',17)
}

function manage(p:Paint,x:number,y:number){
  const b=p.g.book,profile=b.data?.profile
  if(b.local){
    p.icon('feather',x+300,y+149,44,lime)
    p.text('已记录 '+b.history.length+' 场单机练习',x+300,y+200,21)
    p.text(b.notice||(b.practice.persistent?'只在本机保留最近 '+HISTORY_SIZE+' 场，不上传也不上榜':'本机存储不可用，记录可能无法保留'),
      x+300,y+244,15,b.practice.persistent?ice:orange)
  }else if(profile){
    p.text('战绩昵称',x+4,y+133,16,white,'left')
    alias(p,x+345,y+111)
    p.text('球友榜',x+4,y+182,16,white,'left')
    p.text('上榜球友互见昵称和战绩',x+101,y+182,14,ice,'left',false)
    p.button('list-toggle',profile.listed?'退出球友榜':'加入球友榜',x+423,y+162,176,39,false,'trophy',15)
    p.text('微信好友榜',x+4,y+231,16,white,'left')
    p.text(profile.wechat?'已选择同步场次和胜场':'单独授权，按需分享',x+101,y+231,14,ice,'left',false)
    p.button(profile.wechat?'wx-list':b.social.warning?'wx-clear':'wechat',
      profile.wechat?'退出微信榜':b.social.warning?'重试移除':'查看微信榜',x+423,y+211,176,39,false,'double',15)
    p.text(b.notice||b.social.warning||'按玩家保留最近 '+HISTORY_SIZE+' 场。删除后，球友仍可看到自己的比分。',x+300,y+279,14,
      b.notice||b.social.warning?orange:ice)
  }
  p.button('erase-data',b.local?'清空练习记录':'删除资料和战绩',x+173,y+301,254,43,false,'close',16)
}

function erase(p:Paint,x:number,y:number){
  const b=p.g.book
  p.icon('close',x+300,y+105,46,orange)
  p.text(b.local?'清空本机练习记录？':'删除资料、好友房战绩和排位积分？',x+300,y+157,22)
  p.text(b.local?'只清除本机单机战绩，不影响好友对战。':'将停止记录并退出榜单，球友的比分会保留，你的名字会隐藏。',x+300,y+204,15,ice)
  p.text('此操作无法撤销',x+300,y+235,15,orange)
  p.button('cancel-erase','取消',x+46,y+285,247,49,true)
  p.button('confirm-erase',b.local?'确认清空':'确认删除',x+307,y+285,247,49)
}

export function records(p:Paint){
  const b=p.g.book
  const caption=b.local?'仅本机':b.mode==='memory'?'临时记录 · 重启清空':b.mode==='mysql'?'云端记录':''
  const panel=p.panel(640,370,'我的战绩',caption,b.writing?undefined:'back')
  const x=panel.x+20,y=panel.y
  if(b.confirm){erase(p,x,y);return}
  const right=Math.min(x+557,p.l.panelCloseX-32)
  if(!b.writing)tabs(p,right-208,y+10,[['cloud','好友对战'],['practice','单机练习']],b.local?'practice':'cloud',208,38)
  if(b.busy){
    p.icon('feather',x+300,y+166,46,lime)
    p.text('正在同步战绩…',x+300,y+222,19,ice)
  }else if(b.error){
    p.icon('feather',x+300,y+139,43,blue)
    p.text(b.error,x+300,y+194,20)
    p.text('不影响单机练习和已有的好友对战',x+300,y+233,15,ice)
    p.button('retry','重新读取',x+177,y+279,246,47,true,'restart')
  }else if(!b.local&&!b.data?.profile)consent(p,x,y)
  else{
    const items:[Action,string][]=[['overview','战绩概览'],['history','比赛记录']]
    if(!b.local)items.push(['ranking','球友榜'],['wechat','微信好友榜'])
    items.push(['manage',b.local?'记录管理':'资料管理'])
    tabs(p,x,y+56,items,b.tab)
    if(b.detail)detail(p,x,y,b.detail)
    else if(b.tab==='history'){
      p.text('最近 '+b.history.length+' 场',x+2,y+121,14,ice,'left')
      p.text('比赛时间',x+553,y+121,14,ice,'right')
      p.text('对手',x+236,y+121,14,ice,'left')
      rows(p,x,y+140,b.history,false)
      pager(p,x,y,'点选一场比赛，查看比分与个人表现')
    }else if(b.tab==='ranking')ranking(p,x,y)
    else if(b.tab==='wechat')wechat(p,x,y)
    else if(b.tab==='manage')manage(p,x,y)
    else overview(p,x,y)
  }
}
