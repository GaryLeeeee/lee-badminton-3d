import { botNames, skills, venues, type State } from '../game/model'
import { Paint, white, ink, lime, ice, glass, type Icon } from './paint'
import type { Action } from './layout'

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
  const shade = c.createLinearGradient(full.x, 0, full.w * .615, h * .23)
  shade.addColorStop(0,'rgba(3,21,57,.98)'); shade.addColorStop(.42,'rgba(4,35,83,.92)')
  shade.addColorStop(.70,'rgba(4,40,91,.72)'); shade.addColorStop(1,'rgba(4,44,91,0)')
  p.rect(full.x,full.y,full.w,full.h,0,shade)
  p.poly([full.x,full.y,w*.46,full.y,w*.33,h+80,full.x,h+80],'rgba(30,91,159,.14)')
  for (let i=0;i<14;i++) for (let j=0;j<5;j++)
    p.dot(x+width-71+i*7-j*1.6,y+61+j*6,1.18,'rgba(117,216,255,.22)')
  const brand = y+36
  p.icon('feather',x+13,brand,30,lime)
  c.save(); c.translate(x+35,brand+1); c.transform?.(1,0,-.17,1,0,0)
  p.text('FEATHER',0,0,15,white,'left');p.text('RUSH',76,0,15,lime,'left')
  c.restore()
  p.round('sound',sound?'sound':'muted',x+width-19,brand,17,'rgba(8,30,62,.46)')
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
    const active=Number(rules.doubles)===i, xx=x+i*(modeW+10), yy=y+165
    const action=i?'doubles':'singles'
    p.target(action,xx,yy,modeW,51)
    p.rect(xx,yy,modeW,51,12,active?'#f3fbff':g.isDown(action)?'#2b629b':'rgba(7,31,66,.78)',
      active?white:'#6c94bd',1.2)
    const fg=active?ink:white
    p.icon(i?'double':'single',xx+modeW*.19,yy+25,21,fg)
    p.text(i?'双打':'单打',xx+modeW*.49,yy+26,19,fg)
    p.text(i?'2V2':'1V1',xx+modeW*.80,yy+27,12,active?'#1a69af':'#a4d5ff')
    if (active) p.rect(xx+modeW/2-16,yy+45,32,3,2,'#1674cf')
  }
  p.button('play','开始比赛',x,y+230,width,60,true,'play',24)
  p.icon('dash',x+width-24,y+261,21,'#558327')
  p.button('settings','对战设置',x,y+306,modeW,44,false,'settings',16)
  p.button('help','操作指南',x+modeW+10,y+306,modeW,44,false,'help',16)
  const botInfo = rules.doubles && (bots[1]!==bots[2] || bots[1]!==bots[3]) ? '自定义阵容' : skills[bots[1]]+'机器人'
  p.text(botInfo+'   ·   '+rules.target+' 分制',x+width/2,y+370,13,ice)
  const venue = Math.min(w-113,w*.733)
  p.rect(venue-106,h-58,212,44,22,glass,'rgba(190,226,255,.62)')
  p.target('prev',venue-106,h-60,53,48);p.target('next',venue+53,h-60,53,48)
  p.icon('back',venue-83,h-36,21,g.isDown('prev')?lime:white)
  p.icon('next',venue+83,h-36,21,g.isDown('next')?lime:white)
  p.icon((['sun','sunset','moon'] as Icon[])[rules.venue],venue-42,h-36,22,lime)
  p.text(venues[rules.venue],venue+13,h-35,16)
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

