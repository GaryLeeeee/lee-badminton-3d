import { tier, deltaText } from '../game/arena'
import { botNames, skills, venues, other, type State } from '../game/model'
import { Paint, white, ink, lime, ice, glass, type Icon } from './paint'
import type { Action } from './layout'
import { announcement } from './announcements'

export function clock(seconds: number) {
  const pad = (n: number) => ('0' + Math.floor(n)).slice(-2)
  return pad(seconds / 60) + ':' + pad(seconds % 60)
}

export function home(p: Paint) {
  const {c, l, g} = p
  const {rules, bots, sound} = g.prefs
  const {w, h, full} = l
  const x = Math.max(22, w * .055), y = (h - 390) / 2
  const width = Math.min(334, w * .405)
  const shade = c.createLinearGradient(full.x, 0, full.w * (rules.doubles?.54:.615), h * .23)
  shade.addColorStop(0,'rgba(3,21,57,.98)'); shade.addColorStop(.42,'rgba(4,35,83,.92)')
  shade.addColorStop(.70,'rgba(4,40,91,.72)'); shade.addColorStop(1,'rgba(4,44,91,0)')
  p.rect(full.x,full.y,full.w,full.h,0,shade)
  p.poly([full.x,full.y,w*.46,full.y,w*.33,h+80,full.x,h+80],'rgba(30,91,159,.14)')
  for (let i=0;i<14;i++) for (let j=0;j<5;j++)
    p.dot(x+width-71+i*7-j*1.6,y+61+j*6,1.18,'rgba(117,216,255,.22)')
  const brand = y+36
  const logo=width/354
  c.save();c.translate(x,brand);c.scale(logo,logo)
  p.icon('feather',12,0,29,lime)
  c.translate(29,0); c.transform?.(1,0,-.17,1,0,0)
  p.text('FEATHER',0,-6,12,white,'left',true,57);p.text('RUSH',0,7,14,lime,'left')
  c.restore()
  p.round('sound',sound?'sound':'muted',x+width-17,brand,16,'rgba(8,30,62,.46)')
  const chipW=(width-50-90*logo)/3
  for (const [i,action] of (['announcements','records','wardrobe'] as const).entries()) {
    const left=x+90*logo+i*(chipW+5), cx=left+chipW/2
    p.target(action,left,brand-21,chipW,42)
    p.rect(left,brand-17,chipW,34,17,g.isDown(action)?'#24568c':glass,'#5488b4')
    p.icon((['megaphone','trophy','shirt'] as const)[i],cx-15,brand,16,lime)
    p.text(['公告','战绩','装扮'][i],cx+10,brand+1,14)
    if(!i&&g.announcementUnread)p.dot(left+chipW-5,brand-13,4.5,'#ff784f',ink,1.5)
  }
  // Hand-set, slanted title with two sports stripes.
  c.save(); c.translate(x+width*.5,y+105); c.transform?.(1,0,-.15,1,0,0)
  const font = width*.238
  for (let i=0;i<4;i++) {
    const a = (i-1.5)*font*1.02, title = '飞羽对决'[i]
    p.text(title,a,4,font,'#042348')
    p.text(title,a,0,font,i<2?white:lime)
  }
  p.poly([-width*.48,42,-width*.48,37,width*.34,37,width*.06,40],lime)
  p.poly([width*.37,37,width*.49,37,width*.48,40,width*.35,40],white)
  c.restore()
  const modeW=(width-10)/2
  for (let i=0;i<2;i++) {
    const active=Number(rules.doubles)===i, xx=x+i*(modeW+10), yy=y+157
    const action=i?'doubles':'singles'
    p.target(action,xx,yy,modeW,48)
    p.rect(xx,yy,modeW,48,12,active?'#f3fbff':g.isDown(action)?'#2b629b':'rgba(7,31,66,.78)',
      active?white:'#6c94bd',1.2)
    const fg=active?ink:white
    p.icon(i?'double':'single',xx+modeW*.19,yy+25,21,fg)
    p.text(i?'双打':'单打',xx+modeW*.49,yy+26,19,fg)
    p.text(i?'2V2':'1V1',xx+modeW*.80,yy+27,12,active?'#1a69af':'#a4d5ff')
    if (active) p.rect(xx+modeW/2-16,yy+42,32,3,2,'#1674cf')
  }
  const startW=Math.round(width*.61),trainX=x+startW+10,trainW=width-startW-10
  p.button('play','开始比赛',x,y+215,startW,51,true,'play',21)
  const press=g.isDown('training')?2:0
  p.target('training',trainX,y+215,trainW,51)
  p.rect(trainX,y+218,trainW,51,14,'#12768a')
  p.rect(trainX,y+215+press,trainW,51,14,press?'#31c7ce':'#54edf0','#acffff')
  p.icon('target',trainX+trainW/2-32,y+240+press,22,ink)
  p.text('训练场',trainX+trainW/2+12,y+241+press,17,ink)
  const cy=y+300
  for(const action of ['friends','arena'] as const){
    const ranked=action==='arena', xx=ranked?x+modeW+10:x
    p.target(action,xx,cy-22,modeW,44)
    p.rect(xx,cy-22,modeW,44,12,g.isDown(action)?'#1050a0':ranked?'#095579':'#1264bb',ranked?'#42dabf':'#70ceff',1.2)
    p.icon(ranked?'trophy':'double',xx+modeW/2-42,cy,20,ranked?lime:white)
    p.text(ranked?'在线匹配':'好友对战',xx+modeW/2+12,cy+1,17)
  }
  p.button('settings','对战设置',x,y+331,modeW,39,false,'settings',15)
  p.button('help','操作指南',x+modeW+10,y+331,modeW,39,false,'help',15)
  const botInfo = rules.doubles && (bots[1]!==bots[2] || bots[1]!==bots[3]) ? '自定义阵容' : skills[bots[1]]+'机器人'
  p.text(g.temporaryOutfit?'存储不可用，装扮仅本次有效':'单机   ·   '+botInfo+'   ·   '+rules.target+' 分制',x+width/2,y+382,12,ice)
  const venue = Math.min(w-113,w*.733)
  p.rect(venue-106,h-58,212,44,22,glass,'rgba(190,226,255,.62)')
  p.target('prev',venue-106,h-60,53,48);p.target('next',venue+53,h-60,53,48)
  p.icon('back',venue-83,h-36,21,g.isDown('prev')?lime:white)
  p.icon('next',venue+83,h-36,21,g.isDown('next')?lime:white)
  p.icon((['sun','sunset','moon'] as Icon[])[rules.venue],venue-42,h-36,22,lime)
  p.text(venues[rules.venue],venue+13,h-35,16)
}

