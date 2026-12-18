import assert from 'node:assert/strict'
import test from 'node:test'
import { metricSettings, estimate } from '../src/server/metrics'
import { MatchQueue } from '../src/server/queue'
import { CONFIRM_MS, QUEUE_MS, tier, type QueueState } from '../src/game/arena'

function setup(cap=8){
  const states:Record<string,QueueState>={}, games:string[][]=[], left:string[]=[]
  const q=new MatchQueue<string>({
    state:(p,v)=>states[p]=v,
    capacity:()=>cap,
    left:p=>left.push(p),
    start:players=>games.push(players)
  })
  return {q,states,games,left}
}
test('queue holds capacity, separates playlists and re-proposes only with a fresh confirmation',()=>{
  const {q,states,games,left}=setup(1)
  q.add('a','ranked',false,1000,0)
  q.add('b','quick',false,1000,0)
  q.add('c','ranked',true,1000,0)
  q.add('a','quick',false,1000,50)
  assert.equal(q.size,3)
  assert.ok(!states.a.offer)
  q.add('d','ranked',false,1000,100)
  const old=states.a.offer!
  assert.equal(old,states.d.offer)
  q.add('e','quick',false,1000,200)
  assert.equal(states.e.offer,undefined)
  q.confirm('a',old,300)
  q.confirm('a',old,301)
  assert.equal(states.d.ready,1)
  q.cancel('d',500)
  assert.equal(states.a.offer,undefined)
  q.add('f','ranked',false,1000,501)
  assert.equal(q.reserved,1)
  q.confirm('b',states.b.offer!,600)
  q.confirm('e',states.e.offer!,600)
  assert.deepEqual(games[0].sort(),['b','e'])
  assert.notEqual(states.a.offer,old)
  q.confirm('a',old,650)
  assert.equal(states.a.ready,0)
  q.confirm('a',states.a.offer!,700)
  q.tick(600+CONFIRM_MS)
  assert.deepEqual(left,['f'])
  assert.equal(states.a.seconds,48)
  q.tick(QUEUE_MS)
  assert.deepEqual(left,['f','a','c'])
  assert.equal(q.size,0)
  assert.equal(q.reserved,0)
})
test('rating spread expands with wait, doubles balances teams and never admits an outlier',()=>{
  const {q,states,games}=setup()
  for(const [key,points] of Object.entries({a:1000,b:1010,c:1120,d:1140,e:1700}))
    q.add(key,'ranked',true,points,0)
  assert.equal(q.reserved,0)
  q.tick(15000)
  for(const k of ['a','b','c','d'])q.confirm(k,states.a.offer!,15050)
  assert.equal(games.length,1)
  const [one,two,three,four]=games[0]
  assert.ok([[one,three],[two,four]].some(pair=>pair.sort().join('')==='ad'))
  assert.equal(q.size,1)
  q.add('f','ranked',true,1000,16000)
  q.tick(49000)
  assert.equal(states.e.players,1)
  assert.equal(tier(950).name,'青铜')
  assert.equal(tier(1100).name,'白银')
  assert.equal(tier(1500).name,'王者')
  assert.equal(tier(3000).next,undefined)
})

test('monitor only estimates configured costs, rejects incomplete settings and checks the hourly budget',()=>{
  assert.deepEqual(estimate(metricSettings({}),10,1),{})
  const s=metricSettings({INSTANCE_CNY_PER_HOUR:'.25',EGRESS_CNY_PER_GIB:'.5',WARN_CNY_PER_HOUR:'1'})
  assert.deepEqual(estimate(s,1024**3,1800),{estimatedCnyHour:1.25,aboveBudget:true})
  assert.equal(estimate(s,1024**2,60).aboveBudget,false)
  assert.throws(()=>metricSettings({WARN_CNY_PER_HOUR:'2'}))
})
