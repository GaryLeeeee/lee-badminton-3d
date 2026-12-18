import type {State, Stroke} from '../game/model'
import type {Training} from '../game/training'
import shuttle from '../audio/shuttle.wav'

// Some native Web Audio bridges return a detached copy from getChannelData.
function mono(c:AudioContext, samples:Float32Array<ArrayBuffer>, rate:number) {
  const buffer=c.createBuffer(1,samples.length,rate)
  if (buffer.copyToChannel) buffer.copyToChannel(samples,0,0)
  else buffer.getChannelData(0).set(samples)
  return buffer
}

export class Sound {
  private ctx?:AudioContext
  private channel?:GainNode
  private noise?:AudioBuffer
  private clips?:AudioBuffer[]
  private fallback=false
  private basic=false
  private hit=0
  private points=0
  private end=false
  constructor(public enabled:boolean, public realHits=true, private createContext:()=>AudioContext|undefined=()=>new AudioContext()){}
  unlock() {
    if(!this.enabled)return
    try{
      if(this.ctx?.state==='closed')this.dispose()
      if(!this.ctx){
        const a=this.createContext()
        if(!a)return
        this.channel=a.createGain();this.channel.gain.value=.52
        try {
          const limiter=a.createDynamicsCompressor?.()
          if(limiter?.threshold && limiter.ratio && limiter.attack) {
            limiter.threshold.value=-12;limiter.ratio.value=6;limiter.attack.value=.001
            limiter.connect(a.destination);this.channel.connect(limiter)
          } else this.channel.connect(a.destination)
        } catch { this.channel.connect(a.destination) }
        const gain=this.channel.gain
        this.basic=!a.createOscillator || !a.createBiquadFilter || !gain.setValueAtTime ||
          !gain.exponentialRampToValueAtTime || !gain.linearRampToValueAtTime
        this.ctx=a
      }
      if(this.ctx.state==='suspended'||String(this.ctx.state)==='interrupted')this.ctx.resume()?.catch(()=>{})
    }catch{}
  }
  suspend(){ try{ this.ctx?.suspend()?.catch(()=>{}) }catch{} }
  dispose(){
    try{if(this.ctx?.state!=='closed')this.ctx?.close()?.catch(()=>{})}catch{}
    this.ctx=this.channel=this.noise=this.clips=undefined
    this.fallback=false
  }
  align(s:State,training?:Training) {
    this.hit=s.hits
    this.points=training?.stats.attempts??s.score[0]+s.score[1]
    this.end=s.phase==='end'
  }
  mute(on:boolean) {
    this.enabled=!on
    if(!on)this.unlock()
    if(this.channel)this.channel.gain.value=on?0:.52
  }
  // On a host with only buffer playback, render the classic cue in PCM.
  // Missing automation methods must never silence later recorded hits.
  private cue(freq:number,to:number,length:number,volume:number,delay:number,attack:number,shape:OscillatorType|'air'){
    const c=this.ctx!, rate=24000
    const data=new Float32Array(Math.ceil(length*rate))
    let phase=0, noise=0
    for (let i=0;i<data.length;i++) {
      const t=i/rate, f=freq*(to/freq)**(t/length)
      const envelope=t<attack?t/attack:(.0001/volume)**((t-attack)/(length-attack))
      phase+=f/rate
      if (shape==='air') noise+=(Math.random()*2-1-noise)*Math.min(1,f*4/rate)
      const wave=shape==='air'?noise:shape==='triangle'?1-4*Math.abs(phase%1-.5):Math.sin(phase*Math.PI*2)
      data[i]=wave*volume*envelope
    }
    const src=c.createBufferSource()
    src.buffer=mono(c,data,rate);src.connect(this.channel!);src.start(c.currentTime+delay)
  }
  private tone(freq:number,to:number,length:number,volume:number,delay=0,shape:OscillatorType='sine'){
    const c=this.ctx
    if(!this.enabled||!c||!this.channel)return
    if(this.basic)return this.cue(freq,to,length,volume,delay,.004,shape)
    const start=c.currentTime+delay
    const osc=c.createOscillator(), amp=c.createGain()
    osc.type=shape;osc.frequency.setValueAtTime(freq,start);osc.frequency.exponentialRampToValueAtTime(to,start+length)
    amp.gain.setValueAtTime(.0001,start);amp.gain.exponentialRampToValueAtTime(volume,start+.004)
    amp.gain.exponentialRampToValueAtTime(.0001,start+length)
    osc.connect(amp);amp.connect(this.channel);osc.start(start);osc.stop(start+length+.01)
  }
  private air(freq:number,to:number,length:number,volume:number,delay=0,attack=.006,q=.72) {
    const c=this.ctx
    if(!this.enabled||!c||!this.channel)return
    if(this.basic)return this.cue(freq,to,length,volume,delay,attack,'air')
    if(!this.noise){
      const wave=new Float32Array(Math.ceil(c.sampleRate*1.35))
      for(let i=0;i<wave.length;i++)wave[i]=Math.random()*2-1
      this.noise=mono(c,wave,c.sampleRate)
    }
    const start=c.currentTime+delay,src=c.createBufferSource(),amp=c.createGain(),filter=c.createBiquadFilter()
    src.buffer=this.noise;src.loop=true
    filter.type='bandpass';filter.frequency.setValueAtTime(freq,start);filter.frequency.exponentialRampToValueAtTime(to,start+length);filter.Q.value=q
    amp.gain.setValueAtTime(.0001,start);amp.gain.linearRampToValueAtTime(volume,start+attack)
    amp.gain.exponentialRampToValueAtTime(.0001,start+length)
    src.connect(filter);filter.connect(amp);amp.connect(this.channel)
    src.start(start);src.stop(start+length+.01)
  }
  click(){this.tone(655,510,.059,.092);this.tone(1050,891,.058,.051,.022)}
  start(){this.hit=0;this.points=0;this.end=false;[523,784,1047].forEach((f,i)=>this.tone(f,f,.218,.16,i*.066))}
  setHitSound(real:boolean) {
    this.realHits=real
    if (!this.enabled) return
    this.unlock()
    this.impact('clear')
  }
  // Four equal-length PCM clips. Convert once without fetch, a filesystem
  // request or decodeAudioData, which varies across mini game runtimes.
  private loadClips(c:AudioContext) {
    const view=new DataView(shuttle.buffer,shuttle.byteOffset,shuttle.byteLength)
    const rate=view.getUint32(24,true), frames=view.getUint32(40,true)/8
    return Array.from({length:4},(_,index)=>{
      const data=new Float32Array(frames)
      for (let i=0;i<frames;i++) data[i]=view.getInt16(44+(index*frames+i)*2,true)/32768
      return mono(c,data,rate)
    })
  }
  private impact(kind?:Stroke) {
    const c=this.ctx
    if(!this.enabled||!c||!this.channel)return
    if(this.realHits&&!this.fallback) {
      try {
        this.clips??=this.loadClips(c)
        const idx=kind==='serve'?0:kind==='drop'?2:kind==='smash'?3:1
        const src=c.createBufferSource()
        src.buffer=this.clips[idx]
        if (src.playbackRate) src.playbackRate.value=(kind==='drive'?1.15:kind==='lift'?1.06:1)*(.98+Math.random()*.04)
        src.connect(this.channel)
        src.start(c.currentTime)
        return
      } catch { this.fallback=true }
    }
    const pow=kind==='smash'?1.43:kind==='drop'?.58:kind==='serve'?.76:1
    const pitch=(kind==='drop'?1.24:kind==='smash'?.83:1)*(1+Math.random()*.062)
    this.air(5200,1950,.079,.52*pow)
    this.air(2450,455,.119,.23*pow,0,.002,1.6)
    this.tone(1092*pitch,595*pitch,.058,.17*pow)
    this.tone(421*pitch,193*pitch,.108,.33*pow,0,'triangle')
    this.tone(1789*pitch,1633*pitch,.09,.052*pow,.008)
    this.air(1700,327,.273,.13*pow,.01,.041)
    if(kind==='smash')this.tone(164,66,.168,.27)
  }
  observe(s:State,mine:number,training?:Training){
    if(s.hits!==this.hit){
      if (s.hits>this.hit) this.impact(s.flight?.stroke)
      this.hit=s.hits
    }
    const points=training?.stats.attempts??s.score[0]+s.score[1]
    if(points!==this.points&&(training?.feedback||s.winner!==-1)){
      this.points=points
      const won=training?.feedback?.good??s.winner===mine
      this.air(700,310,.144,.17)
      const chord=won?[659,988,1318]:[494,369]
      chord.forEach((v,i)=>this.tone(v,v*.988,.276,.15,.075+i*.088))
      if(won&&s.combo>4){
        this.air(902,1963,1.24,.24,.18,.24,.55)
        for(let i=0;i<20;i++)this.air(2011+Math.random()*977,699,.185,.073,.2+Math.random()*.66,.002,1.68)
      }
    }
    if(!this.end&&s.phase==='end'){
      this.end=true
      const won=training?(training.course.mode!=='stage'||training.stars>0):s.winner===mine
      const melody=won?[523,659,784,1047,1319,1568,2093]:[440,392,330,294]
      melody.forEach((n,i)=>{
        this.tone(n,n,.61,.132,i*.11)
        this.tone(n*.5,n*.5,.64,.1,i*.11,'triangle')
      })
    }
  }
}
