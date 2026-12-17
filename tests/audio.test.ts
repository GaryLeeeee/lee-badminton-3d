import test from 'node:test'
import assert from 'node:assert/strict'
import { Sound } from '../src/client/audio'
import type { State, Stroke } from '../src/game/model'

// This host deliberately has no automation helpers or oscillator, and reading
// a channel returns a copy, as can happen when crossing a native audio bridge.
function basicAudio() {
  const played:Float32Array[]=[]
  const gain={value:0}
  const ctx={
    currentTime:0, sampleRate:48000, destination:{},
    createGain:()=>({gain,connect(){}}),
    createBuffer(_channels:number,length:number,rate:number) {
      const data=new Float32Array(length)
      return {duration:length/rate, getChannelData:()=>data.slice(),
        copyToChannel:(source:Float32Array)=>data.set(source)}
    },
    createBufferSource:()=>({
      buffer:null as AudioBuffer|null,
      connect(){},
      start(){played.push(this.buffer!.getChannelData(0))}
    })
  }
  const sound=new Sound(true,true,()=>ctx as unknown as AudioContext)
  sound.unlock()
  return {sound,played,gain}
}

function shot(hits:number,stroke:Stroke) {
  return {hits,flight:{stroke},score:[0,0],winner:-1,phase:'rally'} as State
}

test('a native buffer-only host plays four distinct recorded shots exactly once per contact',()=>{
  const {sound,played}=basicAudio()
  sound.click()
  sound.start()
  assert.ok(played.length>0)
  played.length=0
  const types:Stroke[]=['serve','clear','drop','smash']
  types.forEach((kind,index)=>{
    const state=shot(index+1,kind)
    sound.observe(state,0)
    sound.observe(state,0)
  })
  assert.equal(played.length,4)
  const peaks=played.map(data=>{
    assert.equal(data.length,6000)
    return Math.max(...data.map(Math.abs))
  })
  assert.ok(peaks[2]>.2&&peaks[2]<peaks[0]&&peaks[0]<peaks[1]&&peaks[1]<peaks[3]&&peaks[3]<=1)
})

test('classic preview, master mute and switching back do not replay a muted shot',()=>{
  const {sound,played,gain}=basicAudio()
  sound.setHitSound(false)
  assert.ok(played.length>0 && played.every(d=>d.length!==6000 && d.some(n=>n!==0)))
  played.length=0
  sound.mute(true)
  sound.setHitSound(true)
  sound.observe(shot(1,'serve'),0)
  assert.equal(gain.value,0)
  assert.equal(played.length,0)
  sound.mute(false)
  sound.observe(shot(1,'serve'),0)
  assert.equal(played.length,0)
  assert.ok(gain.value>0)
  sound.observe(shot(2,'smash'),0)
  assert.equal(played.length,1)
  assert.equal(played[0].length,6000)
})

test('closed audio contexts are rebuilt, interruption recovery never replays a stale rally',()=>{
  let created=0,resumed=0
  const ctx={state:'interrupted',destination:{},createGain:()=>({gain:{},connect(){}}),resume(){resumed++;this.state='running'}}
  const sound=new Sound(true,true,()=>{
    created++
    ctx.state='interrupted'
    return ctx as unknown as AudioContext
  })
  sound.unlock()
  assert.equal(resumed,1)
  ctx.state='closed'
  sound.unlock()
  assert.equal(created,2)
  assert.equal(resumed,2)
  const bridge=basicAudio()
  bridge.sound.align(shot(5,'smash'))
  bridge.sound.observe(shot(5,'smash'),0)
  assert.equal(bridge.played.length,0)
  bridge.sound.observe(shot(6,'clear'),0)
  assert.equal(bridge.played.length,1)
})
