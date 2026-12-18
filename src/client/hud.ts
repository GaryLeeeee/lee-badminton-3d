import { icon, square, esc, mode, duration, fmt } from './ui'
import { teamOf, reasonText, type State } from '../game/model'
import { canReach, diveTarget, jumpCost, jumpWindow, strokeName, timingText } from '../game/technique'
import type { Prefs, Session } from './prefs'
import type { Stage } from '../visuals/stage'
import type { Training } from '../game/training'

const teamName=['蓝队','橙队']
const key=(v:string)=>`<kbd>${v}</kbd>`
const qs=<E extends HTMLElement=HTMLElement>(parent:HTMLElement,sel:string)=>parent.querySelector<E>(sel)!
const field=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text}
const mark=(el:HTMLElement,flag:boolean)=>{if(el.hidden===flag)el.hidden=!flag}
export class HUD {
  private labels:HTMLElement[]=[]
  private points:HTMLElement[]=[]
  private rows:HTMLElement[]=[]
  private meters:HTMLElement[]=[]
  private time:HTMLElement
  private shots:HTMLElement
  private speed:HTMLElement
  private serve:HTMLElement
  private point:HTMLElement
  private ping:HTMLElement
  private controls:HTMLElement
  private cooldown:HTMLElement
  private assist:HTMLElement
  private lastScore=''
  private lastServe=''
  private lastHits=-1
  private lastSound=true
  constructor(readonly root:HTMLElement,private session:Session,prefs:Prefs) {
    const {rules,seats,me,second,online}=session
    const own=teamOf(me)
    const team=(t:number)=>{
      const roster=seats.filter((_,i)=>teamOf(i)===t).map(player=>esc(player.name)).join(' / ')
      return `<div class="score-strip team${t}" id="side${t}"><i></i><span>${roster}</span><small>${icon('Shuttlecock',16)}</small><b>0</b></div>`
    }
    root.hidden=false
    root.innerHTML=`<aside class="score"><div class="score-label"><em>${mode(rules.doubles)} · ${rules.target} 分制</em><time>00:00</time></div>
    ${team(own)}${team(1-own)}</aside>
    <div class="play-tools"><span id="ping" ${online?'':'hidden'}></span>
      ${square('sound',prefs.sound?'关闭音效':'开启音效',prefs.sound?'Volume2':'VolumeX',19)}
      ${square('pause','菜单 (Esc)','Pause',21)}
    </div>
    <div class="player-labels">${seats.map((seat,i)=>`<div data-i="${i}" class="label team${teamOf(i)} ${i===me?'my-label':i===second?'p2-label':''}">
      ${i===me?(second!==-1?'P1':'我'):i===second?'P2':(seat.bot?icon('Bot',13):'')+esc(seat.name)}</div>`).join('')}</div>
    <div class="rally-info">
      ${(second!==-1?[me,second]:[me]).map((_,i)=>`<div class="energy"><span>${second!==-1?'P'+(i+1)+' ':''}体力</span><i><em></em></i><b>100</b></div>`).join('')}
      <div class="shots" hidden></div><div class="speed" hidden></div>
    </div>
    <div class="point" hidden></div><div class="service-prompt" hidden></div><div class="swing-tip" hidden></div>
    <div class="control-hints">
      <span>${key('WASD')} 移动</span><span>${key('空格')} 击球</span>
      <span>${key('J')} 高远</span><span>${key('K')} 吊球</span><span>${key('L')} 杀球</span><span>${key('I')} 假吊</span>
      <span class="dash">${key('Shift')}<b>冲刺</b></span>
      ${second!==-1?`<span class="p-two">P2　方向键移动 · 回车击球 · , . / 切换球路 · M 假吊</span>`:''}
    </div>`
    this.labels=Array.from(root.querySelectorAll('.label'));this.rows=[qs(root,'#side0'),qs(root,'#side1')]
    this.points=this.rows.map(el=>qs(el,'b'))
    this.meters=Array.from(root.querySelectorAll('.energy'))
    this.time=qs(root,'time');this.serve=qs(root,'.service-prompt');this.point=qs(root,'.point')
    this.speed=qs(root,'.speed');this.shots=qs(root,'.shots')
    this.ping=qs(root,'#ping');this.controls=qs(root,'.control-hints')
    this.cooldown=qs(root,'.dash b');this.assist=qs(root,'.swing-tip')
    this.lastSound=prefs.sound
  }
  private drawTraining(t:Training){
    const {stats,s,feedback}=t
    const free=t.course.mode==='free',target=t.course.mode==='target'
    if(this.lastHits===-1){
      this.lastHits=0
      field(qs(this.root,'.score-label em'),t.title)
      field(qs(this.rows[0],'span'),free?'喂球':'进度')
      field(qs(this.rows[1],'span'),free?'连击':target?'得分':'命中')
      for(const label of this.labels)mark(label,false)
    }
    field(this.points[0],free?String(stats.attempts):t.ballNumber+' / '+t.count)
    field(this.points[1],String(free?stats.streak:target?stats.score:stats.success))
    this.rows[1].classList.toggle('scoring',!!feedback?.good)
    mark(this.assist,!feedback)
    if(!feedback){
      const cue=t.cue
      const p=s.players[0]
      this.assist.classList.toggle('go',cue)
      const hint=s.last===0?strokeName(s)+(p.timing&&p.technique!=='dive'?' · '+timingText[p.timing]:''):
        cue?t.instruction(true):p.recovery||p.dive?'收拍中':'准备接球'
      field(this.assist,t.objective+'　'+hint)
    }
    mark(this.point,!!feedback)
    if(feedback&&this.lastScore!==String(stats.attempts)){
      this.lastScore=String(stats.attempts)
      this.point.className='point team'+(feedback.good?0:1)
      this.point.innerHTML=`<span>第 ${stats.attempts} 球 · 连击 ${stats.streak}</span>
        <strong>${feedback.message}${feedback.points?` <i>+${feedback.points}</i>`:''}</strong>`
    }
  }
  draw(stage:Stage,s:State,prefs:Prefs,ping:number,training?:Training,stalled=false) {
    const {me,seats,second,rules}=this.session
    const own=teamOf(me),serving=s.phase==='serve',point=s.phase==='point',rally=s.phase==='rally'
    field(this.time,duration(s.elapsed))
    this.meters.forEach((bar,n)=>{
      const p=s.players[n?second:me],value=Math.floor(p.stamina??100)
      mark(bar,Number.isFinite(p.stamina))
      field(qs(bar,'b'),String(value))
      qs(bar,'em').style.width=value+'%'
      bar.classList.toggle('low',value<jumpCost)
      field(qs(bar,'span'),(second!==-1?'P'+(n+1)+' ':'')+(p.dive?'扑救':p.recovery?'收拍':'体力'))
    })
    if(!this.ping.hidden)field(this.ping,stalled?'网络波动':ping>=0?ping+' ms':'联机')
    if(this.lastSound!==prefs.sound) {
      const sound=qs(this.root,'[data-act="sound"]')
      sound.innerHTML=icon(prefs.sound?'Volume2':'VolumeX',19)
      sound.setAttribute('aria-label',prefs.sound?'关闭音效':'开启音效')
      sound.title=sound.getAttribute('aria-label')!
      this.lastSound=prefs.sound
    }
    const cool=s.players[me].cool
    field(this.cooldown,cool>0?cool.toFixed(1)+'s':'冲刺')
    this.cooldown.parentElement!.classList.toggle('cooling',cool>0)
    if(training){this.drawTraining(training);return}
    for(let n=0;n<2;n++){
      field(this.points[n],String(s.score[n]))
      this.rows[n].classList.toggle('serving',teamOf(s.serve)===n)
      this.rows[n].classList.toggle('scoring',point&&s.winner===n)
    }
    const orb=stage.project(s.ball.x,s.ball.y,s.ball.z,me)
    const nearBaseline=rally && orb.y>innerHeight*.76 && Math.abs(orb.x-innerWidth*.5)<innerWidth*.36
    this.controls.classList.toggle('avoid',nearBaseline)
    this.assist.classList.toggle('avoid',nearBaseline)
    const placed:{x:number;y:number}[]=[]
    for (const i of [me,...s.players.map(p=>p.i).filter(i=>i!==me)]) {
      const p=s.players[i],label=this.labels[i]
      if(!p||!label)continue
      const local=i===me||i===second
      const {x,y}=stage.project(p.x,p.dive?1.71:2.15,p.z,me)
      const overlaps=placed.some(pt=>Math.abs(x-pt.x)<85&&Math.abs(y-pt.y)<36)
      const nearBall=rally&&Math.abs(x-orb.x)<67&&Math.abs(y-15-orb.y)<47
      const show=prefs.labels && !point&&!nearBall&&!overlaps&&!p.jump&&!(p.swing&&p.reachY>2.1)&&(local||serving||rules.doubles)
      mark(label,show)
      if(show){
        placed.push({x,y});label.style.left=x.toFixed(1)+'px';label.style.top=y.toFixed(1)+'px'
        const badge=serving?(i===s.serve?'发球':i===s.receive?'接发':''):''
        if(label.dataset.badge!==badge){
          label.dataset.badge=badge
          const identity=i===me?(second!==-1?'P1':'我'):i===second?'P2':(seats[i].bot?icon('Bot',13):'')+esc(seats[i].name)
          label.innerHTML=identity+(badge?' · '+badge:'')
        }
      }
    }
    mark(this.point,point)
    const score=s.score.join('-')
    if(point&&s.winner!==-1&&score!==this.lastScore){
      this.lastScore=score
      const t=s.winner
      const title=second!==-1?teamName[t]+'得分':t===own?'我方得分':'对方得分'
      this.point.className='point team'+t
      this.point.innerHTML=`<span>${s.reason?reasonText[s.reason]:''} · ${s.combo} 拍</span><strong>${title} <i>+1</i></strong><b>${s.score[own]} <em>:</em> ${s.score[1-own]}</b>`
    }
    const localServe=s.serve===me||s.serve===second
    const remaining=s.limit?Math.max(0,Math.ceil(s.limit-s.timer)):0
    mark(this.serve,serving)
    const token=[s.serve,remaining,prefs.assist,s.hits,localServe].join('-')
    if(serving&&this.lastServe!==token){
      this.lastServe=token
      const prompt=localServe?`${second!==-1?(s.serve===me?'P1':'P2'):''} 按 ${key(s.serve===me?'空格':'回车')} 发球`:
        `${icon('Shuttlecock',18)} 等待 ${esc(seats[s.serve].name)} 发球`
      const mini=localServe&&s.hits===0?'来球时再按一次击球键回击':''
      this.serve.innerHTML=`<div>${prompt}${remaining>0?`<b>${remaining}s</b>`:''}</div>${mini?'<small>'+mini+'</small>':''}`
    }
    const chase=s.chase,lead=s.players[chase]
    const localChase=chase===me||chase===second
    const jump=lead&&jumpWindow(s,lead), dive=lead&&diveTarget(s,lead,true)
    const windowOpen=rally&&lead&&(jump||dive||canReach(lead,s.ball))
    const tip=!!(rally&&prefs.cues&&localChase&&lead&&!lead.recovery&&!lead.dive&&s.flight&&(s.flight.duration-s.flight.time<.53||windowOpen))
    mark(this.assist,tip)
    if(tip){
      this.assist.classList.toggle('go',!!windowOpen)
      const who=second!==-1?(chase===second?'P2 · ':'P1 · '):''
      const key=chase===second?'回车':'空格'
      field(this.assist,who+(jump?(chase===second?'/ 跳杀 · M 假吊':'L 跳杀 · I 假吊'):key+(dive?'  扑救！':windowOpen?'  击球！':'  准备接球')))
    }
    const active=!!(s.flight&&(rally||point))
    mark(this.shots,active&&s.combo>1)
    mark(this.speed,active&&(s.flight!.time<.83||s.flight?.stroke==='smash'))
    if(active&&this.lastHits!==s.hits){
      this.lastHits=s.hits
      this.shots.innerHTML=`<b>${fmt(s.combo)}</b><span>回合拍数</span>`
      this.speed.classList.toggle('smash',s.flight?.stroke==='smash')
      const prev=s.players[s.last]
      const grade=prefs.cues&&(s.last===me||s.last===second)&&prev.timing
      this.speed.innerHTML=`<strong>${strokeName(s)}${grade?' · '+(prev.technique==='dive'?'极限':timingText[grade]):''}</strong><b>${s.speed}</b><small>km/h</small>`
    }
    this.controls.classList.toggle('fade',rally&&s.hits>4 && !nearBaseline)
  }
  remove(){this.root.hidden=true;this.root.innerHTML=''}
}
