import { drills, drillBalls, levels, targetBalls, Training, rate, type Drill, type Exercise, type Plan } from './training'
import type { Rules } from './model'

export const trainingKey='feather-training-v1'
type Storage = {read(key:string):unknown; save(key:string,value:unknown):void}
export type TrainingAction = 'training' | 'train-start' | 'train-finish' | 'train-retry' | 'train-next' |
  'train-log' | 'train-clear' | 'train-confirm' | 'train-cancel' |
  `train-tab-${Plan['mode']}` | `train-skill-${Drill}` | `train-pace-${0|1|2}` | `train-level-${number}`
export const tabs = {free:'自由训练',skill:'专项训练',target:'落点挑战',stage:'闯关模式'} as const
export const modes=Object.keys(tabs) as Plan['mode'][]
export const tips:Record<Exercise,[string,string]> = {
  free:['陪练连续喂球，长短球交替。','不限球数，暂停后可结束并查看统计。'],
  clear:['等球降到头顶上方，点「高远」。','把球送到对方后场，注意别出界。'],
  drop:['来球靠近时点「吊球」。','轻放到网前，注意别让球下网。'],
  jump:['「跳杀」亮起时，点按起跳扣杀。','抓住高点，普通杀球不计入目标。'],
  feint:['在亮起的「跳杀」键上向下滑。','用扣杀动作把球轻放到网前。'],
  dive:['松开摇杆，看到提示后点「击球」。','从中心向两侧扑救，回到界内才算成功。'],
  target:['按靶区方向滑动，前场吊球，后场高远。','命中得 100 分，正中靶心得 150 分。']
}

export function summary(t:Training){
  const s=t.stats, mode=t.course.mode, stage=t.course.mode==='stage'?t.course.level:-1
  const next=t.stars>0&&stage+1<levels.length
  const headline=stage>=0?(t.stars?'挑战成功':t.complete?'再接再厉':'训练结束'):mode==='target'?s.score+' 分':
    mode==='free'?'成功回球 '+s.returns+' 次':'命中 '+s.success+' / '+s.attempts
  const note=mode==='target'?'命中 '+s.success+' 球，正中靶心 '+s.centers+' 球':
    stage>=0?(!t.complete?'完成全部喂球后评星':next?'已解锁 '+levels[stage+1].title:
      t.stars?'全部关卡已通过':'命中 '+levels[stage].stars[0]+' 球即可过关'):
    mode==='free'?'球数不限，按自己的节奏练习':'用指定动作回到界内才算命中'
  const metrics=[['喂球',s.attempts+' 球'],['命中',s.success+' 球'],['命中率',rate(s.success,s.attempts)],
    ['完美击球率',rate(s.perfect,s.contacts-s.saves)],['最长连击',s.best+' 球'],['成功回球',s.returns+' 球']]
  return {headline,note,next,metrics}
}

function count(n:unknown,max=1e10){
  return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max?n:0
}
function progress(raw?:unknown) {
  const v=(raw&&typeof raw==='object'?raw:{}) as Record<string,unknown>
  const balls=count(v.balls), contacts=count(v.contacts,balls), returns=count(v.returns,contacts)
  const saves=count(v.saves,contacts)
  const stars:number[]=[]
  const ratings=v.stars
  for(let i=0;i<levels.length;i++){
    const open=!i||stars[i-1]>0
    stars.push(open&&Array.isArray(ratings)?count(ratings[i],3):0)
  }
  const best=v.skills
  return {sessions:count(v.sessions,balls),balls,contacts,saves,returns,perfect:count(v.perfect,contacts-saves),
    success:count(v.success,returns),best:count(v.best,returns),high:count(v.high,targetBalls*150),
    stars,skills:drills.map((_,i)=>Array.isArray(best)?count(best[i],drillBalls):0)}
}

// No connection, account or match record is needed. Keep just totals and
// personal bests, and commit once on completion or explicit early finish.
export class TrainingCenter {
  mode:Plan['mode']='free'
  pace:0|1|2=1
  skill:Drill='clear'
  level=0
  data=progress()
  persistent=true
  clearing=false
  improved=false
  private saved=new WeakSet<Training>()
  constructor(private store:Storage){
    try {this.data=progress(store.read(trainingKey))}catch{this.persistent=false}
    this.level=this.unlocked
  }
  get unlocked(){
    const at=this.data.stars.indexOf(0)
    return at<0?levels.length-1:at
  }
  get totalStars(){return this.data.stars.reduce((sum,n)=>sum+n,0)}
  get totals(){
    const d=this.data
    return [['累计训练',d.sessions+' 次'],['总喂球',d.balls+' 球'],['命中率',rate(d.success,d.balls)],
      ['完美击球率',rate(d.perfect,d.contacts-d.saves)],['最长连击',d.best+' 球'],['落点最高分',d.high+' 分']]
  }
  select(action:string){
    if(this.clearing){
      if(action==='train-confirm'){
        this.data=progress()
        this.level=0
        this.persist()
      }
      if(action==='train-confirm'||action==='train-cancel')this.clearing=false
      return
    }
    if(action==='train-clear')this.clearing=true
    for(const mode of modes)if(action==='train-tab-'+mode)this.mode=mode
    for(const name of drills)if(action==='train-skill-'+name)this.skill=name
    for(const pace of [0,1,2] as const)if(action==='train-pace-'+pace)this.pace=pace
    for(let i=0;i<=this.unlocked;i++)if(action==='train-level-'+i)this.level=i
  }
  start(venue:Rules['venue']){
    this.improved=false
    const mode=this.mode
    const course:Plan=mode==='free'?{mode,pace:this.pace}:mode==='skill'?{mode,skill:this.skill}:
      mode==='stage'?{mode,level:Math.min(this.level,this.unlocked)}:{mode}
    return new Training(course,venue)
  }
  record(t:Training){
    if(t.s.phase!=='end'||!t.stats.attempts||this.saved.has(t))return
    this.saved.add(t)
    const d=this.data, s=t.stats, plan=t.course
    d.sessions++
    d.balls+=s.attempts;d.contacts+=s.contacts;d.returns+=s.returns
    d.success+=s.success;d.perfect+=s.perfect;d.saves+=s.saves
    if(plan.mode==='free')this.improved=s.best>d.best
    d.best=Math.max(d.best,s.best)
    if(t.complete&&plan.mode==='target'){
      this.improved=s.score>d.high
      d.high=Math.max(d.high,s.score)
    }
    if(t.complete&&plan.mode==='skill'){
      const i=drills.indexOf(plan.skill)
      this.improved=s.success>d.skills[i]
      d.skills[i]=Math.max(d.skills[i],s.success)
    }
    if(t.complete&&plan.mode==='stage'){
      this.improved=t.stars>d.stars[plan.level]
      d.stars[plan.level]=Math.max(t.stars,d.stars[plan.level])
    }
    this.persist()
  }
  private persist(){
    try{this.store.save(trainingKey,this.data);this.persistent=true}
    catch{this.persistent=false}
  }
}
