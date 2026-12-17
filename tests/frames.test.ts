import assert from 'node:assert/strict'
import test from 'node:test'
import { pack, unpack } from '../src/game/frames'
import { makeBot } from '../src/game/model'
import { Match } from '../src/game/sim'

for(const doubles of [false,true])test('mixed-version '+(doubles?'doubles':'singles')+' display frames are self-contained, accurate and compact',t=>{
  const seats=Array.from({length:doubles?4:2},(_,i)=>makeBot(i,2))
  const game=new Match({venue:0,target:5,doubles},seats,true,1977)
  let compact=0,raw=0,samples=0
  for(let i=0;i<90*90&&game.s.phase!=='end';i++){
    game.step()
    if(i%3!==0)continue
    const expected=game.s,packed=pack(expected)
    const actual=unpack(JSON.parse(JSON.stringify(packed)))
    assert.deepEqual(Object.keys(actual).sort(),Object.keys(expected).sort())
    assert.deepEqual(actual,JSON.parse(JSON.stringify(expected,(_key,v)=>typeof v==='number'?Math.round(v*1000)/1000:v)))
    if(expected.phase!=='rally')continue
    samples++
    compact+=Buffer.byteLength(JSON.stringify({type:'frame',state:packed,round:1}))
    raw+=Buffer.byteLength(JSON.stringify({type:'sync',state:expected,round:1}))
  }
  assert.ok(samples>300)
  assert.ok(compact<raw*.45)
  t.diagnostic(samples+' rally snapshots · mean '+Math.round(raw/samples)+' → '+Math.round(compact/samples)+' bytes ('+Math.round(100*(1-compact/raw))+'% smaller)')
})
