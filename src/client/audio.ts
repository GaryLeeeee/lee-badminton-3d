import type {State} from '../game/model'
export class Sound {
  private ctx?:AudioContext
  private channel?:GainNode
  private noise?:AudioBuffer
  private hit=0
  private points=0
  private end=false
  constructor(public enabled:boolean, private createContext:()=>AudioContext|undefined=()=>new AudioContext()){}
  unlock() {
    if(!this.enabled)return
    try{
      if(!this.ctx){
        const a=this.createContext()
        if(!a)return
        this.channel=a.createGain();this.channel.gain.value=.52
        const limiter=a.createDynamicsCompressor?.()
        if(limiter) {
          limiter.threshold.value=-12;limiter.ratio.value=6;limiter.attack.value=.001
          this.channel.connect(limiter);limiter.connect(a.destination)
        } else this.channel.connect(a.destination)
        const samples=this.noise=a.createBuffer(1,a.sampleRate*1.35,a.sampleRate)
        const wave=samples.getChannelData(0)
        for(let i=0;i<wave.length;i++)wave[i]=Math.random()*2-1
        this.ctx=a
      }
      if(this.ctx.state==='suspended')this.ctx.resume()?.catch(()=>{})
    }catch{}
  }
  suspend(){ try{ this.ctx?.suspend()?.catch(()=>{}) }catch{} }
  dispose(){ try{ this.ctx?.close()?.catch(()=>{}) }catch{} }
  mute(on:boolean) {
    this.enabled=!on
    if(!on)this.unlock()
    if(this.channel)this.channel.gain.value=on?0:.52
  }
  private tone(freq:number,to:number,length:number,volume:number,delay=0,shape:OscillatorType='sine'){
    const c=this.ctx
    if(!this.enabled||!c||!this.channel)return
    const start=c.currentTime+delay
    const osc=c.createOscillator(), amp=c.createGain()
    osc.type=shape;osc.frequency.setValueAtTime(freq,start);osc.frequency.exponentialRampToValueAtTime(to,start+length)
    amp.gain.setValueAtTime(.0001,start);amp.gain.exponentialRampToValueAtTime(volume,start+.004)
    amp.gain.exponentialRampToValueAtTime(.0001,start+length)
    osc.connect(amp);amp.connect(this.channel);osc.start(start);osc.stop(start+length+.01)
  }
  private air(freq:number,to:number,length:number,volume:number,delay=0,attack=.006,q=.72) {
    const c=this.ctx
    if(!this.enabled||!c||!this.channel||!this.noise)return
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
  observe(s:State,mine:number){
    if(s.hits!==this.hit){
      this.hit=s.hits
      const kind=s.flight?.stroke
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
    const points=s.score[0]+s.score[1]
    if(points!==this.points&&s.winner!==-1){
      this.points=points
      const won=s.winner===mine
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
      const won=s.winner===mine
      const melody=won?[523,659,784,1047,1319,1568,2093]:[440,392,330,294]
      melody.forEach((n,i)=>{
        this.tone(n,n,.61,.132,i*.11)
        this.tone(n*.5,n*.5,.64,.1,i*.11,'triangle')
      })
    }
  }
}
