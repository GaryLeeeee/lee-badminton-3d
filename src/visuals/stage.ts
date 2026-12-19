import * as T from 'three'
import { framing } from './framing'
import { Athlete } from './athlete'
import { Coast } from './coast'
import { Crowd } from './crowd'
import { court, lightPalettes } from './court'
import { Shuttle } from './shuttle'
import { originals, type Outfit, type Fitting } from '../game/outfit'
import { clamp, sideOf, teamOf, type State, type Rules, type Seat, type Player } from '../game/model'
import { canReach, diveTime, jumpWindow, receiving } from '../game/technique'
import type { Training } from '../game/training'
import { ground, group, paint, PI, TAU, V, withTouchSurfaces } from './art'

export interface VideoPrefs {quality:0|1|2; cues:boolean; fx:boolean; camera:0|1}
export interface Viewport { innerWidth:number; innerHeight:number; devicePixelRatio:number; compact?:boolean; surface?:()=>HTMLCanvasElement }
export interface Preview { fitting:Fitting; x:number; y:number; height:number }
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

// The outer edge and the bull's-eye are the two radii used by gradeTarget.
function courtTarget(parent:T.Group){
  const material=paint(256,256,c=>{
    for(const [r,color] of [[128,'#ffffff'],[117,'#ff632f'],[91,'#ffd75d'],[79,'#ff632f'],
      [128*.45,'#fbffb3'],[32,'#fff130']] as const){
      c.beginPath();c.arc(128,128,r,0,TAU);c.fillStyle=color;c.fill()
    }
  },true,true)
  const ring=ground(parent,material,0,.015,0,2,2)
  ring.visible=false
  return ring
}
export class Stage {
  private scene=new T.Scene()
  private camera=new T.PerspectiveCamera(36,1,.075,175)
  private world=group(this.scene)
  private floor=group(this.world)
  private target=courtTarget(this.floor)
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
  constructor(canvas:HTMLCanvasElement,readonly prefs:VideoPrefs,private viewport:Viewport=window,initial?:Outfit) {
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
    this.athletes=[0,1,2,3].map(i=>new Athlete(this.world,i,i===0?initial:undefined))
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
  private prepare(dt:number) {
    // Resizing clears the WebGL buffer. Always do it before framing and drawing.
    const previous=this.adaptive
    if(!this.viewport.compact && this.quality===1 && dt>0 && dt<.18) {
      this.frames++;this.frameAvg+=dt
      if(this.frames>105){
        const fps=this.frames/this.frameAvg
        if(fps<39 && this.adaptive>.76)this.adaptive-=.125
        else if(fps>57 && this.adaptive<1.375 && this.viewport.devicePixelRatio>this.adaptive)this.adaptive+=.125
        this.frames=0;this.frameAvg=0
      }
    }
    if(this.width!==this.viewport.innerWidth||this.height!==this.viewport.innerHeight||
      this.quality!==this.prefs.quality||previous!==this.adaptive)this.resize()
  }
  private draw(t:number) {
    this.sea.animate(t,this.camera)
    this.renderer.render(this.scene,this.camera)
  }
  private dress(athlete:Athlete,outfit:Outfit) {
    if(athlete.wearing(outfit))return
    const build=()=>athlete.wear(outfit)
    if(this.viewport.surface)withTouchSurfaces(this.viewport.surface,build)
    else build()
  }
  lineup(local:Outfit,me=0,seats?:readonly (Seat|null)[]) {
    for(const a of this.athletes){
      // Old rooms have no outfit capability. Keep my local look, and use
      // the original roster for bots and players on earlier versions.
      const seat=seats?.[a.i]
      this.dress(a,seat?.outfit??(a.i===me&&!seat?.bot?local:originals[a.i]))
    }
  }
  home(dt:number,{venue,doubles}:Rules,preview?:Preview) {
    this.prepare(dt)
    this.play=false;this.time+=dt;const t=this.time
    this.setVenue(venue)
    if(this.crowd)this.crowd.root.visible=false
    this.bird.root.visible=this.bar.visible=this.target.visible=false
    for(const circle of this.rings)circle.visible=false
    const ratio=this.width/this.height
    const h=doubles?Math.max(3.85,7.28/Math.max(.85,ratio)):
      Math.max(this.viewport.compact ? 3.58 : 3.22,5.12/Math.max(.85,ratio))
    const span=h*ratio
    this.world.rotation.y=0
    this.floor.rotation.y=-.175
    if(preview){
      const {fitting,x,y,height}=preview
      const player=this.athletes[fitting.seat]
      this.dress(player,fitting.draft)
      for(const a of this.athletes)a.root.visible=a===player
      player.root.position.set(0,0,5.11)
      player.root.rotation.y=fitting.angle+.08*sideOf(player.i)
      player.pose(t,dt,'home')
      const ring=this.rings[player.i]
      ring.visible=true;ring.material=this.selected
      ring.position.set(0,.019,5.11);ring.scale.setScalar(1)
      this.camera.fov=2*Math.atan(2.28/(9.1*height))*180/PI
      this.camera.position.set(0,1.54,9.66)
      this.camera.lookAt(0,1.085,5.11)
      // Centre the player in the free area, with no perspective skew.
      this.camera.setViewOffset(this.width,this.height,(.5-x)*this.width,(.5-y)*this.height,this.width,this.height)
      this.draw(t)
      return
    }
    if(this.camera.view?.enabled)this.camera.clearViewOffset()
    this.camera.fov=2*Math.atan(h/9.1)*180/PI
    this.camera.updateProjectionMatrix()
    const fx=this.prefs.fx
    this.camera.position.set(fx?.104*Math.sin(t*.31):0,(doubles?2.26:1.43)+(fx?.028*Math.cos(t*.37):0),9.66)
    this.camera.lookAt(0,1.01,5.11)
    for(const a of this.athletes) {
      const i=a.i
      a.root.visible=doubles||i<2
      if(!a.root.visible)continue
      if(doubles){
        // Place partners one step back, compensating for camera depth.
        const rear=i>=2, blue=i%2===0, z=rear?3.35:4.89
        const center=this.viewport.compact?.209:.194
        const x=center+(blue?-1:1)*(rear?.164:.065)
        a.root.position.set(span*x*(9.66-z)/4.55,0,z)
        a.root.rotation.y=(blue?.12:-.34)-(rear?0:.045)
      }else{
        a.root.position.set((i?.348:.126)*span,0,i?4.36:5.18)
        a.root.rotation.y=i?-.304:.02
      }
      a.pose(t,dt,doubles?'team':'home')
    }
    this.draw(t)
  }
  game(s:State,rules:Rules,me:number,dt:number,localTwo=-1,training?:Training) {
    const sign=sideOf(me),p=s.players[me]
    if(!p)return
    this.prepare(dt)
    this.time+=dt;const t=this.time
    const active=s.phase==='rally',done=!training&&(s.phase==='point'||s.phase==='end')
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
    if(this.camera.view?.enabled)this.camera.clearViewOffset()
    this.camera.fov=view.fov
    this.camera.updateProjectionMatrix()
    this.camera.position.set(this.focus+sway,view.y+kick,view.z)
    this.camera.rotation.order='YXZ'
    this.camera.rotation.set(-view.tilt*PI/180,this.focus*.048,0,'YXZ')
    const zone=training?.zone
    this.target.visible=!!zone
    if(zone){
      this.target.position.set(zone.x,.015,zone.z)
      this.target.scale.setScalar(zone.radius)
    }
    this.bar.visible=!training && s.phase==='serve' && this.prefs.cues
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
      const holding=s.serve===i&&(!training||s.ball.y<1.18)
      const mode=done?(teamOf(i)===s.winner?'win':'lose'):s.phase==='serve'?(holding?'serve':'ready'):'play'
      a.pose(t,dt,mode,player,s.ball,s.timer)
      circle.position.set(player.x,.019,player.z);circle.visible=local||ally && rules.doubles
      const can=receiving(s,i)&&!player.dive&&!player.recovery&&canReach(player,s.ball)
      const readyToJump=local&&this.prefs.cues&&jumpWindow(s,player)
      circle.material=local?(can?this.ready:this.selected):this.shade
      circle.scale.setScalar(can&&local?1.18:readyToJump?1.12+Math.sin(t*16)*.07:1)
    }
    this.bird.root.visible=true
    this.bird.draw(s,t,this.prefs.cues&&!(zone&&s.last===me),this.prefs.fx)
    this.draw(t)
  }
  playerLabel(p:Player,me:number) {
    return this.project(p.x,p.dive?1.72:this.athletes[p.i].labelHeight,p.z,me)
  }
  project(x:number,y:number,z:number,me:number) {
    const sign=sideOf(me)
    const v=V(x*sign,y,z*sign).project(this.camera)
    return {x:(v.x*.5+.5)*this.width,y:(.5-v.y*.5)*this.height}
  }
}
