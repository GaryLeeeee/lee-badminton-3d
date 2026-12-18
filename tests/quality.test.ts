import test from 'node:test'
import assert from 'node:assert/strict'
import { FramePacer, MobileQuality } from '../src/touch/quality'
import { TouchGame } from '../src/touch/game'
import { STEP } from '../src/game/model'
import type { Preferences } from '../src/touch/preferences'

test('graphics respond to device tier, sustained FPS, player preference and memory pressure',()=>{
  const prefs:Pick<Preferences,'graphics'|'frameRate'>={graphics:'auto',frameRate:60}
  const q=new MobileQuality(prefs)
  for(let i=0;i<100;i++)q.sample(1/60)
  assert.equal(q.level,1)
  q.device(3);assert.equal(q.level,0)
  q.device(2);assert.equal(q.level,1)
  for(let i=0;i<100;i++)q.sample(1)
  assert.equal(q.level,1)
  q.reset()
  for(let i=0;i<90;i++)q.sample(1/20)
  assert.equal(q.level,0)
  prefs.graphics='high'
  assert.equal(q.level,2)
  q.pressure()
  assert.equal(q.level,0)
  assert.equal(prefs.graphics,'high')
})

test('frame pacing works with native and faster callbacks without changing match speed',()=>{
  for(const fps of [30,45,60] as const)for(const hz of [fps,60,90,120]){
    const pacer=new FramePacer()
    const game=new TouchGame({read:()=>({frameRate:fps}),save:()=>{}})
    game.act('play')
    let draws=0, last=0
    for(let i=0;i<=hz*6;i++){
      const now=Math.round(1000*i/hz)
      if(!pacer.due(now,game.prefs.frameRate))continue
      game.advance((now-last)/1000)
      draws++
      last=now
    }
    assert.equal(draws,6*fps+1,`${hz} Hz → ${fps} FPS`)
    assert.ok(Math.abs(game.state!.tick*STEP-6)<=STEP+.00001)
  }
})

test('the first frame after backgrounding, a clock jump or a new cap is immediate',()=>{
  const pacer=new FramePacer()
  assert.ok(pacer.due(1000,30))
  assert.ok(!pacer.due(1017,30))
  assert.ok(pacer.due(6000,30))
  assert.ok(!pacer.due(6001,30))
  assert.ok(pacer.due(500,30))
  pacer.reset()
  assert.ok(pacer.due(501,60))
  assert.ok(!pacer.due(508,60))
})

test('the fallback tolerates small timing variations around the selected refresh rate',()=>{
  for(const fps of [30,45,60] as const){
    const pacer=new FramePacer()
    let skipped=0
    for(let i=0;i<30*fps;i++){
      const ms=i*1000/(fps*.999)+2*Math.sin(7.7*i)+2*Math.cos(3.8*i)
      if(!pacer.due(Math.round(ms),fps))skipped++
    }
    assert.ok(skipped<=1,`${fps} FPS skipped ${skipped} callback(s)`)
  }
})

test('auto quality distinguishes a chosen frame cap from sustained missed frames',()=>{
  for(const frameRate of [30,45,60] as const){
    const q=new MobileQuality({graphics:'auto',frameRate})
    for(let i=0;i<100;i++)q.sample(1/frameRate)
    assert.equal(q.level,1)
    q.reset()
    for(let i=0;i<90;i++)q.sample(1/(frameRate*.75))
    assert.equal(q.level,0)
  }
})
