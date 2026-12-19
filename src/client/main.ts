import './main.css'
import { Fitting, sameOutfit } from '../game/outfit'
import { wardrobe, portraits, syncPicker, enableFitting } from './wardrobe'
import { Stage } from '../visuals/stage'
import { Match } from '../game/sim'
import { Training } from '../game/training'
import { TrainingCenter } from '../game/training-center'
import * as practice from './training'
import { STEP, teamOf, userName, type Rules, type Skill, type Input, type Seat } from '../game/model'
import { parseInvite } from '../game/protocol'
import { localSeats, readPrefs, savePrefs, type Session, offline } from './prefs'
import { Keyboard } from './input'
import { Sound } from './audio'
import { Link } from './net'
import { HUD } from './hud'
import * as view from './ui'

const get=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
const prefs=readPrefs()
const gym=new TrainingCenter({
  read:key=>JSON.parse(localStorage.getItem(key)??'null'),
  save:(key,data)=>localStorage.setItem(key,JSON.stringify(data))
})
const sound=new Sound(prefs.sound,prefs.realHits)
const ui=get('ui'),popup=get('popup'),loading=get('loading'),canvas=get<HTMLCanvasElement>('court')
type Page='home'|'lan'|'room'|'game'|'result'
type Modal='wardrobe'|'setup'|'help'|'profile'|'pause'|'settings'|'confirm'|'copy'|'training'|'training-log'
let stage:Stage
let page:Page='home'
let fitting:Fitting|undefined
let dialogs:Modal[]=[]
let question='',explanation='',after=''
let session:Session|undefined,solo:Match|undefined,hud:HUD|undefined
let round=-1,localPause=false
let prev=0,remain=0,lastNet=0,toastTimer=0
let address='',invite='',copyLink=''
let wasReady=false
let busyUntil=0
const net=new Link(onNetwork)
const keys=new Keyboard(input)
const isHost=()=>net.room?.host===net.id
const topDialog=()=>dialogs[dialogs.length-1]
const locked=()=>!!(localPause||dialogs.length||session?.online&&(!net.online||net.room?.paused||net.room?.waiting.length))
const remember=()=>savePrefs(prefs)
const currentRules=()=>page==='room'&&net.room?net.room.rules:prefs.rules

