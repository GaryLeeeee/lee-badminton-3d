import * as T from 'three'
import { bake, box, curve, cyl, egg, group, loft, mesh, paint, panel, PI, ring, rod, shadow, TAU, V, Y, Z, type Point } from './art'
import { clamp, type Player, type Vec, sideOf } from '../game/model'
import { airTime, diveTime, jumpHeight } from '../game/technique'

const cotton=0xfffefa, ink=0x112141, sole=0x162644
export const kits = [
  {main:0x1466f9,deep:0x12358f,trim:0x53f2ff,ink:0x0a2254,skin:0xffbe8e, hair:0x19213e,lite:0x283254,shade:0x101831,iris:'#23577c',number:'07'},
  {main:0xff4935,deep:0xc62247,trim:0xffce34,ink:0x4b1940,skin:0xffc395, hair:0x602738,lite:0x8c3a36,shade:0x3b192c,iris:'#a34317',number:'11'},
  {main:0x06b6dc,deep:0x006398,trim:0xd4fe44,ink:0x123767,skin:0xe49868, hair:0x293049,lite:0x3b4168,shade:0x141935,iris:'#255078',number:'19'},
  {main:0xff7a21,deep:0xc83832,trim:0xffec7a,ink:0x4b2334,skin:0xf5b183, hair:0xa14823,lite:0xde7130,shade:0x762e1f,iris:'#7f3f1e',number:'23'}
]
type Palette = typeof kits[0]