export function announcementPanel(p: Paint) {
  const {version, title, icon, highlights} = announcement
  const {x,y,w} = p.panel(584,352,'更新公告','','back')
  const banner = p.c.createLinearGradient(x,y,x+w,y+80)
  banner.addColorStop(0,'#1257bc'); banner.addColorStop(.6,'#1074b8'); banner.addColorStop(1,'#0d536e')
  p.rect(x+22,y+56,w-44,68,13,banner,'#358cc2')
  const right = x+w-87
  for (let i=0;i<3;i++) {
    const a=right-95+i*33
    p.poly([a,y+124,a+45,y+56,a+66,y+56,a+21,y+124],'rgba(105,237,255,.14)')
  }
  for (let i=0;i<7;i++) for (let j=0;j<5;j++) {
    p.dot(right-159+i*7-j*2,y+77+j*6,1.25,'rgba(143,233,255,.32)')
  }
  p.poly([right-76,y+89,right-17,y+83,right-17,y+89],lime)
  p.poly([right-59,y+98,right-18,y+94,right-18,y+98],white)
  p.dot(right,y+90,27,'#073467','#57ddf1',1.8)
  p.icon(icon,right,y+90,36,lime)
  p.rect(x+37,y+75,78,30,9,lime)
  p.text('V'+version,x+76,y+91,16,ink,'center',true,69)
  p.text(title,x+129,y+91,24,white,'left',true,239)
  highlights.forEach(([heading,detail],i) => {
    const cy=y+153+i*48
    if(i)p.rect(x+27,cy-24,w-54,1,0,'#25496e')
    p.icon('dash',x+34,cy,15,lime)
    p.text(heading,x+49,cy+1,16,white,'left',true,86)
    p.text(detail,x+145,cy+1,15,'#d4e9fb','left',false,w-174)
  })
  p.button('back','知道了',x+w/2-133,y+286,266,46,true,'check',19)
}

