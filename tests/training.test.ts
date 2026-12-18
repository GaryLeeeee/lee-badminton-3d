import test from 'node:test'
import assert from 'node:assert/strict'
import { STEP, emptyInput, type Shot } from '../src/game/model'
import { drills, drillBalls, gradeTarget, levels, targetBalls, Training, type Plan } from '../src/game/training'
import { summary, TrainingCenter, trainingKey } from '../src/game/training-center'

function training(course:Plan,seed=4758){
  return new Training(course,2,()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  })
}
function until(t:Training,check:()=>boolean) {
  for(let i=0;i<900&&!check()&&t.s.phase!=='end';i++)t.step()
  assert.ok(check(),t.title+' · '+t.exercise+' · '+t.s.phase)
}
// Simulate normal button gestures after seeing the cue. Use the full flight,
// stamina, timing and collision rules, including the time to finish a swipe.
function play(t:Training,how:'prompt'|'miss'|'opposite'|Shot='prompt'){
  const n=t.stats.attempts
  until(t,()=>t.cue)
  if(how!=='miss'){
    const input={...emptyInput(),seq:n+1}
    const hit=how==='prompt'||how==='opposite'?t.button:how
    const aim=t.zone?(t.zone.x<0)!==(how==='opposite')?-1:1:0
    for(let i=0;i<15;i++)t.step()
    t.setInput(0,{...input,hit,gesture:'hold'})
    for(let i=0;i<6;i++)t.step()
    t.setInput(0,{...input,gesture:'release',aim,feint:t.exercise==='feint'&&how==='prompt'})
    if(t.s.last===0)assert.equal(t.stats.attempts,n,'the shot must actually land')
  }
  until(t,()=>t.stats.attempts>n)
  assert.equal(t.stats.attempts,n+1)
  assert.ok(t.feedback)
  assert.deepEqual(t.s.score,[0,0])
  return t.feedback
}
function finish(t:Training){
  until(t,()=>t.s.phase==='end')
  assert.ok(t.complete)
  const tick=t.s.tick
  t.step()
  assert.equal(t.s.tick,tick)
}
function storage(){
  const saved=new Map<string,unknown>()
  const store={read:(k:string)=>saved.get(k), save:(k:string,d:unknown)=>saved.set(k,structuredClone(d))}
  return {saved,store,gym:new TrainingCenter(store)}
}

test('unlimited sessions have three tempos, do not win a match and count uninterrupted legal returns',()=>{
  const elapsed=[]
  for(const pace of [0,1,2] as const){
    const t=training({mode:'free',pace})
    for(let i=0;i<24;i++)play(t,'miss')
    assert.equal(t.stats.attempts,24)
    assert.equal(t.marks.length,0,'unlimited play does not retain each attempt')
    assert.equal(t.stats.contacts,0)
    assert.equal(t.stats.returns,0)
    assert.equal(t.complete,false)
    assert.equal(t.s.phase,'point')
    elapsed.push(t.s.tick*STEP)
    t.finish()
    assert.equal(summary(t).metrics[3][1],'—')
  }
  assert.ok(elapsed[0]>elapsed[1]&&elapsed[1]>elapsed[2])
  const t=training({mode:'free',pace:0})
  for(let i=0;i<3;i++)assert.ok(play(t).good)
  play(t,'miss')
  assert.equal(t.stats.best,3)
  assert.equal(t.stats.streak,0)
  assert.ok(play(t).good)
  assert.equal(t.stats.streak,1)
  assert.equal(t.stats.returns,4)
})

test('each drill can be completed with its real shot and rejects the wrong technique',()=>{
  const {gym}=storage()
  for(const skill of drills){
    const t=training({mode:'skill',skill})
    const wrong=play(t,skill==='drop'||skill==='feint'?'clear':skill==='dive'?'miss':'drop')
    assert.equal(wrong.good,false,skill)
    for(let i=1;i<drillBalls;i++)assert.ok(play(t).good,skill)
    finish(t)
    assert.equal(t.stats.success,drillBalls-1)
    assert.deepEqual(t.marks,[false,...Array(drillBalls-1).fill(true)])
    assert.equal(t.stats.contacts,skill==='dive'?9:10)
    assert.equal(t.stats.returns,t.stats.contacts)
    assert.equal(t.stats.saves,skill==='dive'?9:0)
    if(skill==='dive')assert.equal(summary(t).metrics[3][1],'—')
    assert.equal(summary(t).metrics[2][1],'90%')
    gym.record(t)
    assert.ok(gym.improved)
    assert.equal(gym.data.skills[drills.indexOf(skill)],drillBalls-1)
  }
  assert.equal(gym.data.balls,drills.length*drillBalls)
  assert.equal(gym.data.best,drillBalls)
})

