import test from 'node:test'
import assert from 'node:assert/strict'
import { MobileQuality } from '../src/touch/quality'
import type { Preferences } from '../src/touch/preferences'

test('graphics respond to device tier, sustained FPS, player preference and memory pressure',()=>{
  const prefs:Pick<Preferences,'graphics'>={graphics:'auto'}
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