function choices(p: Paint, x: number, y: number, label: string, values: [Action,string][], selected: number, color = white) {
  const w=327, left=x+143, size=w/values.length
  p.text(label,x+24,y+19,16,color,'left')
  p.rect(left,y,w,38,10,'#081f40','#295079')
  values.forEach(([action,name],i) => {
    p.target(action,left+i*size,y-2,size,42)
    const active=i===selected
    if (active || p.g.isDown(action)) p.rect(left+3+i*size,y+3,size-6,32,8,active?'#206fca':'#194472',active?'#51b4ff':'#325f92')
    p.text(name,left+(i+.5)*size,y+20,15,active?white:ice)
  })
}

function hitSoundSwitch(p:Paint,x:number,y:number,w:number) {
  const real=p.g.prefs.realHits
  p.target('realHits',x,y,w,42)
  p.rect(x,y,w,41,10,p.g.isDown('realHits')?'#215389':'#0c294c','#31577c')
  p.icon('sound',x+22,y+20,17,ice)
  p.text('击球音效',x+40,y+21,15,white,'left')
  p.text(real?'真实挥拍':'经典音效',x+w-74,y+21,15,real?lime:ice,'right')
  p.rect(x+w-59,y+9,46,23,12,real?lime:'#476584')
  p.dot(x+w-(real?25:47),y+20.5,8.5,real?ink:white)
}

export function settings(p: Paint) {
  const {rules, bots} = p.g.prefs
  const {x,y} = p.panel(494,376,'对战设置','MATCH SETUP','back')
  controlsButton(p,x+494,y)
  choices(p,x,y+52,'对战模式',[['singles','单打'],['doubles','双打']],+rules.doubles)
  choices(p,x,y+94,'单局目标',[['target-5','5 分'],['target-11','11 分'],['target-21','21 分']],[5,11,21].indexOf(rules.target))
  const players=rules.doubles?[2,1,3]:[1]
  players.forEach((seat,j) => {
    const bot = (level: number): [Action,string] => [`bot-${seat}-${level}`,skills[level]]
    choices(p,x,y+137+j*42,(seat===2?'队友  ':'对手  ')+botNames[seat],
      [bot(1),bot(2),bot(3)],bots[seat]-1,seat===2?'#90e4ff':'#ffc29f')
  })
  if (!rules.doubles) {
    p.text('新手适合练习接发球，高手会主动进攻空当。',x+247,y+207,15,ice)
    p.text('选择双打后，可分别设置队友和两名对手的难度。',x+247,y+234,14,'#9fbddb','center',false)
  }
  hitSoundSwitch(p,x+24,y+266,446)
  p.button('back','完成',x+24,y+316,152,44)
  p.button('play','开始比赛',x+188,y+316,282,44,true,'play')
}

function controlsButton(p:Paint,right:number,y:number){
  p.button('controls','操作设置',Math.min(right-176,p.l.panelCloseX-144),y+10,114,36,false,'settings',14)
}

export function controls(p:Paint) {
  const {prefs}=p.g
  const {x,y}=p.panel(494,374,'操作设置','CONTROLS','back')
  // This miniature uses the same hit circles as the live court.
  p.rect(x+24,y+55,446,71,12,'#081f40','#295079')
  p.rect(x+175,y+64,144,52,6,'#104771','#5186a9')
  p.rect(x+246,y+64,1,52,0,'#5186a9')
  p.rect(x+181,y+71,132,38,0,'rgba(0,0,0,0)','#5186a9')
  p.icon('feather',x+247,y+90,29,lime)
  for(const pad of p.l.pads){
    const right=pad.x>p.l.w/2
    const cx=right?x+462-(p.l.w-pad.x)*.31:x+32+pad.x*.31,cy=y+119-(p.l.h-pad.y)*.26
    const r=pad.r*.26
    p.dot(cx,cy,r,pad.action==='auto'?lime:pad.action==='smash'?'#ff7845':'#296091','#b2deff')
    if(pad.action==='stick')p.dot(cx,cy,r*.48,white)
  }
  p.text(prefs.leftHanded?'击球':'移动',x+136,y+91,15,ice)
  p.text(prefs.leftHanded?'移动':'击球',x+358,y+91,15,ice)
  choices(p,x,y+136,'击球手',[['right-hand','右手'],['left-hand','左手']],+prefs.leftHanded)
  choices(p,x,y+180,'按键大小',[['size-0','小'],['size-1','标准'],['size-2','大']],prefs.controlSize)
  choices(p,x,y+224,'画面质量',[['graphics-auto','自动'],['graphics-low','流畅'],['graphics-high','清晰']],
    ['auto','low','high'].indexOf(prefs.graphics))
  choices(p,x,y+268,'比赛帧率',[['fps-30','30 帧'],['fps-45','45 帧'],['fps-60','60 帧']],
    [30,45,60].indexOf(prefs.frameRate))
  p.button(prefs.guided?'guide-again':'guide-done',prefs.guided?'开启新手提示':'关闭新手提示',x+24,y+317,194,40,false,'help',15)
  p.button('back','完成',x+229,y+317,241,40,true,'check',16)
}