test('four-corner targets are shuffled in groups and only the actual landing scores points',()=>{
  const {gym}=storage()
  const zone={x:-2,z:-5,radius:.6}
  assert.equal(gradeTarget(zone,-2,-5),150)
  assert.equal(gradeTarget(zone,-2,-5+.45*.6),150)
  assert.equal(gradeTarget(zone,-2,-4.72),100)
  assert.equal(gradeTarget(zone,-2.6,-5),100)
  assert.equal(gradeTarget(zone,-2.601,-5),0)
  const t=training({mode:'target'})
  const corners:string[]=[]
  let score=0
  for(let i=0;i<targetBalls;i++){
    until(t,()=>t.cue)
    const corner=t.objective
    assert.notEqual(corner,corners.at(-1))
    corners.push(corner)
    if(i%4===3)assert.equal(new Set(corners.slice(-4)).size,4)
    const result=play(t,i===0?'opposite':i===1?'miss':'prompt')
    assert.equal(result.good,i>=2)
    if(!i)assert.equal(result.message,'偏离目标')
    score+=result.points
    assert.equal(t.stats.score,score)
  }
  finish(t)
  assert.equal(t.stats.returns,targetBalls-1)
  assert.equal(score,t.stats.success*100+t.stats.centers*50)
  gym.record(t)
  assert.equal(gym.data.high,score)
  assert.deepEqual(gym.data.stars,levels.map(()=>0))
})

test('locked levels, partial runs and replay cannot award or overwrite stars',()=>{
  const {gym,store,saved}=storage()
  gym.select('train-tab-stage')
  gym.select('train-level-4')
  assert.equal(gym.level,0)
  const partial=gym.start(1)
  for(let i=0;i<9;i++)assert.ok(play(partial).good)
  gym.record(partial)
  assert.equal(saved.size,0)
  partial.finish()
  gym.record(partial);gym.record(partial)
  assert.equal(gym.data.sessions,1)
  assert.equal(gym.data.balls,9)
  assert.equal(gym.totalStars,0)
  assert.equal(gym.unlocked,0)
  for(const [hits,stars] of [[2,0],[3,1],[5,1],[6,2],[9,3],[0,3]]){
    const t=training({mode:'stage',level:0})
    for(let n=0;n<drillBalls;n++)play(t,n<hits?'prompt':'miss')
    finish(t)
    gym.record(t)
    assert.equal(gym.totalStars,stars)
    assert.equal(gym.unlocked,stars?1:0)
    assert.equal(summary(t).next,hits>=3)
  }
  assert.equal(new TrainingCenter(store).totalStars,3)
})

test('all six levels are winnable with full marks and unlock in order across launches',()=>{
  const {store,saved}=storage()
  for(let level=0;level<levels.length;level++){
    const center=new TrainingCenter(store)
    assert.equal(center.unlocked,level)
    center.select('train-tab-stage')
    const t=center.start(1)
    assert.deepEqual(t.course,{mode:'stage',level})
    assert.equal(t.rules.venue,1)
    for(let i=0;i<drillBalls;i++)assert.ok(play(t).good,t.title)
    finish(t)
    assert.equal(t.stars,3)
    assert.equal(summary(t).next,level+1<levels.length)
    center.record(t)
    assert.equal(center.totalStars,3*(level+1))
  }
  const gym=new TrainingCenter(store)
  assert.equal(gym.data.balls,levels.length*drillBalls)
  assert.equal(gym.data.high,0)
  assert.deepEqual([...saved.keys()],[trainingKey])
  gym.select('train-clear');gym.select('train-cancel')
  assert.equal(gym.totalStars,18)
  gym.select('train-clear');gym.select('train-confirm')
  const fresh=new TrainingCenter(store)
  assert.equal(fresh.data.balls,0)
  assert.equal(fresh.totalStars,0)
  assert.equal(fresh.unlocked,0)
})

test('invalid data and unavailable storage do not block playing or change game settings',()=>{
  const {store,saved}=storage()
  saved.set(trainingKey,{sessions:99,balls:-3,skills:[11,Infinity,-1,1.5,'7'],stars:[0,3,3],high:99999})
  const gym=new TrainingCenter(store)
  assert.deepEqual(gym.data,new TrainingCenter(storage().store).data)
  const temp=new TrainingCenter({read(){throw Error('offline')},save(){throw Error('full')}})
  const t=temp.start(0)
  assert.equal(temp.persistent,false)
  play(t)
  t.finish()
  temp.record(t)
  assert.equal(temp.data.sessions,1)
  assert.equal(temp.persistent,false)
  assert.equal(temp.data.balls,1)
})

test('net and out faults get no target points or return credit even after a clean contact',()=>{
  const t=training({mode:'target'})
  for(const reason of ['net','out'] as const){
    until(t,()=>t.cue)
    for(let i=0;i<15;i++)t.step()
    t.setInput(0,{...emptyInput(),seq:t.stats.attempts+1,hit:t.button,aim:t.zone!.x<0?-1:1})
    until(t,()=>t.s.last===0)
    const flight=t.s.flight!
    const attempts=t.stats.attempts
    if(reason==='net')flight.netHit=true
    else flight.to.x=3.2
    until(t,()=>t.stats.attempts>attempts)
    assert.equal(t.s.reason,reason)
    assert.equal(t.stats.contacts,attempts+1)
    assert.equal(t.stats.success,0)
    assert.equal(t.stats.returns,0)
    assert.equal(t.stats.score,0)
    assert.equal(t.feedback!.good,false)
  }
})