function face(k: Palette, girl:boolean, closed:boolean) {
  const mat = paint(1024,512,c=>{
    c.fillStyle = '#'+k.skin.toString(16); c.fillRect(0,0,1024,512)
    const oval=(x:number,y:number,a:number,b:number,color:string|CanvasGradient)=>{
      c.fillStyle=color; c.beginPath()
      if (c.ellipse) c.ellipse(x,y,a,b,0,0,TAU)
      else {
        c.save(); c.translate(x,y); c.scale(a,b)
        c.arc(0,0,1,0,TAU); c.restore()
      }
      c.fill()
    }
    c.save(); c.translate(512,0)
    for(const dir of [-1,1]){
      c.save();c.scale(dir,1)
      const blush=c.createRadialGradient(92,350,3,92,350,35)
      blush.addColorStop(0,'rgba(255,92,82,.32)');blush.addColorStop(1,'rgba(244,79,71,0)')
      c.fillStyle=blush;c.fillRect(52,315,80,70)
      const cx=62,cy=297
      if (!closed) {
        oval(cx,cy,23,40,'#fff9ef')
        oval(cx-2,cy-1,18.8,37,'#25172b')
        const grad=c.createLinearGradient(60,260,60,325)
        grad.addColorStop(0,'#110f24');grad.addColorStop(.45,'#211727');grad.addColorStop(1,k.iris)
        oval(cx-2,cy,16.7,33,grad)
        oval(cx-2,cy-4,10.5,24,'#171327')
        oval(cx-1-6*dir,cy-19,6.6,8.6,'white')
        oval(cx-2+6*dir,cy+17,3.3,4.2,'#ffedce')
        c.fillStyle='#1b1528'; c.beginPath();c.moveTo(39,288);c.bezierCurveTo(43,241,75,240,85,271)
        c.lineTo(girl?96:86,girl?259:268);c.quadraticCurveTo(92,276,84,286)
        c.bezierCurveTo(76,248,45,261,39,288);c.fill()
        if (girl){ c.lineWidth=4;c.strokeStyle='#29172c';c.beginPath();c.moveTo(78,260);c.lineTo(84,251);c.stroke() }
      } else {
        c.strokeStyle='#1a1324';c.lineWidth=8;c.lineCap='round';c.beginPath();c.moveTo(41,297);c.quadraticCurveTo(60,275,81,297);c.stroke()
      }
      c.translate(0,15); c.fillStyle='#'+k.shade.toString(16); c.beginPath()
      if (!girl) {
        c.moveTo(31,218);c.quadraticCurveTo(68,192,90,206);c.quadraticCurveTo(75,204,32,228)
      } else {
        c.moveTo(34,218);c.quadraticCurveTo(62,189,88,215);c.quadraticCurveTo(62,200,34,227)
      }
      c.closePath(); c.fill()
      c.restore()
    }
    c.lineCap='round'; c.strokeStyle='#762d32'; c.lineWidth=5
    c.beginPath(); c.moveTo(-17,374);c.quadraticCurveTo(0,389,18,370);c.stroke()
    c.restore()
  })
  mat.side=T.FrontSide
  return mat
}
// A tapered, curved lock, with each ring perpendicular to the hair flow.
function lock(parent:T.Object3D, color:number, points:Point[], widths:number[], thickness=.75, axis=Z) {
  const path=new T.CatmullRomCurve3(points.map(a=>V(...a)))
  const pos:number[]=[],idx:number[]=[]
  const n=14, seg=16
  for(let i=0;i<=n;i++){
    const t=i/n, center=path.getPoint(t), tangent=path.getTangent(t)
    const x=V().crossVectors(axis,tangent).normalize(), y=V().crossVectors(tangent,x)
    const a=t*(widths.length-1), j=Math.min(Math.floor(a),widths.length-2),w=T.MathUtils.lerp(widths[j],widths[j+1],a-j)
    for(let l=0;l<seg;l++){
      const pt=center.clone().addScaledVector(x,w*Math.cos(l/seg*TAU)).addScaledVector(y,w*thickness*Math.sin(l/seg*TAU))
      pos.push(pt.x,pt.y,pt.z)
      if (i) {
        const a=(i-1)*seg+l,b=(i-1)*seg+(l+1)%seg
        idx.push(a,b,a+seg,b,b+seg,a+seg)
      }
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals()
  return mesh(parent,geo,color)
}

function makeHead(head:T.Group, i:number, girl:boolean) {
  const k=kits[i], open=face(k,girl,false), shut=face(k,girl,true)
  const skin = loft(head,open,[
    [-.345,.006,.006,0,.036],[-.334,.113,.115,0,.04],[-.30,.213,.211,0,.038],
    [-.245,.292,.276,0,.024],[-.17,.347,.318,0,.01],[-.084,.377,.347],
    [.001,.383,.352],[.085,.38,.349],[.16,.369,.337],[.235,.342,.316],
    [.295,.291,.27],[.346,.189,.19],[.37,.001,.001]
  ],56)
  egg(head,k.skin,0,-.141,.346,.023,.018,.019)
  for(const s of [-1,1]) {
    egg(head,k.skin,s*.372,-.074,-.018,.067,.086,.055)
    egg(head,0xeb8568,s*.386,-.073,.022,.032,.048,.02,true)
    if(girl) egg(head,0xffdf73,s*.392,-.137,.037,.019,.019,.019,true)
  }
  egg(head,k.shade,0,.065,-.125,.418,.405,.352)
  egg(head,k.hair,0,.19,-.022,.425,.309,.394)
  // Knitted sweatband and piping, with a small slanted insignia.
  const band = group(head,0,.145,0);band.rotation.z=girl?.035:-.035
  const main = i===3 || i===2 ? k.main : cotton
  loft(band,main,[[-.058,.398,.366],[-.048,.406,.374],[.029,.401,.370],[.058,.391,.356]])
  loft(band,i>1?cotton:k.main,[[-.045,.407,.375],[-.034,.407,.376]])
  for (let j=0;j<2;j++) box(band,i>1?cotton:k.main,(j-.5)*.029,-.004,.375,.016,j?.031:.043,.007).rotation.z=-.43
  const pony = group(head, .035,.383,-.308)
  for (const d of [-1,1]) {
    const side=group(head,d*.30,.025,.151);side.rotation.y=d*.76
    lock(side,k.hair,[[0,.27,-.08],[d*.027,.145,.01],[d*.018,.015,.049],[d*.025,girl?-.16:-.112,.045]],[.02,.091,.061,.002],.78)
    lock(side,k.shade,[[d*.03,.20,-.12],[d*.09,.055,-.04],[d*.063,-.051,-.024]],[.06,.078,0])
  }
  if (girl) {
    egg(pony,k.trim,0,.008,-.029,.158,.149,.123)
    lock(pony,k.hair,[[0,.02,-.073],[.045,.103,-.177],[.11,.047,-.328],[.126,-.184,-.456],[.183,-.415,-.476],[.296,-.49,-.416]],[.082,.173,.183,.144,.083,.001],.93,V(1,0,0))
    lock(pony,k.lite,[[.034,.057,-.11],[.072,.212,-.21],[.132,.122,-.39],[.2,-.14,-.502]],[.018,.065,.07,.001],.87,V(1,0,0))
    lock(pony,k.shade,[[-.01,-.005,-.15],[-.036,-.01,-.263],[.003,-.175,-.385],[.02,-.325,-.36]],[.036,.119,.071,.001],.9,V(1,0,0))
    lock(head,k.hair,[[.188,.326,.172],[.023,.343,.271],[-.194,.25,.302],[-.319,.10,.24],[-.338,-.04,.236]],[.062,.142,.116,.063,0],.70)
    lock(head,k.lite,[[.123,.346,.211],[.011,.347,.368],[-.154,.27,.385],[-.322,.175,.288]],[.004,.032,.027,.001],.56)
    lock(head,k.hair,[[.006,.404,.134],[.205,.323,.248],[.325,.19,.235],[.39,.049,.125]],[.046,.125,.09,0])
    lock(head,k.lite,[[.111,.365,.25],[.265,.302,.304],[.347,.15,.249]],[.01,.044,.001])
    lock(head,k.hair,[[.068,.32,.304],[-.052,.235,.359],[-.194,.125,.348]],[.085,.056,.002])
    if(i===2){
      egg(head,k.hair,-.285,.34,-.159,.18,.16,.167)
      egg(head,k.hair,.285,.34,-.159,.18,.16,.167)
    }
  } else {
    const tie=group(head,-.176,-.049,-.379)
    tie.rotation.y=.39
    egg(tie,main,0,0,0,.071,.053,.055)
    lock(tie,main,[[0,0,0],[.006,-.067,-.05],[-.082,-.213,-.083]],[.017,.043,.026],.19)
    lock(tie,main,[[.007,0,0],[-.08,-.016,-.06],[-.191,.049,-.067]],[.008,.043,.017],.24)
    const hd = group(head); if(i===3) hd.rotation.y=.21
    lock(hd,k.hair,[[-.327,.204,.065],[-.215,.345,.17],[.045,.376,.217],[.302,.441,.113],[.407,.55,.009]],[.115,.18,.186,.105,.001],.95)
    lock(hd,k.hair,[[-.371,.231,.052],[-.34,.421,.096],[-.17,.504,.095],[-.079,.61,.001]],[.072,.117,.094,.001])
    lock(hd,k.lite,[[-.345,.272,.205],[-.186,.395,.323],[.067,.426,.38],[.27,.478,.255],[.371,.548,.115]],[0,.038,.042,.025,0],.56)
    lock(hd,k.hair,[[-.31,.216,.225],[-.126,.298,.337],[.142,.276,.366],[.348,.351,.267]],[.095,.132,.10,0],.82)
    lock(hd,k.hair,[[-.272,.315,.234],[-.201,.179,.337],[-.215,.064,.324]],[.084,.07,0])
    lock(hd,k.hair,[[-.369,.309,.088],[-.351,.197,.2],[-.279,.048,.267]],[.073,.073,0])
    lock(hd,k.shade,[[.147,.248,.302],[.267,.177,.296],[.292,.081,.258]],[.054,.056,0])
    lock(hd,k.hair,[[.124,.285,.231],[.344,.271,.173],[.495,.34,.062]],[.12,.11,.001])
    lock(hd,k.lite,[[-.26,.248,.333],[-.079,.289,.435],[.117,.286,.446]],[.002,.022,.001])
    lock(hd,k.hair,[[-.291,.23,.04],[-.422,.135,.022],[-.489,.143,-.081]],[.094,.067,.001])
    for(let n=-2;n<3;n++) {
      const x=n*.121
      lock(hd,n%2?k.hair:k.shade,[[x,.346,-.201],[x*1.2,.154,-.337+x*x],[x*1.34,-.004,-.38+x*x],[x*1.2-.04,-.145,-.361+x*x]],[.088,.116,.108,0])
    }
  }
  bake(pony)
  bake(head)
  return {pony, blink:(yes:boolean)=>{skin.material=yes?shut:open}}
}

function crest(p:T.Object3D, k:Palette, back:boolean) {
  const label=paint(256,256,c=>{
    c.fillStyle='white';c.textAlign='center'
    c.font='italic 900 160px Arial';c.fillText(k.number,128,188)
    if(back){
      c.font='bold 32px Arial';c.fillText('R U S H',128,58)
      c.fillStyle='#'+k.trim.toString(16);c.fillRect(64,208,128,9)
    }
  },true)
  const m=panel(p,label,0,.289,back?-.158:.157,back?.28:.19,back?.28:.19)
  if(back) m.rotation.y=PI
}
function torso(p:T.Object3D,k:Palette,girl:boolean) {
  loft(p,k.main,[[0,.219,.151],[.045,.22,.154],[.19,.187,.14],[.33,.209,.152],[.414,.24,.144],[.476,.18,.127],[.493,.112,.104]])
  loft(p,k.deep,[[-.006,.218,.157],[.036,.226,.158],[.077,.217,.157]])
  loft(p,k.trim,[[.063,.218,.158],[.076,.218,.158]])
  cyl(p,k.skin,0,.50,0,.093,.103,.223)
  loft(p,k.deep,[[.454,.148,.13],[.495,.121,.115],[.507,.105,.099]])
  loft(p,cotton,[[.472,.144,.131],[.489,.128,.121]])
  for (const d of [-1,1]) {
    rod(p,k.deep,[d*.103,.478,.089],[0,.399,.156],.022)
    rod(p,cotton,[d*.096,.483,.098],[0,.423,.154],.012)
    curve(p,k.deep,[[d*.184,.392,.07],[d*.177,.26,.078],[d*.164,.155,.088],[d*.196,.019,.063]],.031)
    curve(p,k.trim,[[d*.206,.392,.053],[d*.195,.295,.049],[d*.182,.165,.066],[d*.214,.055,.049]],.011)
    curve(p,cotton,[[d*.096,.489,.049],[d*.172,.475,.042],[d*.221,.447,.04]],.013)
    for (let j=0;j<3;j++) {
      const stripe=box(p,j===0?k.trim:cotton,d*(.10+j*.014),.124+j*.033,.127-j*.006,.067,.009,.01)
      stripe.rotation.z=d*.5;stripe.rotation.y=d*.39
    }
  }
  crest(p,k,true);crest(p,k,false)
  if(girl) {
    loft(p,k.ink,[[-.163,.288,.213],[-.066,.253,.193],[.013,.209,.164]])
    loft(p,k.trim,[[-.159,.291,.216],[-.143,.285,.214]])
    loft(p,cotton,[[-.138,.283,.213],[-.131,.28,.213]])
  } else {
    box(p,k.ink,0,-.052,-.007,.436,.18,.305,.066)
    box(p,k.deep,0,.005,0,.425,.055,.324,.024)
  }
  bake(p)
}

export function racket(p:T.Object3D,k:Palette) {
  cyl(p,ink,0,.005,0,.023,.027,.222,14)
  cyl(p,k.trim,0,-.103,0,.027,.03,.025,16)
  cyl(p,k.main,0,.108,0,.024,.028,.037)
  for(let i=0;i<8;i++) cyl(p,0x394966,0,-.08+i*.023,0,.027-i*.0004,.027-i*.0004,.004,12)
  cyl(p,0xc5d5ea,0,.294,0,.010,.012,.355,10)
  cyl(p,ink,0,.406,0,.012,.012,.082)
  const rim=ring(p,k.ink,0,.7,0,.221,.019,56);rim.scale.y=1.18
  const stripe=ring(p,k.trim,0,.7,0,.223,.010,56);stripe.scale.y=1.184;stripe.position.z=.015
  const stripeB=ring(p,k.trim,0,.7,0,.223,.010,56);stripeB.scale.y=1.184;stripeB.position.z=-.015
  for (const d of [-1,1]) {
    rod(p,k.ink,[0,.411,0],[d*.068,.456,0],.012,.016)
    for(let j=0;j<2;j++){
      const arc=mesh(p,new T.TorusGeometry(.222,.0196,8,15,.63),j?k.main:cotton,0,.7,0)
      arc.rotation.z=(d>0?-.29:PI-.29)+(j===0?.35:-.28)
      const anchor = group(p,0,.70,0);anchor.scale.y=1.18;anchor.add(arc);arc.position.y=0
    }
  }
  for(let j=-7;j<=7;j++){
    const u=j/8,a=Math.sqrt(1-u*u)
    rod(p,0xe4fbff,[u*.215,.70-.25*a,0],[u*.215,.70+.25*a,0],.0018,.0018,4)
    rod(p,0xe4fbff,[-a*.216,.70+u*.25,0],[a*.216,.70+u*.25,0],.0018,.0018,4)
  }
  bake(p)
}
function shoe(p:T.Object3D,k:Palette){
  box(p,sole,0,-.063,.051,.19,.057,.346,.026)
  box(p,cotton,0,-.027,.051,.197,.067,.351,.031)
  egg(p,cotton,0,.008,.069,.098,.079,.167)
  egg(p,k.main,0,.03,-.029,.099,.085,.105)
  box(p,k.deep,0,.006,-.098,.177,.07,.075,.032)
  box(p,k.trim,0,.064,-.123,.052,.071,.021,.009)
  for(let j=0;j<3;j++) box(p,k.deep,0,.088-j*.009,.025+j*.029,.111,.012,.011).rotation.x=.31
  for (const d of [-1,1]){
    curve(p,k.main,[[d*.083,.032,.155],[d*.097,.011,.069],[d*.097,.045,-.033]],.012)
    rod(p,k.trim,[d*.095,-.036,-.061],[d*.095,-.036,.012],.012)
  }
  bake(p)
}
function segment(parent:T.Group,color:number,r1:number,r2:number,length:number) {
  const g=group(parent)
  cyl(g,color,0,length*.5,0,r2,r1,length,20)
  egg(g,color,0,0,0,r1,r1*.88,r1,true)
  egg(g,color,0,length,0,r2,r2*.93,r2,true)
  const delta=V()
  return {g,move(a:T.Vector3,b:T.Vector3) {
    delta.subVectors(b,a)
    g.position.copy(a);g.scale.y=delta.length()/length
    g.quaternion.setFromUnitVectors(Y,delta.normalize())
  }}
}
function makeSide(p:T.Group,k:Palette,dir:number,girl:boolean) {
  const thigh=segment(p,k.skin,.094,.071,.264), calf=segment(p,k.skin,.074,.054,.308)
  const sneaker=group(p);shoe(sneaker,k)
  cyl(thigh.g,k.ink,0,girl?.033:.062,0,girl?.099:.121,.117,girl?.121:.215)
  if(!girl){
    cyl(thigh.g,k.main,0,.163,0,.122,.122,.036)
    cyl(thigh.g,k.trim,0,.141,0,.123,.123,.013)
    box(thigh.g,k.main,dir*.117,.083,0,.011,.124,.047)
  }
  cyl(calf.g,cotton,0,.224,0,.063,.072,.184)
  cyl(calf.g,k.deep,0,.161,0,.071,.072,.021)
  cyl(calf.g,k.main,0,.187,0,.07,.071,.01)
  const upper=segment(p,k.skin,.076,.062,.237),lower=segment(p,k.skin,.064,.048,.23)
  egg(upper.g,k.main,0,.029,0,.106,.104,.104)
  cyl(upper.g,k.main,0,.074,0,.094,.105,.146)
  cyl(upper.g,k.deep,0,.145,0,.095,.096,.032)
  cyl(upper.g,k.trim,0,.158,0,.095,.096,.013)
  cyl(lower.g,k.main,0,.174,0,.062,.065,.091)
  cyl(lower.g,cotton,0,.166,0,.065,.065,.05)
  egg(lower.g,k.skin,0,.259,0,.069,.081,.076)
  egg(lower.g,k.skin,-dir*.043,.244,.03,.037,.05,.047,true)
  for(const b of [thigh,calf,upper,lower]) bake(b.g)
  return {dir,thigh,calf,sneaker,upper,lower}
}
export class Athlete {
  root:T.Group
  torso:T.Group
  head:T.Group
  bat:T.Group
  shade:T.Mesh
  face: ReturnType<typeof makeHead>
  limbs: ReturnType<typeof makeSide>[]
  girl:boolean
  private gait=0
  private motion=0
  private swing=0
  constructor(parent:T.Object3D, readonly i:number) {
    const k=kits[i], girl=this.girl=i===1||i===2
    this.root=group(parent)
    this.shade=shadow(this.root,0,0,1.25,.81)
    this.torso=group(this.root);torso(this.torso,k,girl)
    this.head=group(this.torso,0,.826,.012)
    this.face=makeHead(this.head,i,girl)
    this.bat=group(this.root);racket(this.bat,k)
    this.limbs=[-1,1].map(d=>makeSide(this.root,k,d,girl))
    if(girl) this.root.scale.setScalar(.97)
  }

  pose(t:number,dt:number,pose:'home'|'team'|'serve'|'play'|'win'|'lose'|'ready',p?:Player,ball?:Vec,phase=0) {
    // Finish the landing before celebrating, even when the save just missed.
    if(p?.dive) pose='play'
    const home=pose==='home'||pose==='team',win=pose==='win',loss=pose==='lose',serve=pose==='serve'
    const i=this.i, sign=sideOf(i), dir=home ? -sign : -1
    const bob=Math.sin(t*2.6+i*1.2), swing=p?.swing??0, speed=p ? Math.hypot(p.vx,p.vz) : 0
    this.gait += dt*Math.min(16,speed*3.1)
    this.motion = home?0:T.MathUtils.damp(this.motion,Math.min(1,speed/3.5),14,dt)
    const smooth=T.MathUtils.smoothstep
    const fall=p?.dive??0, elapsed=diveTime-fall
    const prone=smooth(elapsed,0,.17)*smooth(fall,0,.46)
    const extension=smooth(elapsed,0,.09)*smooth(fall,.28,.58)
    const brace=smooth(elapsed,.105,.28)*smooth(fall,.06,.31)
    const rise=jumpHeight(p?.jump??0)
    const coil=p?.jump && !swing ? smooth(airTime-p.jump,0,.08)*smooth(p.jump,.08,.23) : 0
    const gait = this.gait, running=this.motion*(1-prone)*Math.max(0,1-rise*1.9)
    const serveSwing=p?.stroke==='serve', smash=p?.stroke==='smash', high=(p?.reachY??0)>2.12
    this.swing = home ? 0 : swing>0 ? swing : Math.max(0,this.swing-dt)
    const hit = this.swing>0 ? clamp((.37-this.swing)/.37,0,1) : -1
    const active=hit>=0&&!fall
    const slice=p?.technique==='feint' && p.stroke==='drop'
    const through=active ? Math.sin(Math.pow(hit,.75)*PI)*(slice?.36:1) : 0
    const impact = active ? 1-T.MathUtils.smoothstep(hit,.07,.89) : 0
    const leap=active&&high&&!p?.jump&&p?.technique!=='jump'&&!slice ?
      Math.max(0,Math.cos((hit-.16)*2.4))*(smash?.17:.10) : 0
    const cheer = win?Math.max(0, Math.sin(phase*7.8-.7)) : 0
    const jump=rise+leap+cheer*.15
    const hip=(home?.715:.66)+jump+rise*.19+.011*bob+Math.abs(Math.sin(gait))*.052*running-(p?.dash?.06:0)-prone*.38
    const leanX=p?clamp(-sign*p.vx*.016,-.122,.122):0
    const spine=this.torso
    spine.position.set(leanX*.38,hip,0)
    spine.rotation.set((home?.014:.11)+through*.13+running*.12+(loss?.14:0)+1.235*prone-.21*coil,
      (home?dir*.23:.10)+Math.sin(gait)*.23*running+dir*(through*.72-impact*.4-.63*coil),
      -leanX+(home?-dir*.04:0)+dir*(rise*.32+extension*.18))
    spine.updateMatrix()
    const lookX=p && ball ? clamp((ball.x-p.x)*-sign*.105,-.4,.4) : 0
    const lookY=ball?clamp((ball.y-1.6)*.14,-.09,.36):0
    this.head.rotation.set((home?.018:-.1)-lookY-.08*running+.009*bob+(loss?.39:0)-(win?.13:0)-.65*prone,
      home?-dir*.31+.03*bob:lookX-spine.rotation.y*.72,(home?dir*-.054:.013*bob)+leanX*.45)
    this.face.pony.rotation.x=.06*bob+Math.sin(gait*2)*running*.3+through*.31
    this.face.pony.rotation.z=Math.sin(t*3.1+i)*.098+leanX*2
    this.face.blink(((t+i*1.163+1.29)%4.88)<.104 || (win && cheer>.92))
    this.shade.scale.setScalar(1-jump*.49+prone*.24)
    const inv=this.root.scale.x
    const reach=p ? V(-p.reachX*sign/inv,p.reachY/inv,-p.reachZ*sign/inv) : V()
    for(const {dir:d,thigh,calf,sneaker,upper,lower} of this.limbs){
      const stride=Math.cos(gait)*running*d, lift=Math.max(0,Math.sin(gait)*d)*running
      const base=V(d*.126,-.04,0).applyMatrix4(spine.matrix)
      const ankle=V(d*(home?.213:.231)+stride*leanX,.094+jump+lift*.125,
        (home?.094*dir*d:-.085*d)+stride*.31-lift*.053)
      ankle.y+=rise*(d===dir?.19:.24)
      ankle.z+=rise*(d===dir?.19:-.43)
      ankle.lerp(V(d*.19,.115+.08*extension,-.56+.17*brace*(d===dir?1:0)),prone)
      const knee=V().lerpVectors(base,ankle,.5)
      knee.z+=Math.sqrt(Math.max(.001,.315**2-base.distanceToSquared(ankle)*.25))*.84 + lift*.04
      knee.x+=d*.027
      thigh.move(base,knee); calf.move(knee,ankle)
      sneaker.position.copy(ankle); sneaker.rotation.set(lift*.54+jump*.6-stride*.16+prone*.72,d*(home?.27:.31)-leanX,0)
      const shoulder = V(d*.221,.392,0).applyMatrix4(spine.matrix)
      let hand=V(d*.363,hip+.29+.02*bob,.286-stride*.17)
      let axis=V(d*.45,.81,.34).normalize()
      if (home) {
        hand = d===dir ? V(d*.422,hip+.224+.024*bob,.28) : V(d*.278,hip+.166,.098)
        if(pose==='team'&&i<2){
          // Lower the lead players' rackets so both partners' faces remain visible.
          hand.set(d*.39,hip+.37+.03*bob,.31)
          axis=V(d*.26,-.9,.28).normalize()
        }else axis = V(d*(pose==='team'?.18:i===1?.355:.495)+bob*.027,.824,.045).normalize()
      } else if (serve) {
        hand = d===dir ? V(d*.501,hip+.203,.178) : V(d*.391,1.018,.375)
        axis=V(d*.11,-.42,.86).normalize()
      } else if(win || loss) {
        hand=win ? V(d*.449,hip+.729+cheer*.05,.113) : V(d*.337,hip-.041,.134)
        axis=win ? V(d*.357,.9,.05).normalize() : V(d*.321,-.678,.483).normalize()
      }
      if (d===dir) {
        if (fall) {
          hand.lerp(V(d*.36,.17,.42),brace)
          hand.lerp(V(d*.39,.22+(1-prone)*.74,.84),extension)
          axis.lerp(V(d*.55,.03,.84),brace).lerp(V(d*.07,-.05,1),extension).normalize()
        } else if (active) {
          const power=V().subVectors(reach,shoulder).normalize()
          if (Math.abs(power.y)>.86) power.x += d*.20
          power.normalize()
          const intended=reach.clone().addScaledVector(power,-.683)
          const follow=slice?V(d*.34,hip+.55,.49):V(-d*.136,hip+(serveSwing?.58:.365),.421)
          const followDir=slice?V(d*.36,.23,.9).normalize():V(-d*.854,serveSwing?.5:.102,.4).normalize()
          hand.lerp(follow,through).lerp(intended,impact)
          axis.lerp(followDir,through).lerp(power,impact).normalize()
        } else if (!home && !serve && !win && !loss && ball && ball.y>1.8 && p) {
          const prepare=clamp((3.6-Math.hypot(p.x-ball.x,p.z-ball.z))*.53,0,1)
          hand.lerp(V(d*.45,hip+.68,-.022),prepare)
          axis.lerp(V(d*.31,.71,-.5).normalize(),prepare).normalize()
          hand.lerp(V(d*.38,hip+.81,-.16),coil)
          axis.lerp(V(d*.11,.61,-.79),coil).normalize()
        }
      } else if (fall) {
        hand.lerp(V(d*.38,.10,.53),Math.max(prone,brace))
      } else if(coil) {
        hand.lerp(V(d*.43,hip+.73,.32),coil)
      } else if(active) {
        hand.lerp(V(d*.485,hip+.39,.165),impact).lerp(V(d*.326,hip+.15,-.112),through)
      }
      const delta=V().subVectors(hand,shoulder)
      if(delta.length()>.528)hand.copy(shoulder).addScaledVector(delta.normalize(),.528)
      const elbow=V().lerpVectors(shoulder,hand,.484)
      const curl=Math.sqrt(Math.max(.003,.268**2-shoulder.distanceToSquared(hand)*.25))
      const bend=V(d*.62,-.57,-.51)
      delta.subVectors(hand,shoulder).normalize()
      bend.addScaledVector(delta,-delta.dot(bend)).normalize()
      elbow.addScaledVector(bend,curl)
      upper.move(shoulder,elbow)
      lower.move(elbow,hand)
      if (d===dir) {
        this.bat.position.copy(hand)
        this.bat.quaternion.setFromUnitVectors(Y,axis)
        this.bat.rotateY(home?(i===1?.28:-.11):(.14+through*1.47-impact*.43))
      }
    }
  }
}
