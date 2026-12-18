import { arc } from './flight'
import { clamp, STEP, type Reason, type Rules, type Seat, type Team, type Player, type Shot, type Stroke } from './model'
import { Match } from './sim'
import { canReach, diveTarget, jumpWindow, strokeName } from './technique'

export const drills = ['clear','drop','jump','feint','dive'] as const
export type Drill = typeof drills[number]
export type Exercise = Drill | 'free' | 'target'
export type Plan = {mode:'free'; pace:0|1|2} | {mode:'skill'; skill:Drill} | {mode:'target'} | {mode:'stage'; level:number}
export const drillNames:Record<Exercise,string> = {
  free:'自由训练', clear:'高远球', drop:'吊球', jump:'跳杀', feint:'假杀真吊', dive:'扑救', target:'落点挑战'
}
export const paceNames = ['舒缓','标准','快速']
export const drillBalls = 10, targetBalls = 12
export const levels:ReadonlyArray<{title:string; sequence:Exercise[]; stars:[number,number,number]}> = [
  {title:'后场高远',sequence:['clear'],stars:[3,6,9]},
  {title:'前后调动',sequence:['clear','drop'],stars:[4,7,9]},
  {title:'起跳重扣',sequence:['jump'],stars:[4,7,9]},
  {title:'虚实结合',sequence:['feint','jump','jump','feint'],stars:[5,7,10]},
  {title:'飞身救险',sequence:['dive'],stars:[5,8,10]},
  {title:'四角制胜',sequence:['target'],stars:[6,8,10]}
]
export const targetName = (zone:Zone) => (zone.x<0?'左':'右')+(zone.z < -3.5?'后场':'前场')
export const levelName = (i:number) => '第 '+(i+1)+' 关'
export type Zone = {x:number;z:number;radius:number}
export type TrainingStats = {
  attempts:number; contacts:number; returns:number; perfect:number; success:number
  best:number; streak:number; score:number; centers:number; saves:number
}
export const emptyStats = (): TrainingStats => ({
  attempts:0,contacts:0,returns:0,perfect:0,success:0,best:0,streak:0,score:0,centers:0,saves:0
})
export const rate = (part:number,total:number) => total ? Math.round(100*part/total)+'%' : '—'
export type Feedback = {good:boolean; message:string; points:number}
export function gradeTarget(zone:Zone, x:number, z:number) {
  const distance=Math.hypot(x-zone.x,z-zone.z)
  return distance>zone.radius+1e-6 ? 0 : distance<=zone.radius*.45+1e-6 ? 150 : 100
}

function matches(drill:Exercise,p:Player,stroke:Stroke) {
  if(drill==='free')return true
  if(drill==='clear'||drill==='drop')return stroke===drill&&!p.technique
  return p.technique===drill
}