export function tutorial(p: Paint) {
  const {x,y}=p.panel(556,370,'操作指南','HOW TO PLAY','back')
  const rows: [Icon,string,string][] = [
    ['dash','跑位',(p.g.prefs.leftHanded?'右手':'左手')+'拖动摇杆移动，松开可辅助追球。'],
    ['auto','时机','脚下亮白圈时击球。收拍结束后才能再挥拍。'],
    ['next','瞄准','左右滑动任一击球键选边，移动时也能反向打。'],
    ['clear','球路','高远打到底线，吊球放网前。发球时可点短发。'],
    ['smash','跳杀','高球时点「跳杀」强攻。每分结束恢复体力。'],
    ['drop','假吊','高球时在「跳杀」键上向下滑，假杀真吊。'],
    ['feather','扑救','低球差一步时按击球键扑救，起身后才能移动。']
  ]
  rows.forEach(([icon,title,content],i)=>{
    const yy=y+69+30*i
    p.dot(x+40,yy,14,'#204c78')
    p.icon(icon,x+40,yy,18,lime)
    p.text(title,x+65,yy,15,white,'left')
    p.text(content,x+116,yy,15,ice,'left',false,412)
  })
  p.text('双打由指定球员接发球。达到目标且领先 2 分，或先到封顶分获胜。',x+278,y+285,13,'#a7c1df')
  p.button('back','知道了',x+158,y+307,240,44,true,'check')
}

export function pauseMenu(p: Paint) {
  const online=!!p.g.net.room, guest=online && !p.g.net.host
  const training=p.g.training
  const {x,y}=p.panel(444,374,training?'训练暂停':guest?'比赛菜单':'比赛暂停',guest?'LIVE':'TIME OUT','resume')
  controlsButton(p,x+444,y)
  const {assist,sound,cues,camera}=p.g.prefs
  const toggles:[Action,string,string,boolean][]=[
    ['assist','辅助跑位',assist?'开':'关',assist],['cues','落点提示',cues?'开':'关',cues],
    ['sound','比赛音效',sound?'开':'关',sound],['camera','比赛镜头',camera?'全场':'跟随',true]
  ]
  toggles.forEach(([act,title,mode,on],i)=>{
    const xx=x+22+(i%2)*205, yy=y+58+Math.floor(i/2)*49
    p.target(act,xx,yy,195,41)
    p.rect(xx,yy,195,41,10,p.g.isDown(act)?'#2664a9':'#0c294c','#31577c')
    p.text(title,xx+14,yy+21,15,white,'left')
    p.text(mode,xx+177,yy+21,15,on?lime:ice,'right')
  })
  hitSoundSwitch(p,x+22,y+156,400)
  p.button('resume',training?'继续训练':'继续比赛',x+22,y+209,400,49,true,'play',19)
  p.button('help','操作指南',x+22,y+271,195,42,false,'help',15)
  if(training){
    p.button('train-finish','结束并统计',x+227,y+271,195,42,false,'chart',15)
    p.text('只统计已落地的球，完整闯关才能评星。',x+222,y+339,14,ice)
    return
  }
  if (online) p.text(guest?'比赛仍在进行':'球友正在等你继续',x+324,y+293,14,lime)
  else p.button('play','重新开始',x+227,y+271,195,42,false,'restart',15)
  p.target('quit',x+100,y+317,244,44)
  p.text(p.g.net.room?.arena?'退出比赛':online?'退出好友房':'结束本局，返回首页',x+222,y+339,15,p.g.isDown('quit')?white:ice)
}

