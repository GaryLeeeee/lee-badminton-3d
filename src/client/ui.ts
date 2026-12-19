import {
  Shirt, Volume2, VolumeX, Settings, Maximize, Minimize, UserRound, UsersRound,
  ArrowLeft, ArrowRight, ChevronRight, ChevronLeft, ChevronsRight, Keyboard,
  Pencil, X, SlidersHorizontal, Wifi, Network, CircleHelp, Play, Bot, CircleUserRound, Plus,
  Moon, Sun, Sunset, Pause, Copy, RefreshCw, Check, Crown, Trash2, ArrowRightLeft, Gamepad2,
  Signal, Link, LogOut, Trophy, RotateCcw, Zap, MapPin, Shuttlecock, Timer, House,
  Target, CircleAlert, Monitor, MoveRight, UserRoundPlus, CheckCheck, LoaderCircle, Radio, ShieldCheck
} from 'lucide'
import {type Prefs, type Session, localSeats, offline} from './prefs'
import {skills,venues,teamOf,type Rules,type State} from '../game/model'
import {canStart,type Room,type RoomCard} from '../game/protocol'

const icons={Shirt,Volume2,VolumeX,Settings,Maximize,Minimize,UserRound,UsersRound,ArrowLeft,ArrowRight,ChevronRight,ChevronLeft,ChevronsRight,Keyboard,Pencil,X,SlidersHorizontal,Wifi,Network,CircleHelp,Play,Bot,CircleUserRound,Plus,Moon,Sun,Sunset,Pause,Copy,RefreshCw,Check,Crown,Trash2,ArrowRightLeft,Gamepad2,Signal,Link,LogOut,Trophy,RotateCcw,Zap,MapPin,Shuttlecock,Timer,House,CircleAlert,Monitor,MoveRight,UserRoundPlus,CheckCheck,LoaderCircle,Radio,ShieldCheck,Target}
export type Icon = keyof typeof icons
export function esc(str:string) {
  return str.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}