// The coach is driven by the feed script. It never chases the player's return.
// Every other rule (including net clearance, reach, stamina and recovery) is
// evaluated by Match. A shot is graded only after the shuttle lands.
export class Training extends Match {
  readonly stats=emptyStats()
  readonly marks:boolean[]=[]
  readonly seats:Seat[]
  readonly count:number
  exercise:Exercise='free'
  zone?:Zone
  feedback?:Feedback
  private targetOrder:number[]=[]
  private prevZone=-1
  private first=true
  private side=1
  constructor(readonly course:Plan, venue:Rules['venue'], private random:()=>number=Math.random) {
    const seats=['我','陪练'].map((name,i):Seat=>({id:'training-'+i,bot:0,name,ready:true,online:true}))
    super({target:11,doubles:false,venue},seats,false,Math.floor(random()*0xffffffff))
    this.seats=seats
    this.count=course.mode==='free'?0:course.mode==='target'?targetBalls:drillBalls
    this.controls[1].input.assist=false
    Object.assign(this.s.players[0],{x:0,z:3.55})
    Object.assign(this.s.players[1],{x:0,z:-3.65})
    this.side=random()<.5?-1:1
    this.prepare()
  }
  get title() {
    const p=this.course
    if(p.mode==='stage')return levelName(p.level)+' · '+levels[p.level].title
    return drillNames[p.mode==='skill'?p.skill:p.mode]
  }
  get complete(){return this.count>0&&this.stats.attempts===this.count}
  get stars(){
    if(!this.complete||this.course.mode!=='stage')return 0
    return levels[this.course.level].stars.filter(n=>this.stats.success>=n).length
  }
  get pace(){return this.course.mode==='free'?this.course.pace:1}
  get wait(){return this.first?1.25:[.68,.4,.25][this.pace]}
  get ballNumber(){return this.stats.attempts+(this.feedback?0:1)}
  get objective(){
    if(this.zone)return targetName(this.zone)+' · '+(this.zone.z < -3.5?'高远':'吊球')
    return this.exercise==='free'?'自由回球':drillNames[this.exercise]
  }
  get button():Shot {
    if(this.zone)return this.zone.z < -3.5?'clear':'drop'
    if(this.exercise==='clear'||this.exercise==='drop')return this.exercise
    if(this.exercise==='jump'||this.exercise==='feint')return 'smash'
    return 'auto'
  }
  get cue(){
    const s=this.s, p=s.players[0], f=s.flight
    if(s.phase!=='rally'||s.last!==1||!f||p.dive||p.recovery)return false
    if(this.button==='smash')return jumpWindow(s,p)
    const left=f.duration-f.time
    if(this.exercise==='dive')return left<.51&&left>.075
    if(this.exercise==='free')return left<.53||canReach(p,s.ball)||!!diveTarget(s,p,true)
    return left<.61
  }
  instruction(keys=false){
    const button=this.button
    if(this.zone){
      const left=this.zone.x<0, deep=button==='clear'
      if(keys)return (left?'A':'D')+' + '+(deep?'J 高远':'K 吊球')
      return (deep?'高远键':'吊球键')+(left?'向左滑':'向右滑')
    }
    if(this.exercise==='feint')return keys?'按 I 假杀真吊':'从「跳杀」向下滑'
    if(this.exercise==='dive')return keys?'松开方向键，按空格扑救':'松开摇杆，点击「击球」'
    if(button==='smash')return keys?'按 L 跳杀':'点击「跳杀」'
    if(button==='drop')return keys?'按 K 吊球':'点击「吊球」'
    if(button==='clear')return keys?'按 J 高远':'点击「高远」'
    return keys?'按空格或选择球路':'选择球路回击'
  }
  // Each group of four contains all corners. Do not repeat a corner across groups.
  private nextZone():Zone {
    if(!this.targetOrder.length){
      this.targetOrder=[0,1,2,3]
      for(let i=3;i>0;i--){
        const j=Math.floor(this.random()*(i+1))
        const t=this.targetOrder[i];this.targetOrder[i]=this.targetOrder[j];this.targetOrder[j]=t
      }
      if(this.targetOrder[3]===this.prevZone)this.targetOrder.reverse()
    }
    const i=this.prevZone=this.targetOrder.pop()!
    return {x:(i%2?1:-1)*(this.course.mode==='stage'?2.03:1.97),z:i<2?-1.47:-5.83,radius:this.course.mode==='stage'?.49:.62}
  }
  private prepare(){
    const {s,course,stats}=this, trainee=s.players[0]
    if(course.mode==='stage'){
      const sequence=levels[course.level].sequence
      this.exercise=sequence[stats.attempts%sequence.length]
    }else this.exercise=course.mode==='skill'?course.skill:course.mode
    this.zone=this.exercise==='target'?this.nextZone():undefined
    this.feedback=undefined
    this.side*=-1
    s.timer=0; s.phase='serve'; s.flight=null; s.serve=1; s.receive=0; s.last=-1
    s.combo=0; s.reason=''; s.chase=-1
    const coach=s.players[1]
    s.ball={x:coach.x+.39,y:1.02,z:coach.z+.375}
    trainee.timing=trainee.technique=''
    trainee.stamina=100
  }
  // Start in the coach's hand. A short toss reaches the same launch
  // position on every device, including the faster multi-shuttle tempo.
  private toss(){
    const {s}=this, coach=s.players[1]
    const dt=Math.min(this.wait,.32)
    const u=clamp((s.timer-this.wait+dt)/dt,0,1)
    s.ball.x=coach.x+.39-.07*u
    s.ball.y=1.02+(this.exercise==='dive'?1.08:.82)*u+8.9*dt*dt*u*(1-u)
    s.ball.z=coach.z+.375+.015*u
  }
  private feed(){
    const {s,exercise,side}=this, coach=s.players[1]
    const random=this.random
    let stroke:Stroke='clear',x=side*(.36+random()*1.1),z=4.1+random()*.62,time=1.53
    if(exercise==='free'){
      const short=this.stats.attempts%3===1
      const spread=[1.24,1.83,2.28][this.pace]
      x=(random()*2-1)*spread
      z=short?1.45+random()*.9:3.75+random()*2.35
      stroke=short?'drop':'clear'
      time=(short?.99:1.55)+[.13,0,-.17][this.pace]
    }else if(exercise==='dive'){
      stroke='drop'; x=1.86*side; z=3.19; time=.86
    }
    this.first=false
    this.launch(coach,arc({...s.ball},{x,y:0,z},time,stroke,1))
    // Hold the central ready position for a side dive. Manual movement still
    // works and may turn a dive into an ordinary return.
    if(exercise==='dive')this.controls[0].think=s.flight!.duration
  }
  protected override point(_winner:Team, reason:Reason){
    const {s,stats,zone}=this
    const f=s.flight!,contact=f.by===0, landed=contact&&reason==='land'
    const points=zone&&landed?gradeTarget(zone,s.ball.x,s.ball.z):0
    const good=landed&&(zone?points>0:matches(this.exercise,s.players[0],f.stroke))
    stats.attempts++
    if(contact){
      stats.contacts++
      if(s.players[0].technique==='dive')stats.saves++
      else if(s.players[0].timing==='perfect')stats.perfect++
    }
    if(landed)stats.returns++
    if(good)stats.success++
    if(this.count)this.marks.push(good)
    if(points===150)stats.centers++
    stats.score+=points
    stats.streak=landed?stats.streak+1:0
    stats.best=Math.max(stats.best,stats.streak)
    const message=!contact?'未接到球':reason==='net'?'回球下网':!landed?'回球出界':
      zone?(points===150?'正中靶心':points?'命中目标':'偏离目标'):
      good?(this.exercise==='free'?'好球':drillNames[this.exercise]+'成功'):'打成了'+strokeName(s)
    this.feedback={good,message,points}
    s.phase='point';s.timer=0;s.reason=reason;s.chase=-1
    for(const p of s.players)p.vx=p.vz=p.dash=0
  }
  override step(){
    if(this.s.phase==='end')return
    super.step()
    const s=this.s
    if(s.phase==='serve'){
      this.toss()
      if(s.timer>=this.wait)this.feed()
    }
    if(s.phase!=='point')return
    // Bring the player back between feeds, without interrupting a dive.
    const p=s.players[0]
    if(!p.dive){
      const d=Math.hypot(p.x,3.55-p.z)
      const move=Math.min(1,6*STEP/Math.max(.001,d))
      p.vx=-p.x*move/STEP;p.vz=(3.55-p.z)*move/STEP
      p.x+=p.vx*STEP;p.z+=p.vz*STEP
    }
    if(s.timer>=[1.18,.92,.7][this.pace]){
      if(this.complete)this.finish()
      else this.prepare()
    }
  }
  finish(){
    this.s.phase='end'
    this.s.timer=0
  }
}