function toast(text:string){
  const el=get('toast');el.textContent=text;el.classList.add('shown')
  clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>el.classList.remove('shown'),3000)
}
function input(which:number,cmd:Input){
  if(!session||page!=='game')return
  const i=which===0?session.me:session.second
  if(i<0)return
  if(solo instanceof Training&&solo.s.phase==='serve'&&cmd.hit)cmd={...cmd,hit:''}
  if(solo)solo.setInput(i,cmd)
  if(session.online&&net.online&&which===0)net.send({type:'input',input:cmd,round})
}
function shutdown(){
  keys.reset();session=undefined;hud?.remove();hud=undefined;solo=undefined
  round=-1;remain=0;localPause=false
}
function start(sessionData:Session,resetSound=true,training?:Training){
  shutdown()
  page='game';session=sessionData;dialogs=[]
  if(!session.online)solo=training??new Match(session.rules,session.seats)
  else round=net.room!.round
  ui.innerHTML='';popup.innerHTML=''
  keys.setup(session.second,prefs.assist)
  prev=performance.now()
  if(resetSound)sound.start()
  hud=new HUD(get('hud'),session,prefs)
  if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
  redrawPopup()
}
function startTraining(){
  const t=gym.start(prefs.rules.venue)
  start({me:0,seats:t.seats,rules:t.rules,second:-1,online:false},true,t)
}
function quick(){
  start({me:0,seats:localSeats(prefs),rules:{...prefs.rules},second:prefs.second,online:false})
}
function resetUI(next:Page){
  page=next;dialogs=[];redraw()
}
function home(){
  shutdown()
  net.leave();invite=address='';busyUntil=0;wasReady=false
  resetUI('home')
  if(location.hash)try{history.replaceState(null,'',location.pathname+location.search)}catch{}
}
function redraw(){
  if(page==='home')ui.innerHTML=view.home(prefs)
  else if(page==='lan')ui.innerHTML=view.lan(prefs,net.info,invite)
  else if(page==='room'&&net.room)ui.innerHTML=view.lobby(net.room,net.id,net.info,address)
  else if(page==='result'&&session){
    const state=solo?.s||net.latest
    if(solo instanceof Training)ui.innerHTML=practice.result(gym,solo)
    else if(state)ui.innerHTML=view.results(session,state,isHost())
  }
  redrawPopup()
}
function menu(which:Modal){
  if(topDialog()!==which)dialogs.push(which)
  keys.reset();redrawPopup()
  if(which==='profile')get<HTMLInputElement>('name')?.select()
  if(which==='copy')get<HTMLInputElement>('linktext')?.select()
}
function confirm(title:string,body:string,action:string) {
  question=title;explanation=body;after=action;menu('confirm')
}
function redrawPopup(){
  let text=''
  const dialog=topDialog(),room=net.room
  if(dialog==='confirm')text=view.confirmPanel(question,explanation,after)
  else if(net.resuming)text=view.waiting('正在重连','房间位置暂时保留，连接恢复后将自动回到比赛。')
  else if(session?.online&&room?.waiting.length&&page==='game')text=view.waiting('等待重连',room.waiting.join('、')+' 暂时离线，比赛已暂停。超时后将由机器人接替。')
  else if(session?.online && page==='game' && room?.paused && !isHost())text=view.waiting('房主已暂停','请等待房主继续比赛。')
  else if(dialog==='wardrobe'&&fitting)text=wardrobe()
  else if(dialog==='training')text=practice.menu(gym)
  else if(dialog==='training-log')text=practice.log(gym)
  else if(dialog==='setup')text=view.setup(prefs)
  else if(dialog==='help')text=view.help(prefs)
  else if(dialog==='settings')text=view.settings(prefs)
  else if(dialog==='profile')text=view.profile(prefs)
  else if(dialog==='copy')text=view.copyPanel(copyLink)
  else if(dialog==='pause'&&session)text=view.paused(session,session.online&&!isHost(),solo instanceof Training)
  ui.inert=!!text;get('hud').inert=!!text
  if(dialog!=='wardrobe')fitting=undefined
  popup.innerHTML=text
  const me=net.room?.seats.findIndex(s=>s?.id===net.id)??0
  portraits(ui,prefs.outfit,me,net.room?.seats)
  portraits(popup,prefs.outfit,0)
  ui.hidden=!!fitting
  if(fitting&&get('turn-model'))enableFitting(popup,fitting)
}
function pause(){
  if(page!=='game'||!session||locked())return
  if(!session.online)localPause=true
  else if(isHost() && net.room){net.room.paused=true;net.send({type:'pause',paused:true})}
  menu('pause')
}
function resume(){
  if(page!=='game'||!session)return
  dialogs=[];localPause=false;keys.reset()
  if(session.online&&isHost()&&net.room){net.room.paused=false;net.send({type:'pause',paused:false})}
  prev=performance.now();redrawPopup()
}
function dismiss(){
  if(topDialog()==='pause'){resume();return}
  if(topDialog()==='training-log'&&gym.clearing){gym.select('train-cancel');redrawPopup();return}
  if(dialogs.length){dialogs.pop();redrawPopup();return}
  if(locked())return
  if(page==='game')pause()
  else if(page==='room'||page==='result'&&session?.online)askToLeave()
  else if(page!=='home')home()
}
function finish(){
  if(!session||page!=='game')return
  keys.reset();hud?.remove();hud=undefined;dialogs=[]
  localPause=false
  if(solo instanceof Training)gym.record(solo)
  resetUI('result')
}
function frame(now:number){
  requestAnimationFrame(frame)
  if(page!=='game' && now-prev<(!fitting&&(dialogs.length || page!=='home') ? 84 : 31))return
  if(page==='game' && locked() && (localPause || net.room?.paused || net.room?.waiting.length) && now-prev<68)return
  const elapsed=Math.min(Math.max(0,(now-prev)/1000),.14)
  prev=now
  if(fitting){
    stage.home(elapsed,currentRules(),{fitting,x:.235,y:.436,height:Math.min(.708,innerWidth*.414/innerHeight)})
    return
  }
  const room=net.room
  stage.lineup(prefs.outfit,session?.me??room?.seats.findIndex(s=>s?.id===net.id)??0,room?.seats)
  if(!session || (page!=='game'&&page!=='result')){
    stage.home(elapsed,currentRules());return
  }
  if(solo&&!localPause&&page==='game'){
    remain+=elapsed
    while(remain>=STEP){solo.step();remain-=STEP}
  }
  if(session.online&&page==='game'&&now-lastNet>255&&net.online&&!locked()){keys.heartbeat();lastNet=now}
  const s=solo?.s||net.sample(now)
  if(!s)return
  const freeze=localPause||!!(session.online&&(!net.online||net.room?.paused||net.room?.waiting.length))
  const training=solo instanceof Training?solo:undefined
  stage.game(s,session.rules,session.me,freeze?0:elapsed,session.second,training)
  if(page==='game'){
    hud?.draw(stage,s,prefs,net.info.ping,training,net.stalled)
    sound.observe(s,teamOf(session.me),training)
    if(s.phase==='end')finish()
  }
}
function onNetwork(kind:string,detail?:string){
  if(kind==='rooms'){
    const list=get('rooms')
    if(page==='lan'&&list)list.innerHTML=view.roomList(net.info)
    return
  }
  if(kind==='frame')return
  if(kind==='error'){busyUntil=0;toast(detail||'连接失败');return}
  if(kind==='disconnect'){keys.reset();redrawPopup();return}
  if(kind==='left'){home();if(detail)toast(detail);return}
  if(kind==='hello'){
    if(page==='lan'){
      readLanForm();redraw()
    }
    return
  }
  const r=net.room
  if(!r)return
  busyUntil=0
  if(location.hash)try{history.replaceState(null,'',location.pathname)}catch{}
  if(r.status==='lobby'){
    if(session)shutdown()
    if(page!=='room'){dialogs=[];address=''}
    if(fitting&&r.seats[fitting.at]?.id!==net.id)dialogs=[]
    const ready=r.seats.find(p=>p?.id===net.id)?.ready||false
    if(wasReady&&!ready&&!isHost()&&page==='room')toast('阵容或规则有变，请重新准备')
    wasReady=ready;page='room';redraw();return
  }
  const me=r.seats.findIndex(p=>p?.id===net.id)
  if(me<0)return
  const lineup=r.seats as Seat[]
  if(!session||round!==r.round){
    start({me,seats:lineup,rules:r.rules,second:-1,online:true},r.status!=='ended')
  }else if(session.seats.some((p,i)=>p.id!==lineup[i].id)) {
    session.seats=lineup
    hud?.remove()
    if(page==='game')hud=new HUD(get('hud'),session,prefs)
  }
  if(r.paused&&isHost()&&!dialogs.length)dialogs=['pause']
  if(r.waiting.length)keys.reset()
  if(page==='result')redraw();else redrawPopup()
}
function changeRules(patch:Partial<Rules>){
  const rules={...currentRules(),...patch}
  if(page==='room'){
    if(isHost())net.send({type:'rules',rules})
    return
  }
  if(page==='lan')readLanForm()
  prefs.rules=rules
  if(!rules.doubles&&prefs.second===2)prefs.second=1
  remember();redraw()
}
function readLanForm(){
  const name=get<HTMLInputElement>('name'),field=get<HTMLInputElement>('invite')
  if(name && name.value.trim()){prefs.name=userName(name.value);remember()}
  if(field)invite=field.value.trim()
}
function joinLan(value:string,selected=-1) {
  readLanForm()
  const item=net.info.rooms[selected]
  const parsed=item?{address:item.address,code:item.code}:parseInvite(value.trim()||invite)
  if(!parsed){toast('输入有效的邀请链接、6 位房间码或局域网 IP');return}
  const match=net.info.rooms.find(r=>r.code===parsed.code)
  const dest=parsed.address||match?.address||net.info.address||location.host
  if(!dest){toast('请粘贴房主分享的完整邀请链接');return}
  if(offline()){
    location.href='http://'+dest+'/'+(parsed.code?'#join='+parsed.code:'')
    return
  }
  if(!parsed.code){net.browse(dest);return}
  if(Date.now()<busyUntil)return
  busyUntil=Date.now()+2200
  net.request({type:'join',name:prefs.name,code:parsed.code,outfit:prefs.outfit},dest)
}
function openLAN(prefill=''){
  invite=prefill;resetUI('lan');net.browse()
}
function askToLeave(){
  const text=net.room&&isHost()?'如果还有其他玩家，房主将移交给下一位。请保持开房电脑上的程序运行。':'退出后，本局的空位将由机器人接替。'
  if(!net.room||net.room.seats.filter(s=>s&&!s.bot).length===1||page==='result')home()
  else confirm('退出房间？',page==='room'&&!isHost()?'离开后需要重新加入房间。':text,'home')
}
async function copy(){
  const host=address||(net.info.local?net.info.addresses[0]:net.info.address)
  if(!host||host.startsWith('127.')||host.startsWith('localhost')) {
    toast('没有可用的局域网地址，请连接 Wi-Fi 或有线网络');return
  }
  const link=copyLink='http://'+host+'/#join='+net.room!.code
  try{
    if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(link)
    else {
      const box=document.createElement('textarea')
      box.value=link;box.style.cssText='position:fixed;left:-1000px;top:0;';document.body.appendChild(box)
      box.select()
      const ok=document.execCommand('copy')
      box.remove()
      if(!ok)throw Error('clipboard unavailable')
    }
    toast('邀请链接已复制，同一局域网内打开即可加入')
  }catch{menu('copy')}
}
function toggleSound(){
  prefs.sound=!prefs.sound
  sound.mute(!prefs.sound)
  if(prefs.sound)sound.click()
  remember()
  if(page==='home')ui.innerHTML=view.home(prefs)
  redrawPopup()
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen()
    else throw Error()
  }catch{toast('可使用电脑窗口的全屏按钮切换显示模式')}
}

