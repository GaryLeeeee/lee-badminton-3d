import * as T from 'three'
import { framing } from './framing'
import { Athlete } from './athlete'
import { Coast } from './coast'
import { Crowd } from './crowd'
import { court, lightPalettes } from './court'
import { Shuttle } from './shuttle'
import { clamp, sideOf, teamOf, type State, type Rules } from '../game/model'
import { canReach, diveTime, jumpWindow, receiving } from '../game/technique'
import { ground, group, paint, PI, TAU, V } from './art'

export interface VideoPrefs {quality:0|1|2; cues:boolean; fx:boolean; camera:0|1}
export interface Viewport { innerWidth:number; innerHeight:number; devicePixelRatio:number; compact?:boolean }
const marker=(color:string, local:boolean)=>{
  const m=paint(256,256,c=>{
    c.strokeStyle=color;c.lineWidth=local?11:7;c.beginPath();c.arc(128,128,110,0,TAU);c.stroke()
    c.strokeStyle='#ffffffa9';c.lineWidth=3;c.beginPath();c.arc(128,128,99,0,TAU);c.stroke()
    if(local){
      c.beginPath();c.moveTo(102,14);c.lineTo(128,46);c.lineTo(154,14);c.fillStyle=color;c.fill()
    }
  },true,true)
  return m
}
export class Stage {
  private scene=new T.Scene()
  private camera=new T.PerspectiveCamera(36,1,.075,175)
  private world=group(this.scene)
  private floor=group(this.world)
  private sea:Coast
  private crowd?:Crowd
  private athletes:Athlete[]
  private rings:T.Mesh[]
  private shade=marker('#ffffff',false)
  private selected=marker('#ceff44',true)
  private ready=marker('#ffffff',true)
  private bird:Shuttle
  private sun=new T.DirectionalLight()
  private rim=new T.DirectionalLight()
  private fill=new T.DirectionalLight(0xffeffa,.52)
  private hemi=new T.HemisphereLight()
  private bar:T.Mesh
  private activeVenue=-1
  private time=0
  private width=0
  private height=0
  private focus=0
  private follow=0
  private angle=0
  private play=false
  private quality=1
  private adaptive=1
  private frameAvg=0
  private frames=0
  private lastUpdate=0
  readonly renderer:T.WebGLRenderer
  constructor(canvas:HTMLCanvasElement,readonly prefs:VideoPrefs,private viewport:Viewport=window) {
    this.renderer=new T.WebGLRenderer({canvas,antialias:!viewport.compact||prefs.quality!==0,
      powerPreference:viewport.compact?'default':'high-performance',alpha:false})
    this.renderer.setClearColor(0x90dff7)
    this.renderer.shadowMap.enabled=true
    this.renderer.shadowMap.type=T.PCFSoftShadowMap
    this.sea=new Coast(this.scene)
    if(!viewport.compact)this.crowd=new Crowd(this.scene)
    this.scene.add(this.sun,this.rim,this.hemi,this.fill)
    this.sun.position.set(-8,13,5.4);this.sun.castShadow=true
    const sh=this.sun.shadow
    sh.mapSize.set(2048,2048)
    Object.assign(sh.camera,{left:-11,right:11,top:12,bottom:-12,near:.5,far:36})
    sh.camera.updateProjectionMatrix()
    sh.normalBias=.013;sh.bias=-.00019
    this.rim.position.set(4,5,-6);this.fill.position.set(2,1,4)
    this.rim.color.set(0xbfeaff)
    court(this.floor)
    this.bar=ground(this.floor,new T.MeshBasicMaterial({color:0xd1ff84,transparent:true,opacity:.18,depthWrite:false}),
        0,.011,0,1,1)
    this.athletes=[0,1,2,3].map(i=>new Athlete(this.world,i))
    this.rings=this.athletes.map(()=>ground(this.world,this.shade,0,.02,0,1.19,1.19))
    this.bird=new Shuttle(this.world)
    this.setVenue(0); this.resize()
  }
  setVenue(v:number){
    if(v===this.activeVenue)return
    this.activeVenue=v
    const pal=lightPalettes[v]
    this.sea.venue(v)
    this.sun.color.set(pal.sun);this.sun.intensity=pal.key
    this.sun.position.set(-8,v===1?7:13,v===1?-4:5.4)
    this.rim.intensity=pal.back
    this.rim.color.set(v===1?0xffaf82:0xbfeaff)
    this.hemi.color.set(pal.hemi);this.hemi.groundColor.set(pal.floor);this.hemi.intensity=pal.ambient
    this.fill.intensity=v===0?.50:v===1?.79:.73
  }
  resize() {
    const width=this.viewport.innerWidth,height=this.viewport.innerHeight
    this.width=width;this.height=height;this.camera.aspect=width/height
    this.quality=this.prefs.quality
    const ratio=this.viewport.compact?[1.25,2,2.5][this.quality]:this.quality===1?this.adaptive:this.quality===2?2:.86
    const budget=(this.viewport.compact?[520000,1120000,1660000]:[1120000,2320000,4550000])[this.quality]
    this.renderer.setPixelRatio(Math.max(.58,Math.min(this.viewport.devicePixelRatio,ratio,Math.sqrt(budget/(width*height)))))
    this.renderer.setSize(width,height,false)
    this.renderer.shadowMap.enabled=!this.viewport.compact&&this.quality!==0
    this.camera.updateProjectionMatrix()
  }
  private draw(t:number,dt:number) {
    if(this.width!==this.viewport.innerWidth||this.height!==this.viewport.innerHeight||this.quality!==this.prefs.quality)this.resize()
    this.sea.animate(t,this.camera)
    this.renderer.render(this.scene,this.camera)
    if(!this.viewport.compact && this.quality===1 && dt>0 && dt<.18) {
      this.frames++;this.frameAvg+=dt
      if(this.frames>105){
        const fps=this.frames/this.frameAvg
        if(fps<39 && this.adaptive>.76){this.adaptive-=.125;this.resize()}
        else if(fps>57 && this.adaptive<1.375 && this.viewport.devicePixelRatio>this.adaptive){this.adaptive+=.125;this.resize()}
        this.frames=0;this.frameAvg=0
      }
    }
  }
  home(dt:number,venue:number) {
    this.play=false;this.time+=dt;const t=this.time
    this.setVenue(venue)
    if(this.crowd)this.crowd.root.visible=false
    this.bird.root.visible=this.bar.visible=false
    for(const circle of this.rings)circle.visible=false
    const ratio=this.width/this.height
    const h=Math.max(this.viewport.compact ? 3.5 : 3.22,5.12/Math.max(.85,ratio))
    const span=h*ratio
    this.world.rotation.y=0
    this.floor.rotation.y=-.175
    this.camera.fov=2*Math.atan(h/9.1)*180/PI
    this.camera.updateProjectionMatrix()
    const fx=this.prefs.fx
    this.camera.position.set(fx?.104*Math.sin(t*.31):0,1.43+(fx?.028*Math.cos(t*.37):0),9.66)
    this.camera.lookAt(0,1.01,5.11)
    for(const a of this.athletes) {
      const i=a.i
      a.root.visible=i<2
      if(i>=2)continue
      const first=!i
      a.root.position.set((first?.126:.348)*span,0,first?5.18:4.36)
      a.root.rotation.y=first?.02:-.304
      a.pose(t,dt,'home')
    }
    this.draw(t,dt)
  }
  game(s:State,rules:Rules,me:number,dt:number,localTwo=-1) {
    const sign=sideOf(me),p=s.players[me]
    if(!p)return
    this.time+=dt;const t=this.time
    const active=s.phase==='rally',done=s.phase==='point'||s.phase==='end'
    this.world.rotation.y=sign>0?0:PI;this.floor.rotation.y=0
    this.setVenue(rules.venue)
    const low=this.quality===0||(!this.viewport.compact&&this.quality===1&&this.adaptive<=.75)
    if(!low&&!this.crowd)this.crowd=new Crowd(this.scene,this.viewport.compact)
    this.crowd?.update(t,done?s.winner:-1,s.timer,low)
    const still=this.prefs.camera===1||localTwo!==-1
    const focus=still?0:clamp(sign*(p.x*.165+s.ball.x*.077),-.64,.64)
    const view=framing(s,me,still,this.width/this.height,this.angle,this.follow,dt)
    if(!this.play||this.lastUpdate>s.tick) {this.focus=focus;this.play=true}
    this.lastUpdate=s.tick
    this.focus=T.MathUtils.damp(this.focus,focus,5,dt)
    this.follow=view.back;this.angle=view.rise
    const f=s.flight
    const kick=this.prefs.fx && f?.stroke==='smash' && active ? .073*Math.exp(-f.time*14) : 0
    const sway=kick*Math.sin(t*145)
    this.camera.fov=view.fov
    this.camera.updateProjectionMatrix()
    this.camera.position.set(this.focus+sway,view.y+kick,view.z)
    this.camera.rotation.order='YXZ'
    this.camera.rotation.set(-view.tilt*PI/180,this.focus*.048,0,'YXZ')
    this.bar.visible=s.phase==='serve' && this.prefs.cues
    if(this.bar.visible) {
      const width=rules.doubles?3.05:2.59,depth=rules.doubles?5.94:6.7
      const box=s.score[teamOf(s.serve)]%2?-1:1
      this.bar.position.set(-sideOf(s.serve)*box*width*.5,.011,-sideOf(s.serve)*(depth+1.98)*.5)
      this.bar.scale.set(width,depth-1.98,1)
      ;(this.bar.material as T.MeshBasicMaterial).opacity=.112+.036*Math.sin(t*5)
    }
    for(const a of this.athletes) {
      const i=a.i,player=s.players[i],circle=this.rings[i]
      a.root.visible=circle.visible=!!player
      if(!player)continue
      const ally=teamOf(i)===teamOf(me),local=i===me||i===localTwo
      a.root.position.set(player.x,0,player.z)
      const face=clamp((s.ball.x-player.x)*-.067*sideOf(i),-.28,.28)
      const forward=teamOf(i)*PI+PI+face
      const turn=player.dive ? T.MathUtils.smoothstep(diveTime-player.dive,0,.105)*
        T.MathUtils.smoothstep(player.dive,0,.29) : 0
      const delta=Math.atan2(player.diveX,player.diveZ)-forward
      a.root.rotation.y=forward+(turn ? turn*Math.atan2(Math.sin(delta),Math.cos(delta)) : 0)
      const mode=done?(teamOf(i)===s.winner?'win':'lose'):s.phase==='serve'?(s.serve===i?'serve':'ready'):'play'
      a.pose(t,dt,mode,player,s.ball,s.timer)
      circle.position.set(player.x,.019,player.z);circle.visible=local||ally && rules.doubles
      const can=receiving(s,i)&&!player.dive&&!player.recovery&&canReach(player,s.ball)
      const readyToJump=local&&this.prefs.cues&&jumpWindow(s,player)
      circle.material=local?(can?this.ready:this.selected):this.shade
      circle.scale.setScalar(can&&local?1.18:readyToJump?1.12+Math.sin(t*16)*.07:1)
    }
    this.bird.root.visible=true;this.bird.draw(s,t,this.prefs.cues,this.prefs.fx)
    this.draw(t,dt)
  }
  project(x:number,y:number,z:number,me:number) {
    const sign=sideOf(me)
    const v=V(x*sign,y,z*sign).project(this.camera)
    return {x:(v.x*.5+.5)*this.width,y:(.5-v.y*.5)*this.height}
  }
}