export function settings(p: Paint) {
  const {rules, bots} = p.g.prefs
  const {x,y} = p.panel(494,358,'对战设置','MATCH SETUP','back')
  choices(p,x,y+55,'对战模式',[['singles','单打'],['doubles','双打']],+rules.doubles)
  choices(p,x,y+100,'单局目标',[['target-5','5 分'],['target-11','11 分'],['target-21','21 分']],[5,11,21].indexOf(rules.target))
  const players=rules.doubles?[2,1,3]:[1]
  players.forEach((seat,j) => {
    const bot = (level: number): [Action,string] => [`bot-${seat}-${level}`,skills[level]]
    choices(p,x,y+151+j*45,(seat===2?'队友  ':'对手  ')+botNames[seat],
      [bot(1),bot(2),bot(3)],bots[seat]-1,seat===2?'#90e4ff':'#ffc29f')
  })
  if (!rules.doubles) {
    p.text('新手适合练习接发球，高手会主动进攻空当。',x+247,y+226,15,ice)
    p.text('选择双打后，可分别设置队友和两名对手的难度。',x+247,y+252,14,'#9fbddb','center',false)
  }
  p.button('back','完成',x+24,y+296,152,44)
  p.button('play','开始比赛',x+188,y+296,282,44,true,'play')
}

export function tutorial(p: Paint) {
  const {x,y}=p.panel(548,346,'操作指南','HOW TO PLAY','back')
  const rows: [Icon,string,string][] = [
    ['dash','跑位','左手拖动摇杆移动，松开可辅助追球。'],
    ['auto','击球','轮到你时点发球。脚下圆环变白，点一下回击。'],
    ['clear','高远','把球送到底线。击球时推摇杆，控制落点。'],
    ['drop','吊球','轻放到对手网前，发球时点它可以发短球。'],
    ['smash','杀球','在高点击球下压。球太低时会转为平抽或挑球。']
  ]
  rows.forEach(([icon,title,content],i)=>{
    const yy=y+74+37*i
    p.dot(x+40,yy,14,'#204c78')
    p.icon(icon,x+40,yy,18,lime)
    p.text(title,x+65,yy,15,white,'left')
    p.text(content,x+116,yy,15,ice,'left',false)
  })
  p.text('双打由指定球员接发球。达到目标且领先 2 分，或先到封顶分获胜。',x+274,y+258,13,'#a7c1df')
  p.button('back','知道了',x+154,y+282,240,44,true,'check')
}

export function pauseMenu(p: Paint) {
  const {x,y}=p.panel(444,336,'比赛暂停','TIME OUT','resume')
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
  p.button('resume','继续比赛',x+22,y+166,400,49,true,'play',19)
  p.button('help','操作指南',x+22,y+230,195,42,false,'help',15)
  p.button('play','重新开始',x+227,y+230,195,42,false,'restart',15)
  p.target('quit',x+100,y+279,244,44)
  p.text('结束本局，返回首页',x+222,y+301,15,p.g.isDown('quit')?white:ice)
}

export function confirmExit(p: Paint) {
  const {x,y}=p.panel(392,189,'结束比赛','LEAVE MATCH','back')
  p.text('返回首页将放弃当前比分，确定退出吗？',x+196,y+87,16,ice)
  p.button('back','取消',x+22,y+122,134,44)
  p.button('home','返回首页',x+168,y+122,202,44,true,'home')
}

export function results(p: Paint, s: State) {
  const won=s.winner===0
  const {x,y,w} = p.panel(472,315,'本局结算','FULL TIME')
  const mid=x+w/2, color=won?lime:'#ffbf85'
  p.icon('trophy',mid-64,y+82,33,color)
  p.text(won?'比赛胜利':'再接再厉',mid+17,y+83,27,color)
  p.text('我方',mid-118,y+135,17,'#86deff')
  p.text('对方',mid+118,y+135,17,'#ffb773')
  p.text(s.score[0],mid-46,y+135,43)
  p.text('∶',mid,y+135,25,ice)
  p.text(s.score[1],mid+46,y+135,43)
  p.rect(x+20,y+174,w-40,58,12,'#0b294b')
  const stats=[['用时',clock(s.elapsed)],['最长回合',s.best+' 拍'],['我方杀球',s.smashes[0]+' 次'],['我方最快',s.topSpeed[0]+' km/h']]
  stats.forEach(([key,value],i)=>{
    const xx=x+20+(i+.5)*108
    p.text(key,xx,y+191,12,ice); p.text(value,xx,y+214,16)
  })
  p.button('home','返回首页',x+20,y+249,174,45,false,'home')
  p.button('play','再来一局',x+206,y+249,246,45,true,'restart')
}