export function icon(name:Icon,size=20,stroke=2.1){
  const body=(icons[name] as [string,Record<string,string>][]).map(([tag,props])=>`<${tag} ${Object.entries(props).map(([k,v])=>k+'="'+v+'"').join(' ')}/>`).join('')
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${name==='Play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}
export const mark=`<svg class="mark" width="54" height="44" viewBox="0 0 62 48" fill="currentColor" aria-hidden="true"><path d="m14 19 20-14 21-2-23 11-12 9zM22 25l15-9 25-9-9 16-19 8-5-3 15-8-18 8zm8 8 18-6-8 9-12 2zM11 22l16 17-4 3L7 26zM5 29l14 15A11 11 0 0 1 5 29Z"/><path d="M3 10h17l-6 4H0zm10-8h16l-5 4H9z"/></svg>`
export const brand=`<div class="brand">${mark}<b>FEATHER <em>RUSH</em></b></div>`
export function square(act:string,label:string,ic:Icon,size=21,cls=''){
  return `<button class="square ${cls}" aria-label="${label}" title="${label}" data-act="${act}">${icon(ic,size)}</button>`
}
export function inline(act:string,label:string,ic:Icon,cls=''){
  return `<button class="inline ${cls}" data-act="${act}">${icon(ic,17)}<span>${label}</span></button>`
}
export function button(act:string,label:string,ic?:Icon,cls='primary',disabled=false){
  return `<button data-act="${act}" class="btn ${cls}" ${disabled?'disabled':''}>${ic?icon(ic,20,2.4):''}<span>${label}</span></button>`
}
const key=(label:string)=>`<kbd>${label}</kbd>`
const venueIcons:Icon[]=['Sun','Sunset','Moon']
const vicon=(v:number,size=21)=>icon(venueIcons[v],size)
export const fmt=(n:number)=>String(Math.floor(n)).padStart(2,'0')
export const duration=(n:number)=>fmt(n/60)+':'+fmt(n%60)
export const mode=(doubles:boolean)=>doubles?'双打':'单打'
const options=(act:string,titles:string[],selected:number,locked=false)=>
  `<div class="options">${titles.map((title,n)=>`<button class="${selected===n?'chosen':''}" aria-pressed="${selected===n}" data-act="${act}:${n}" ${locked?'disabled':''}>${title}</button>`).join('')}</div>`
export function avatar(i:number,small=false) {
  return `<canvas width="144" height="144" data-portrait="${i}" class="avatar av${i} ${small?'mini':''}" role="img"></canvas>`
}
export function top(p:Prefs){
  return `<header>${brand}<div class="tools">${square('sound',p.sound?'关闭音效':'开启音效',p.sound?'Volume2':'VolumeX')}${square('settings','游戏设置','Settings')}${square('full',document.fullscreenElement?'退出全屏':'全屏',document.fullscreenElement?'Minimize':'Maximize')}<i></i><button class="outfit-link" data-act="wardrobe">${icon('Shirt',19)}装扮</button><button class="profile" title="修改昵称" data-act="profile">${avatar(0,true)}<b>${esc(p.name)}</b>${icon('Pencil',14)}</button></div></header>`
}
export function home(p:Prefs){
  const d=p.rules.doubles,v=p.rules.venue
  const levels=localSeats(p).filter(x=>x.bot).map(x=>x.bot)
  const botInfo=levels.length?(new Set(levels).size===1?skills[levels[0]]+'机器人':'自定义阵容'):''
  const small=[p.second!==-1?'同屏双人':'',botInfo,p.rules.target+' 分制'].filter(Boolean).join('<i></i>')
  return `<section class="home"><div class="tint"></div><div class="texture"></div>${top(p)}
  <div class="hero">
    <div class="eyebrow"><i></i><i></i><i></i><span>3D BADMINTON</span></div>
    <h1><span>飞羽</span><em>对决</em></h1>
    <div class="modes" aria-label="选择模式">
      <button class="${!d?'chosen':''}" data-act="mode:0" aria-pressed="${!d}">${icon('UserRound',22,2.5)}<strong>单打</strong><small>1V1</small></button>
      <button class="${d?'chosen':''}" data-act="mode:1" aria-pressed="${d}">${icon('UsersRound',24,2.5)}<strong>双打</strong><small>2V2</small></button>
    </div>
    <div class="home-play"><button class="start launch" data-act="start"><span class="play-symbol">${icon('Play',21,2.5)}</span><strong>快速开赛</strong></button>
    <button class="start train" data-act="training">${icon('Target',24,2.5)}<strong>训练场</strong></button></div>
    <button class="start join" data-act="lan">${icon('Network',26,2.15)}<strong>局域网联机</strong>${icon('ChevronRight',23,2.7)}</button>
    <button class="configLink" data-act="setup">${icon('SlidersHorizontal',17,2.25)}<strong>对战设置</strong><span>${small}</span>${icon('ChevronRight',15)}</button>
  </div>
  <footer><button class="guide" data-act="help">${icon('Keyboard',24)}<strong>操作指南</strong>${key('H')}</button>
    <div class="venue">${square('venue:-1','上一个球场','ChevronLeft',20)}
    <div>${vicon(v,22)}<span><b>${venues[v]}</b><em>${['COASTLINE','SUNSET BAY','STARLIGHT'][v]}</em></span></div>
    ${square('venue:1','下一个球场','ChevronRight',20)}</div>
  </footer></section>`
}
export function panel(tag:string,title:string,content:string,cls='',close='dismiss') {
  return `<div class="veil"><section class="panel ${cls}" role="dialog" aria-modal="true" aria-label="${title}">
  <div class="panel-title"><div><small>${tag}</small><h2>${title}</h2></div>${close?square(close,'关闭','X',22):''}</div>${content}</section></div>`
}
function row(title:string,bodies:string,sub=''){
  return `<div class="row"><div><b>${title}</b>${sub?`<small>${sub}</small>`:''}</div>${bodies}</div>`
}
const skillPicker=(act:string,i:number,level:number)=>`<select aria-label="球员 ${i+1} 难度" data-select="${act}:${i}">${skills.slice(1).map((v,j)=>`<option value="${j+1}" ${j+1===level?'selected':''}>${v}</option>`).join('')}</select>`
const scorePicker=(rules:Rules,disabled=false)=>options('target',['5 分','11 分','21 分'],[5,11,21].indexOf(rules.target),disabled)
const modePicker=(rules:Rules,disabled=false)=>options('mode',['单打','双打'],+rules.doubles,disabled)

export function setup(p:Prefs){
  const {rules,second}=p
  const extra=second===-1?0:second
  const choices=rules.doubles?['单人','双人对抗','双人组队']:['单人','双人对抗']
  const players=localSeats(p)
  const seats=players.filter(peer=>peer.bot).map(seat=>{
    const i=players.indexOf(seat)
    return `<div class="bot-slot">${avatar(i,true)}<span><b>${seat.name}</b><small>${teamOf(i)===0?'队友':'对手'}</small></span>${skillPicker('localbot',i,seat.bot)}</div>`
  }).join('')
  return panel('MATCH SETUP','对战设置',`<div class="rows">
    ${row('对战模式',modePicker(rules))}
    ${row('单局目标',scorePicker(rules))}
    ${row('本机玩家',options('second',choices,extra))}
    ${seats?`<div class="bot-title">${icon('Bot',18)}机器人难度</div><div class="bot-grid">${seats}</div>`:''}
    <div class="tip">${icon('Keyboard',18)}<span>${extra?'玩家 1 用 WASD 和空格，玩家 2 用方向键和回车。':'默认辅助跑位，每次来球时按一下空格回击。'}</span></div>
    </div><div class="actions">${button('dismiss','完成',undefined,'neutral')}${button('start','开始比赛','Play')}</div>`,'setup')
}
export function settings(p:Prefs){
  const toggle=(what:string,value:boolean)=>`<button role="switch" aria-checked="${value}" class="toggle ${value?'on':''}" data-act="switch:${what}"><i></i></button>`
  return panel('PREFERENCES','游戏设置',`<div class="rows">
    ${row('游戏音效',toggle('sound',p.sound))}
    ${row('真实击球声',toggle('realHits',p.realHits),p.realHits?'真实挥拍与触球，关闭后使用经典音效':'经典音效，开启后使用真实录音')}
    ${row('辅助跑位',toggle('assist',p.assist),'松开方向键，自动追球与回位')}
    ${row('落点提示',toggle('cues',p.cues),'显示预计落点和有效发球区')}
    ${row('球员标识',toggle('labels',p.labels))}
    ${row('击球特效',toggle('fx',p.fx),'击球火花与镜头震动')}
    ${row('比赛镜头',options('camera',['跟随','全场'],p.camera),'同屏双人固定为全场视角')}
    ${row('画面质量',options('quality',['流畅','自动','高清'],p.quality))}
    </div><div class="actions">${button('dismiss','完成','Check')}</div>`,'settings')
}
export const nameField=(p:Prefs)=>`<label class="field">球员昵称<input type="text" id="name" autocomplete="off" maxlength="12" placeholder="输入昵称" value="${esc(p.name)}"></label>`
export function profile(p:Prefs) {
  return panel('PLAYER','我的球员',`<div class="profile-form">${avatar(0)}${nameField(p)}</div><div class="actions">${button('saveName','保存','Check')}</div>`,'small-panel')
}
export function help(p:Prefs){
  const rows=[
    ['移动与瞄准','W A S D','← ↑ ↓ →'],['发球 / 智能击球','空格','回车'],['高远球','J',','],['网前吊球','K','.'],['杀球 / 跳杀','L','/'],['假杀真吊','I','M'],['冲刺','左 Shift','右 Shift']
  ]
  return panel('HOW TO PLAY','操作指南',`<div class="help-grid">
    <div></div><b>玩家 1</b><b>同屏玩家 2</b>
    ${rows.map(([name,a,b])=>`<div>${name}</div><div>${a.split(' ').map(key).join('')}</div><div>${b.split(' ').map(key).join('')}</div>`).join('')}
    </div><section class="tips"><p><b>接球</b> 每次来球按一下空格。脚下圆环变白时可以击球，也可以稍微提前按。${p.assist?'松开方向键可自动追球。':'辅助跑位已关闭，请手动追球。'}</p>
    <p><b>落点</b> 击球时按左或右瞄准两侧，前后控制远近。球太低时，杀球会变成平抽或挑球。</p>
    <p><b>进阶</b> 高球可跳杀或假杀真吊。低球差一步时按击球键扑救。收拍、起身后才能再次挥拍，每分结束恢复体力。</p>
    <p><b>发球</b> 空格发长球，K 发短球。绿色区域为有效发球区，双打只有指定接球员能接发球。</p>
    <p><b>计分</b> 每球得分，领先两分获胜。5 / 11 / 21 分制分别在 9 / 15 / 30 分封顶。</p>
    <p><b>暂停</b> Esc 打开菜单。联机时只有房主能暂停比赛。</p>
    </section><div class="actions">${button('dismiss','知道了','Check')}</div>`,'guide-panel')
}

export type NetworkInfo={status:string;address:string;local:boolean;addresses:string[];rooms:RoomCard[]; ping:number}
export function roomList(info:NetworkInfo) {
  if(!info.rooms.length) return `<div class="empty">${icon(info.status==='连接中'?'LoaderCircle':'Radio',33,1.7)}<b>${info.status==='连接中'?'正在连接房主…':info.status==='连接失败'?'连接失败':'还没发现房间'}</b><p>${info.status==='连接失败'?'检查两台电脑是否在同一局域网，确认房主没有关闭游戏。':'也可以在左侧粘贴邀请链接，或输入房主的局域网地址。'}</p></div>`
  return info.rooms.map((room,n)=>`<div class="listing">
    <span class="room-mark">${icon(room.cap===4?'UsersRound':'UserRound',22)}</span>
    <div><b>${esc(room.title)} 的房间</b><p>${mode(room.cap===4)} · ${room.target} 分 · ${esc(room.code)}</p></div>
    <small>${room.occupied}/${room.cap}</small>${button('pick:'+n,room.cap===room.occupied?'已满':'加入',undefined,'light',room.cap===room.occupied)}
    </div>`).join('')
}
export function lan(p:Prefs,info:NetworkInfo,invite:string){
  const isFile=offline()
  return panel('LOCAL NETWORK','局域网联机',`<div class="lan-grid">
    <div class="lan-form">${nameField(p)}
      ${info.local||isFile?`<div class="mode-row">${modePicker(p.rules)}</div>${button('create','创建房间','Plus','primary',isFile)}
      <div class="divide"><span>或加入已有房间</span></div>`:''}
      <label class="field">邀请链接、房间码或房主地址<input id="invite" autocomplete="off" spellcheck="false" placeholder="粘贴链接或输入 6 位房间码" value="${esc(invite)}"></label>
      ${button('join','加入房间','ArrowRight','secondary')}
    </div>
    <div class="lan-list"><div class="list-head"><h3>附近的房间</h3>${inline('browse','刷新','RefreshCw')}</div>
      <div id="rooms">${roomList(info)}</div>
    </div>
  </div>
  <div class="tip">${icon('Wifi',18)}<span>${isFile?'单文件版可用邀请链接加入。创建房间请启动电脑版。':'连接同一局域网后，房主创建房间，队友用浏览器打开邀请链接即可加入。'}</span></div>`,'lan-panel','home')
}
export function lobby(room:Room,id:string,info:NetworkInfo,addr:string) {
  const host=id===room.host,me=room.seats.find(p=>p?.id===id)!,rules=room.rules
  const available=room.seats.some(p=>p===null)
  const seats=room.seats
  function slot(i:number){
    const s=seats[i]
    const move=inline('move:'+i,'换到此位','ArrowRightLeft','move')
    if (!s)return `<div class="slot vacant">
      <span class="blank">${icon('UserRoundPlus',23,1.7)}</span><div><b>等待加入</b>${move}</div>
      ${host?button('bot:'+i,'添加机器人','Plus','light'):''}
      </div>`
    const own=s.id===id, isHost=s.id===room.host
    return `<div class="slot ${own?'self':''}">${avatar(i)}
      <div class="slot-name"><b>${esc(s.name)}${own?'<em>我</em>':''}</b>
      <small>${s.bot?icon('Bot',15)+' 机器人':isHost?icon('Crown',14)+' 房主':s.online?icon('Monitor',14)+' 玩家':icon('CircleAlert',15)+' 正在重连'}</small></div>
      ${s.bot?`<div class="slot-detail">${host?skillPicker('bot',i,s.bot):`<small>${skills[s.bot]}</small>`}${move}</div>${host?square('remove:'+i,'移除机器人','X',17):''}`:
        `<span class="status ${s.ready&&s.online?'good':''}">${s.online?(s.ready?'已准备':'未准备'):'离线'}</span>${host&&!own?square('kick:'+i,'移出房间','X',17):''}`}
      </div>`
  }
  function team(t:number){
    return `<div class="team team${t}"><h3><i></i>${t===0?'蓝队':'橙队'} <small>TEAM ${t===0?'A':'B'}</small>${room.outfits&&teamOf(seats.indexOf(me))===t?inline('wardrobe','装扮','Shirt','locker-link'):''}</h3>${slot(t)}${rules.doubles?slot(t+2):''}</div>`
  }
  const addresses=info.local?info.addresses:[info.address]
  const address=addr||addresses[0]||info.address
  const waiting=!room.outfits?'旧版房主，装扮仅自己可见':available?'还需要补齐空位':canStart(room)?'双方准备就绪':'等待玩家准备'
  return panel('MATCH ROOM','对战房间',`<div class="room-line">
    <div class="code"><small>房间码</small><b>${room.code}</b></div>
    <div class="copy-address">${icon('Wifi',17)}
    ${addresses.length>1?`<select id="address" aria-label="房主地址" data-select="address">${addresses.map(a=>`<option value="${esc(a)}" ${a===address?'selected':''}>${esc(a)}</option>`).join('')}</select>`:`<span>${esc(address)}</span>`}
    </div>${button('copy','复制邀请链接','Copy','light')}
  </div>
  <div class="room-config">
    ${modePicker(rules,!host)}${scorePicker(rules,!host)}
    <div class="room-venue">${host?square('venue:-1','前一球场','ChevronLeft',17):''}${vicon(rules.venue,19)}<b>${venues[rules.venue]}</b>${host?square('venue:1','后一球场','ChevronRight',17):''}</div>
  </div>
  <div class="lineup">${team(0)}<i class="vs">VS</i>${team(1)}</div>
  <div class="bottom-bar"><div><span class="pin"></span>${waiting}</div><div>
    ${host?(available?button('fill','补齐机器人','Bot','secondary'):'')+button('startNet','开始比赛','Play','primary',!canStart(room)):
      button('ready',me.ready?'取消准备':'准备',me.ready?'RotateCcw':'Check',me.ready?'secondary':'primary')}
  </div></div>`,'lobby-panel','exitRoom')
}
export function paused(session:Session,remote:boolean,training=false) {
  return panel('TIME OUT',training?'训练暂停':remote?'比赛菜单':'已暂停',`
  ${remote?'<p class="note">其他玩家仍在比赛中，房主可以暂停全场。</p>':''}
  <div class="stack">
    ${button('resume',training?'继续训练':'继续比赛','Play')}
    ${button('help','操作指南','Keyboard','secondary')}
    ${button('settings','游戏设置','Settings','secondary')}
    ${training?button('train-finish','结束并统计','Check','neutral'):session.online?button('backRoom',remote?'退出房间':'返回房间',remote?'LogOut':'ArrowLeft','neutral'):button('again','重新开始','RotateCcw','secondary')+button('quit','返回主菜单','House','neutral')}
  </div>`,'small-panel','resume')
}
export function confirmPanel(title:string,message:string,act:string) {
  return panel('CONFIRM',title,`<p class="note">${esc(message)}</p>
    <div class="actions">${button('dismiss','取消',undefined,'neutral')}${button(act,'确认','Check')}</div>`,'small-panel')
}
export function waiting(title:string,note:string) {
  return panel('LOCAL NETWORK',title,`<p class="note">${esc(note)}</p><div class="actions">${button('exitRoom','退出房间','LogOut','neutral')}</div>`,'small-panel','')
}
export function results(session:Session,s:State,host:boolean){
  const me=teamOf(session.me),other=1-me,win=me===s.winner
  const shared=session.second!==-1&&teamOf(session.second)!==me
  const title=shared?(s.winner===0?'蓝队获胜':'橙队获胜'):win?'比赛胜利':Math.abs(s.score[0]-s.score[1])<=2?'惜败':'再接再厉'
  function teamLine(t:number){
    return `<div class="final-team team${t}"><b>${t===0?'蓝队':'橙队'}</b><strong>${s.score[t]}</strong><span>${session.seats.filter((_,i)=>teamOf(i)===t).map(p=>esc(p.name)).join(' / ')}</span></div>`
  }
  return panel('FULL TIME',title,`<div class="final-score">${teamLine(me)}
    <div class="winner">${icon('Trophy',42,1.75)}<em>VS</em></div>${teamLine(other)}</div>
    <div class="stats">${[['用时',duration(s.elapsed)],['最长回合',s.best+' 拍'],['我方杀球',s.smashes[me]+' 次'],['最快球速',Math.max(...s.topSpeed)+' km/h']].map(([key,v])=>`<div><small>${key}</small><b>${v}</b></div>`).join('')}</div>
    <div class="actions">${session.online?
      button('exitRoom','退出房间','LogOut','neutral')+(host?button('resetNet','返回房间','ArrowRight'):'<span class="note">等待房主返回房间</span>'):
      button('home','主菜单','House','neutral')+button('again','再来一局','RotateCcw')}</div>`,'result-panel','')
}
export function copyPanel(link:string) {
  return panel('INVITATION','邀请链接',`<p class="note">复制下面的链接，让同一局域网的朋友在电脑浏览器中打开。</p>
    <input id="linktext" readonly value="${esc(link)}"><div class="actions">${button('dismiss','完成','Check')}</div>`,'copy-panel')
}