export function confirmExit(p: Paint) {
  const online=!!p.g.net.room, mode=p.g.net.room?.arena
  const {x,y}=p.panel(392,189,mode?'退出比赛':online?'退出好友房':'结束比赛','LEAVE MATCH','back')
  p.text(mode==='ranked'?'退赛将判负并扣 16 分，其他玩家不计分。':mode?'退赛将结束本局，确定退出吗？':online?'退出后若还有球友，机器人将代打。':'返回首页将放弃当前比分，确定退出吗？',x+196,y+87,16,ice)
  p.button('back','取消',x+22,y+122,134,44)
  p.button('home','返回首页',x+168,y+122,202,44,true,'home')
}

export function results(p: Paint, s: State) {
  const {team,net}=p.g, away=other(team)
  const won=s.winner===team
  const {x,y,w} = p.panel(472,315,'本局结算','FULL TIME')
  const mid=x+w/2, color=won?lime:'#ffbf85'
  const status={pending:'正在保存',saved:net.recordMode==='memory'?'服务重启后清空':'战绩已保存',
    unavailable:'云端未开启',disabled:'未开启记录',practice:'人机局不计入',interrupted:'中断局不计入',failed:'保存失败'}
  const saved=net.settlement==='saved'&&p.g.book.social.warning?'微信榜待同步':status[net.settlement??'unavailable']
  const note=net.room?saved:p.g.book.practice.persistent?'本机已记录':'仅本次可见'
  const mode=net.room?.arena, out=net.room?.retired
  if(mode){
    p.text((mode==='ranked'?'排位赛':'快速匹配')+'  ·  '+(net.room!.rules.doubles?'双打':'单打'),x+w-24,y+31,15,ice,'right')
  }else{
    p.text(note,x+331,y+31,13,ice,'right')
    p.button('records','查看战绩',x+343,y+12,109,36,false,'trophy',14)
  }
  p.icon('trophy',mid-64,y+82,33,color)
  p.text(out!==undefined?'球友退赛':won?'比赛胜利':'再接再厉',mid+17,y+83,27,color)
  for(const side of [team,away]){
    const cx=mid+(side===team?-145:145), color=side?'#ffb773':'#86deff'
    if(!net.room)p.text(side===team?'我方':'对方',mid+(side===team?-118:118),y+135,17,color)
    else {
      const players=net.room.rules.doubles?[side,side+2]:[side]
      players.forEach((i,j)=>{
        const seat=net.room!.seats[i]!
        const name=(seat.bot?'AI · ':i===p.g.me?'我 · ':'')+seat.name
        p.text(name,cx,y+135+(j-(players.length-1)/2)*22,15,color,'center',true,136)
      })
    }
  }
  p.text(s.score[team],mid-46,y+135,43)
  p.text('∶',mid,y+135,25,ice)
  p.text(s.score[away],mid+46,y+135,43)
  p.rect(x+20,y+174,w-40,58,12,'#0b294b')
  if(mode){
    const change=net.rating
    let info=out!==undefined?net.room!.seats[out]!.name+'已退出，本局结束':'快速匹配不计积分'
    if(mode==='ranked'){
      if(!change)info='正在结算排位积分…'
      else if(change==='failed')info='积分保存失败，请稍后查看排位赛'
      else if(change==='invalid')info='本局未满足计分条件'
      else if(change.reason==='repeat')info='30 分钟内重复交手，本局不计分'
      else if(change.reason==='void')info='其他玩家退赛，你的积分不变'
      else info=tier(change.points).name+'   '+change.points+' 分    '+deltaText(change.delta)
    }
    p.text(info,mid,y+193,18,lime)
    p.text('用时 '+clock(s.elapsed)+'    ·    最长回合 '+s.best+' 拍    ·    我方杀球 '+s.smashes[team]+' 次',mid,y+218,13,ice)
    p.button('home','返回首页',x+20,y+249,174,45,false,'home')
    p.button('arena','返回匹配',x+206,y+249,246,45,true,'restart')
    return
  }
  const stats=[['用时',clock(s.elapsed)],['最长回合',s.best+' 拍'],['我方杀球',s.smashes[team]+' 次'],['我方最快',s.topSpeed[team]+' km/h']]
  stats.forEach(([key,value],i)=>{
    const xx=x+20+(i+.5)*108
    p.text(key,xx,y+191,12,ice); p.text(value,xx,y+214,16)
  })
  p.button('home','返回首页',x+20,y+249,174,45,false,'home')
  if (net.room && !net.host) p.text('等待房主返回房间',x+330,y+272,16,ice)
  else p.button(net.room?'again':'play',net.room?'返回房间':'再来一局',x+206,y+249,246,45,true,'restart')
}
