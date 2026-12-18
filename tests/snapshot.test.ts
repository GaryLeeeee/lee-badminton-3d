import test from 'node:test'
import assert from 'node:assert/strict'
import { arc } from '../src/game/flight'
import { makeBot, STEP, type State } from '../src/game/model'
import { Match } from '../src/game/sim'
import { SnapshotBuffer } from '../src/game/snapshot'

const fixture=new Match({target:11,doubles:false,venue:0},[makeBot(0,1),makeBot(1,1)],true,383)
const path=arc({x:0,y:2,z:-5},{x:1.6,y:0,z:5},1.8,'clear',1)
function frame(tick:number,hits=1):State {
  const s=structuredClone(fixture.s)
  s.tick=tick;s.phase='rally';s.hits=hits;s.last=1
  s.timer=s.players[0].x=s.ball.x=tick*STEP
  s.flight={...path,time:s.timer}
  return s
}

test('jitter and grouped arrivals never rewind play or extrapolate beyond the latest snapshot',()=>{
  const buffer=new SnapshotBuffer()
  const arrivals=[0,39,110,110,141,168,227,251,271,333,333,389,401,447,469,501,546,579,637,637,670,702]
  let index=0,x=0,intermediate=0
  for(let now=0;now<=920;now+=10){
    while(index<arrivals.length&&arrivals[index]<=now){
      assert.ok(buffer.push(frame(index*3),arrivals[index]))
      index++
    }
    const shown=buffer.sample(now)!
    assert.ok(shown.ball.x>=x-1e-8)
    assert.ok(shown.ball.x<=buffer.latest!.ball.x)
    assert.ok(shown.ball.x>=buffer.latest!.ball.x-.075-1e-8)
    assert.equal(shown.ball.x,shown.players[0].x)
    assert.equal(shown.ball.x,shown.flight!.time)
    if(shown.ball.x>x&&shown.ball.x<buffer.latest!.ball.x)intermediate++
    x=shown.ball.x
  }
  assert.ok(intermediate>42)
  assert.equal(buffer.sample(949),buffer.latest)
  assert.equal(buffer.stalled(951),false)
  assert.equal(buffer.stalled(952),true)
  assert.equal(buffer.push(frame(2),977),false)
  assert.equal(buffer.latest!.tick,63)
  const resumed=frame(66)
  buffer.push(resumed,978)
  assert.equal(buffer.stalled(978),false)
  assert.equal(buffer.sample(978),resumed)
})

test('a new hit, player change, pause, score, gap or round never blends through the transition',()=>{
  const buffer=new SnapshotBuffer()
  assert.equal(buffer.sample(12),undefined)
  buffer.push(frame(0),0)
  const b=frame(3)
  buffer.push(b,33)
  assert.notEqual(buffer.sample(33),b)
  assert.equal(buffer.sample(34,true),b)
  assert.equal(buffer.sample(34),b)
  for(const next of [frame(6,2),frame(18,2),frame(18,2),{...frame(21,2),phase:'point' as const},
    frame(24),{...frame(27),score:[1,0] as [number,number]}]){
    buffer.push(next,next.tick*STEP*1000)
    assert.equal(buffer.sample(next.tick*STEP*1000),next)
  }
  const replacement=frame(30)
  replacement.score[0]=1
  replacement.players[1].bot=0
  buffer.push(replacement,334)
  assert.equal(buffer.sample(334),replacement)
  buffer.clear()
  assert.equal(buffer.latest,undefined)
  assert.equal(buffer.stalled(800),false)
  assert.ok(buffer.push(frame(0),900))
  assert.equal(buffer.sample(901)!.tick,0)
})

test('approaching the return window removes buffering even after a burst',()=>{
  const buffer=new SnapshotBuffer()
  const first=frame(132),last=frame(141)
  buffer.push(first,1000)
  buffer.push(frame(135),1060)
  buffer.push(frame(138),1063)
  buffer.push(last,1100)
  assert.equal(buffer.sample(1100),last)
  assert.equal(buffer.sample(1098),last)
  assert.equal(buffer.sample(1800),last)
})

test('a stable 30 Hz stream produces evenly spaced positions at 60 Hz and holds the last court on reconnect',()=>{
  const buffer=new SnapshotBuffer()
  for(let i=0;i<18;i++){
    const now=i*1000/60
    if(i%2===0)buffer.push(frame(i/2*3),now)
    const x=buffer.sample(now)!.ball.x
    assert.ok(Math.abs(x-Math.max(0,(i-2)/60))<1e-8)
  }
  const last=buffer.latest
  buffer.hold()
  assert.equal(buffer.sample(300),last)
  const restored=frame(27)
  buffer.push(restored,1400)
  assert.equal(buffer.sample(1400),restored)
})
