import * as T from 'three'
import { bake, box, cyl, egg, group, ground, paint, ring, rod, shadow, TAU, V, Y } from './art'
import { direction, sample } from '../game/flight'
import { clamp, type State } from '../game/model'

function billboard() {
  const halo=paint(128,128,c=>{
    const grad=c.createRadialGradient(64,64,10,64,64,64)
    grad.addColorStop(0,'rgba(255,255,229,.98)');grad.addColorStop(.34,'rgba(244,255,87,.74)')
    grad.addColorStop(.72,'rgba(217,255,47,.14)');grad.addColorStop(1,'rgba(210,255,46,0)')
    c.fillStyle=grad;c.fillRect(0,0,128,128)
  },true,true)
  return new T.Sprite(new T.SpriteMaterial({map:halo.map!,transparent:true,depthWrite:false,fog:false}))
}
function feather(p:T.Group) {
  egg(p,0xfcf8e4,0,-.082,0,.074,.075,.074,true)
  cyl(p,0x123465,0,-.048,0,.079,.075,.037,16)
  cyl(p,0xe5ff29,0,-.019,0,.083,.081,.024,16)
  for(let i=0;i<13;i++){
    const g=group(p);g.rotation.y=i*TAU/13
    rod(g,0xffffff,[0,-.011,.059],[0,.198,.135],.009,.012,5)
    egg(g,0xffffff,0,.151,.108,.039,.099,.019,true).rotation.x=.353
  }
  for(const [y,r] of [[.072,.09],[.093,.096]]) ring(p,0xedf6f9,0,y,0,r,.008,20).rotation.x=Math.PI/2
  const m=bake(p,false,false)!
  m.material=new T.MeshBasicMaterial({vertexColors:true})
}
const targetTexture=()=>{
  const tex=paint(256,256,c=>{
    c.beginPath();c.arc(128,128,99,0,TAU);c.fillStyle='#f7ff5c3a';c.fill()
    c.lineWidth=10;c.strokeStyle='#f7ff70';c.stroke()
    c.setLineDash?.([29,17]);c.lineWidth=6;c.strokeStyle='white';c.beginPath();c.arc(128,128,117,0,TAU);c.stroke()
    c.beginPath();c.arc(128,128,11,0,TAU);c.fillStyle='white';c.fill()
  },true,true)
  return tex
}
export class Shuttle {
  readonly root:T.Group
  private obj:T.Group
  private scuff:T.Mesh
  private marker:T.Mesh
  private halo:T.Sprite
  private trail:T.Mesh[]=[]
  private sparks:T.Mesh[]=[]
  private hitAt=V()
  private lastHit=-1
  private shock:T.Mesh
  private trailMat:T.MeshBasicMaterial[]=[]
  constructor(parent:T.Group) {
    this.root=group(parent);this.obj=group(this.root);feather(this.obj)
    this.halo=billboard();this.root.add(this.halo)
    this.halo.material.depthTest=false;this.halo.renderOrder=6
    this.marker=ground(this.root,targetTexture(),0,.022,0,.88,.88)
    this.scuff=shadow(this.root,0,0,.55,.44,.026)
    for(let n=0;n<12;n++){
      const mat=new T.MeshBasicMaterial({color:0xfaff9f,transparent:true,opacity:(1-n/12)*.84,depthWrite:false})
      this.trailMat.push(mat)
      const seg=cyl(this.root,mat,0,0,0,.044*(1-n/12),.044*(1-(n+1)/12),1,8)
      seg.castShadow=seg.receiveShadow=false;this.trail.push(seg)
    }
    for(let n=0;n<16;n++){
      const spark=box(this.root,new T.MeshBasicMaterial({color:n%3===1?0xffffff:0xe5ff4b}),0,0,0,.035,.15,.024)
      spark.castShadow=spark.receiveShadow=false;this.sparks.push(spark)
    }
    this.shock=ring(this.root,new T.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false}),0,0,0,.32,.014)
    this.shock.castShadow=false
  }
  draw(s:State, t:number, cues:boolean,fx:boolean) {
    const f=s.flight, b=s.ball, fast=f?.stroke==='smash'
    const dir=f?direction(f):{x:.24,y:-.91,z:.15}
    const rally=s.phase==='rally',down=s.phase==='point'||s.phase==='end'
    const pos=V(b.x,b.y,b.z)
    if(down) {
      if(s.reason==='net') pos.y=Math.max(.106,b.y-s.timer*s.timer*8)
      else pos.y=.106+Math.max(0,.145*Math.sin(s.timer*17)) * Math.exp(-s.timer*4.7)
    }
    this.obj.position.copy(pos)
    this.obj.quaternion.setFromUnitVectors(Y, V(-dir.x,-dir.y,-dir.z).normalize())
    this.obj.rotateY(t*11)
    this.obj.scale.setScalar(1-.02*b.z)
    this.halo.position.copy(pos);this.halo.scale.setScalar((fast?.764:.575)*(1-.023*b.z))
    this.halo.visible=!down;this.halo.material.opacity=s.phase==='serve'?.4:.79
    this.scuff.position.set(b.x,.021,b.z);this.scuff.scale.setScalar(.73+b.y*.11)
    const disguised=f && s.players[f.by].technique==='feint' && f.time<.16
    this.marker.visible=!!f && cues && rally && !f.netHit && !disguised
    if(f) {
      this.marker.position.set(f.to.x,.018,f.to.z)
      this.marker.rotation.z=t*1.74
      this.marker.scale.setScalar(.87+.08*Math.sin(t*6)+clamp((f.duration-f.time)*.31,0,.31))
    }
    for(let n=0;n<this.trail.length;n++){
      const obj=this.trail[n]
      obj.visible=!!f&&rally&&f.time>.012*n
      if(!obj.visible||!f)continue
      const a=sample(f, f.time-.012*n),b=sample(f, f.time-.012*(n+1))
      const vec=V(a.x-b.x,a.y-b.y,a.z-b.z)
      this.trailMat[n].color.set(fast?0xffb941:0xf3ff86)
      obj.position.set((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5);obj.scale.y=vec.length()+.008
      obj.quaternion.setFromUnitVectors(Y,vec.normalize())
    }
    if(s.hits!==this.lastHit){
      this.lastHit=s.hits
      if(f)this.hitAt.set(f.from.x,f.from.y,f.from.z)
    }
    const age=f?.time??10,life=age/(fast?.358:.267)
    this.shock.visible=!!f&&life<1&&fx
    if(this.shock.visible){
      this.shock.position.copy(this.hitAt);this.shock.scale.setScalar(.2+life*(fast?2.27:1.42))
      ;(this.shock.material as T.MeshBasicMaterial).opacity=1-life
    }
    for(let j=0;j<this.sparks.length;j++){
      const spark=this.sparks[j]
      spark.visible=this.shock.visible
      if(!spark.visible)continue
      const theta=TAU*(j+.143)/16
      const radius=.14+Math.sqrt(life)*(.395+.07*(j%4))*(fast?1.57:.86)
      spark.position.copy(this.hitAt).add(V(Math.cos(theta)*radius,Math.sin(theta)*radius-.22*life*life,Math.cos(theta*4)*.33*life))
      spark.scale.set(.027*(1-life),.176*(1-life),.021*(1-life));spark.rotation.z=theta-Math.PI/2
    }
  }
}
