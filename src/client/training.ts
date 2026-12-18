import { drillBalls, drillNames, drills, levels, paceNames, targetBalls, type Exercise, type Training } from '../game/training'
import { modes, tabs, summary, type TrainingCenter } from '../game/training-center'
import { button, confirmPanel, icon, panel } from './ui'

const directions:Record<Exercise,string>={
  free:'空格自动回球，或用 J / K / L 自选球路。按 Esc 可结束并查看统计。',
  clear:'来球到头顶上方时按 J，把球送到对方后场。',
  drop:'来球靠近时按 K，轻放到网前。',
  jump:'等绿色提示亮起，按 L 起跳扣杀。普通杀球不计入目标。',
  feint:'等绿色提示亮起，按 I 做出扣杀动作，再把球轻放到网前。',
  dive:'松开方向键，等绿色提示亮起时按空格，扑向两侧救球。',
  target:'提示亮起后按住 A 或 D 选方向，同时按 K 吊到前场或 J 打到后场。'
}
function choice(action:string,label:string,selected:boolean,disabled=false){
  return `<button data-act="${action}" class="${selected?'chosen':''}" aria-pressed="${selected}" ${disabled?'disabled':''}>${label}</button>`
}
function stars(n:number){return `<span class="stars" aria-label="${n} 星">${'★'.repeat(n)}<i>${'★'.repeat(3-n)}</i></span>`}
function metrics(rows:string[][]){
  return `<div class="gym-metrics">${rows.map(([label,value])=>`<div><small>${label}</small><strong>${value}</strong></div>`).join('')}</div>`
}
const storageNote=(gym:TrainingCenter)=>gym.persistent?'仅保存在本机，不影响战绩和排位。':'无法写入本机，记录只在本次游戏中保留。'

export function menu(gym:TrainingCenter){
  const {mode,skill,pace,level,data}=gym
  const tabsHTML=modes.map(m=>choice('train-tab-'+m,tabs[m],mode===m)).join('')
  let options='', title='', note='', detail=''
  if(mode==='free'){
    options=paceNames.map((name,i)=>choice('train-pace-'+i,name,pace===i)).join('')
    title='连续喂球 · 不限球数'
    note=directions.free
    detail='最长连击 '+data.best+' 球'
  }else if(mode==='skill'){
    options=drills.map(d=>choice('train-skill-'+d,drillNames[d],skill===d)).join('')
    title=drillNames[skill]+' · '+drillBalls+' 球'
    note=directions[skill]
    detail='最佳命中 '+data.skills[drills.indexOf(skill)]+' / '+drillBalls
  }else if(mode==='stage'){
    options=levels.map((l,i)=>choice('train-level-'+i,
      `<strong>${i+1} · ${l.title}</strong>${i>gym.unlocked?'<small>未解锁</small>':stars(data.stars[i])}`,level===i,i>gym.unlocked)).join('')
    const chosen=levels[level]
    title=chosen.title+' · '+drillBalls+' 球'
    note='命中 '+chosen.stars.join(' / ')+' 球可获一至三星。按每球的提示操作，一星即可过关。'
    detail='累计 '+gym.totalStars+' / '+levels.length*3+' 星'
  }else{
    title='随机四角 · '+targetBalls+' 球'
    note=directions.target+' 命中得 100 分，靶心得 150 分。'
    detail='最高 '+data.high+' 分'
  }
  return panel('TRAINING','训练场',`<div class="options gym-tabs">${tabsHTML}</div>
    <div class="gym-box"><header>${icon(mode==='stage'?'Trophy':'Target',23)}<b>${title}</b><span>${detail}</span></header>
    <p>${note}</p>${options?`<div class="${mode==='stage'?'gym-levels':'options'}">${options}</div>`:''}</div>
    <div class="actions">${button('train-log','训练记录','Trophy','secondary')}${button('train-start','开始训练','Play')}</div>`,'gym')
}
export function log(gym:TrainingCenter) {
  if(gym.clearing)return confirmPanel('清空训练记录？','将清空本机的训练统计、关卡星级和个人最佳，无法撤销。','train-confirm')
  return panel('PERSONAL BEST','训练记录',`${metrics(gym.totals)}
    <div class="gym-box"><header>专项最佳<span>关卡星级 ${gym.totalStars} / ${levels.length*3}</span></header>
    <div class="gym-skills">${drills.map((d,i)=>`<span>${drillNames[d]} <b>${gym.data.skills[i]}/${drillBalls}</b></span>`).join('')}</div></div>
    <p class="note">${storageNote(gym)}</p>
    <div class="actions">${button('train-clear','清空记录','Trash2','neutral',!gym.data.sessions)}${button('dismiss','返回训练场','ArrowLeft')}</div>`,'gym')
}
export function result(gym:TrainingCenter,t:Training){
  const stats=summary(t)
  return panel('TRAINING RESULT',t.title,`<div class="gym-finish">
    ${t.course.mode==='stage'?stars(t.stars):''}<h2>${stats.headline}</h2>
    <p>${gym.improved?'<b>新纪录</b>　':''}${stats.note}</p></div>
    ${metrics(stats.metrics)}<p class="note">${storageNote(gym)}</p>
    <div class="actions">${button('training','回训练场','ArrowLeft','secondary')}
    ${button('train-retry','再练一次','RotateCcw',stats.next?'secondary':'primary')}
    ${stats.next?button('train-next','下一关','ArrowRight'):''}</div>`,'gym','home')
}