function action(code:string){
  const [act,val]=code.split(':'),n=Number(val)
  switch(act){
    case 'wardrobe':{
      const room=net.room, at=room?.seats.findIndex(s=>s?.id===net.id)??0
      if(page!=='home'&&!(page==='room'&&room?.outfits&&room.status==='lobby'&&net.online&&at>=0))return
      fitting=new Fitting(room?.seats[at]?.outfit??prefs.outfit,at)
      menu('wardrobe')
      break
    }
    case 'wear-save':{
      if(!fitting)return
      const room=net.room, current=room?.seats[fitting.at]?.outfit
      if(room&&(!net.online||room.status!=='lobby'||room.seats[fitting.at]?.id!==net.id))return
      prefs.outfit=fitting.draft
      if(!remember())toast('存储不可用，装扮仅本次有效')
      if(room?.outfits&&(!current||!sameOutfit(current,prefs.outfit)))net.send({type:'dress',outfit:prefs.outfit})
      dismiss()
      break
    }
    case 'home':home();break
    case 'mode':changeRules({doubles:n===1});break
    case 'venue':changeRules({venue:((currentRules().venue+n+3)%3) as 0|1|2});break
    case 'target':changeRules({target:([5,11,21] as const)[n]});break
    case 'second':prefs.second=n===1?1:n===2?2:-1;remember();redraw();break
    case 'start':case 'again':quick();break
    case 'training':if(page==='result')home();menu('training');break
    case 'train-log':menu('training-log');break
    case 'train-start':case 'train-retry':startTraining();break
    case 'train-next':
      if(solo instanceof Training&&solo.stars&&gym.level<gym.unlocked){
        gym.level++;startTraining()
      }
      break
    case 'train-finish':
      if(solo instanceof Training&&localPause){solo.finish();finish()}
      break
    case 'lan':openLAN();break
    case 'browse':readLanForm();net.browse(net.info.address);toast('正在刷新房间列表');break
    case 'join':joinLan('');break
    case 'pick':joinLan('',n);break
    case 'create':
      if(Date.now()<busyUntil)return
      readLanForm();busyUntil=Date.now()+2000
      net.request({type:'create',name:prefs.name,rules:prefs.rules,outfit:prefs.outfit})
      break
    case 'ready':wasReady=false;net.send({type:'ready',ready:!net.room?.seats.find(p=>p?.id===net.id)?.ready});break
    case 'fill':net.send({type:'fill',level:2});break
    case 'bot':net.send({type:'bot',level:2,at:n});break
    case 'remove':net.send({type:'bot',level:0,at:n});break
    case 'move':net.send({type:'move',at:n});break
    case 'kick':confirm('移出房间？','将 '+(net.room?.seats[n]?.name||'该玩家')+' 移出当前房间。','removePeer:'+n);break
    case 'removePeer':dialogs=[];net.send({type:'kick',at:n});redrawPopup();break
    case 'startNet':net.send({type:'start'});break
    case 'resetNet':net.send({type:'reset'});break
    case 'copy':void copy();break
    case 'backRoom':if(isHost())confirm('返回房间？','将结束当前比赛，所有玩家回到房间。','resetNet');else askToLeave();break
    case 'exitRoom':askToLeave();break
    case 'profile':case 'settings':case 'help':case 'setup':menu(act);break
    case 'saveName':
      prefs.name=userName(get<HTMLInputElement>('name').value)
      remember();dialogs=[];redraw();break
    case 'switch':
      if(val==='sound')toggleSound()
      else if(val==='assist'||val==='labels'||val==='cues'||val==='fx'||val==='realHits'){
        prefs[val]=!prefs[val]
        if(val==='assist')keys.setAssist(prefs.assist)
        if(val==='realHits')sound.setHitSound(prefs.realHits)
        remember();redrawPopup()
      }
      break
    case 'camera':prefs.camera=n as 0|1;remember();redrawPopup();break
    case 'quality':prefs.quality=n as 0|1|2;remember();redrawPopup();break
    case 'dismiss':dismiss();break
    case 'pause':pause();break
    case 'resume':resume();break
    case 'quit':confirm('结束比赛？','当前比分不会保留。','home');break
    case 'full':void fullscreen();break
    case 'sound':toggleSound();break
    default:
      if(fitting&&act.startsWith('wear-')){fitting.select(act);syncPicker(popup,fitting)}
      else if(act.startsWith('train-')){gym.select(act);redrawPopup()}
  }
}
function listeners(){
  window.addEventListener('pointerdown',()=>sound.unlock(),{passive:true})
  document.addEventListener('click',ev=>{
    if(!(ev.target instanceof Element))return
    const btn=ev.target.closest<HTMLButtonElement>('button[data-act]')
    if(btn&&!btn.disabled) {
      if(!['sound','switch:sound','switch:realHits'].includes(btn.dataset.act!))sound.click()
      action(btn.dataset.act!)
    }else if(ev.target.classList.contains('veil')&&dialogs.length&&topDialog()!=='pause')dismiss()
  })
  document.addEventListener('change',ev=>{
    const el=ev.target
    if(!(el instanceof HTMLSelectElement)||!el.dataset.select)return
    const [act,raw]=el.dataset.select.split(':'),index=Number(raw)
    if(act==='address')address=el.value
    else if(act==='localbot'){prefs.bots[index]=Number(el.value) as Skill;remember();redraw()}
    else if(act==='bot')net.send({type:'bot',level:Number(el.value) as Skill,at:index})
  })
  window.addEventListener('keydown',e=>{
    if(e.isComposing)return
    sound.unlock()
    if(e.code==='Escape'){e.preventDefault();if(!e.repeat)dismiss();return}
    if(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement){
      if(e.code==='Enter' && e.target instanceof HTMLInputElement) {
        e.preventDefault()
        if(topDialog()==='profile')action('saveName')
        else if(page==='lan'&&e.target.id==='invite')action('join')
      }
      return
    }
    if(fitting&&(e.code==='ArrowLeft'||e.code==='ArrowRight')){
      e.preventDefault()
      fitting.turn(e.code==='ArrowLeft'?-.2:.2)
    }
    if(dialogs.length)return
    if(page==='game'){
      if(locked())return
      if(e.code==='KeyP'&&!e.repeat){pause();return}
      if(e.code==='KeyV'&&!e.repeat&&session?.second===-1){prefs.camera=prefs.camera===0?1:0;remember();toast(prefs.camera?'全场镜头':'跟随镜头');return}
      keys.event(e,true)
    }else if(page==='home'&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
      if(e.code==='KeyH'){menu('help');return}
      if(e.code==='Enter'&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();quick()}
    }
  })
  window.addEventListener('keyup',e=>{if(page==='game')keys.event(e,false)})
  window.addEventListener('blur',()=>keys.reset())
  document.addEventListener('visibilitychange',()=>{
    keys.reset()
    if(document.hidden && page==='game' && solo && !localPause)pause()
    prev=performance.now()
  })
  document.addEventListener('fullscreenchange',()=>{if(page==='home')redraw()})
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(page==='game'&&solo)pause();toast('图形设备暂时不可用，正在恢复…')})
  canvas.addEventListener('webglcontextrestored',()=>{stage.resize();toast('画面已恢复')})
}
function boot(){
  try{
    stage=new Stage(canvas,prefs,window,prefs.outfit)
    listeners()
    stage.home(.016,prefs.rules)
    const code=new URLSearchParams(location.hash.slice(1)).get('join')?.toUpperCase()
    if(code&&parseInvite(code)?.code){openLAN(code)}
    else {redraw();if(!offline()&&net.restore())redrawPopup()}
    requestAnimationFrame(now=>{
      prev=now-32;frame(now)
      loading.classList.add('done')
    })
  }catch(err) {
    console.error(err)
    loading.innerHTML=`<div><b>FEATHER <em>RUSH</em></b><p>无法初始化 3D 画面，请用支持 WebGL 2 的桌面浏览器打开，并开启图形加速。</p>
      <br><button class="btn primary" id="retry">重新加载</button></div>`
    get('retry').onclick=()=>location.reload()
  }
}
requestAnimationFrame(boot)
