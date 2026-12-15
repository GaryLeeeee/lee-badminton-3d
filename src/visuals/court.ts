import * as T from 'three'
import { bake, box, curve, cyl, group, ground, mesh, paint, panel, PI, rod, seedRandom, shadow, type Point } from './art'
import { HALF, LONG, NARROW, SHORT, WIDE, netHeight } from '../game/model'

const snow=0xeaffff, blue=0x165dce, navy=0x112d62, lemon=0xd6ff39
const rail=0xe5f4fc, steel=0x364965
export const lightPalettes=[
  {top:0x137ff6, low:0xb5eeff, fog:0xc3efff, sun:0xfff3d9, hemi:0xfffeff, floor:0xa6c5ff, key:2.04,ambient:1.97,back:1.16},
  {top:0x7950ba, low:0xffb797, fog:0xffbf9c, sun:0xffbf73, hemi:0xffede6, floor:0xb2a1ff, key:1.96,ambient:1.85,back:1.72},
  {top:0x071841, low:0x254987, fog:0x354ea2, sun:0xbbdbff, hemi:0xc0daff, floor:0x6491ef, key:1.75,ambient:1.74,back:1.94}
]
function branding(c:CanvasRenderingContext2D,x:number,y:number,scale:number,color:string,alt:string) {
  c.save(); c.translate(x,y);c.scale(scale,scale)
  c.transform?.(1,0,-.19,1,0,0);c.fillStyle=color
  for(let i=0;i<3;i++){c.fillRect(i*22,-12,16,42-i*7)}
  c.fillStyle=alt;c.beginPath();c.arc(33,-22,26,Math.PI,2*PI);c.fill()
  c.fillStyle=color;c.font='1000 74px Arial';c.fillText('RUSH',84,21);c.restore()
}
function boardMat(index:number) {
  return paint(1024,192,c=>{
    const dark=index===0, red=index===2
    c.fillStyle=dark?'#123c93':red?'#ff6540':'#eef9ff';c.fillRect(0,0,1024,192)
    const tint=dark?'#2455bd':red?'#ff7b4c':'#c7ebfe'
    c.save(); c.transform?.(1,0,-.34,1,0,0)
    for(let x=0;x<1200;x+=78){
      c.fillStyle=tint
      if(x<270 || x>772)c.fillRect(x,0,52,192)
    }
    c.restore()
    branding(c,289,111,1.54,dark||red?'white':'#1657bd',dark?'#d4ff36':red?'#fff167':'#f96238')
  })
}
function flooring() {
  return paint(1024,2048,c=>{
    const g=c.createLinearGradient(0,0,1024,2048)
    g.addColorStop(0,'#13ae9d');g.addColorStop(.42,'#13a99e');g.addColorStop(1,'#069c91')
    c.fillStyle=g;c.fillRect(0,0,1024,2048)
    for(let n=0;n<8;n++){
      c.fillStyle='rgba(228,255,255,.024)'
      c.fillRect(0,n*256,1024,128)
    }
    const rand=seedRandom(322)
    const grains = c.canvas?.width >= 1024 ? 90000 : 8000
    for(let n=0;n<grains;n++) {
      c.fillStyle=rand()>.5?'rgba(255,255,255,.038)':'rgba(0,24,68,.065)'
      c.fillRect(rand()*1024,rand()*2048,1.5,1.5)
    }
  })
}
function buildNet(p:T.Object3D){
  const g=group(p)
  for (const d of [-1,1]) {
    const x=d*3.125
    box(g,navy,x,.068,0,.32,.136,.56,.045)
    box(g,blue,x,.143,0,.235,.078,.4,.032)
    for(const j of [-1,1])rod(g,steel,[x-.134,.062,j*.182],[x+.134,.062,j*.182],.056)
    cyl(g,lemon,x,.831,0,.05,.055,1.453)
    cyl(g,navy,x,.291,0,.066,.066,.328)
    cyl(g,navy,x,1.565,0,.065,.064,.108)
    cyl(g,snow,x,1.592,0,.068,.068,.03)
    cyl(g,blue,x,.815,0,.055,.055,.28)
    rod(g,navy,[x,.81,0],[d*WIDE,.81,0],.017)
    shadow(g,x,0,.77,.91)
  }
  const netTex=paint(128,128,c=>{
    c.fillStyle='rgba(15,45,76,.064)';c.fillRect(0,0,128,128)
    c.fillStyle='#153253';c.fillRect(0,0,128,4);c.fillRect(0,0,3,128)
  },true)
  netTex.map!.wrapS=netTex.map!.wrapT=T.RepeatWrapping;netTex.map!.repeat.set(108,13)
  netTex.map!.anisotropy=4; netTex.opacity=.76
  const netGeometry=new T.PlaneGeometry(2*WIDE,.714,48,1)
  for(let i=0;i<netGeometry.attributes.position.count;i++) {
    const v=netGeometry.attributes.position
    v.setY(i,v.getY(i)+netHeight(v.getX(i))-.385)
  }
  const net = mesh(g,netGeometry,netTex);net.castShadow=false;net.receiveShadow=false
  const top:Point[]=[],bottom:Point[]=[]
  for(let n=0;n<15;n++) {
    const x=(n/7-1)*3.13
    top.push([x,netHeight(x)-.026,0])
    bottom.push([x,netHeight(x)-.744,0])
  }
  curve(g,snow,top,.031,38,8)
  curve(g,0x183451,bottom,.0095,36)
  for(const d of [-1,1])box(g,0xe6fdff,d*WIDE,1.169,0,.035,.753,.023)
  bake(g)
}
function sidelines(p:T.Object3D) {
  const base = group(p)
  box(base,0x2277d0,0,-.15,0,20.4,.288,24.4,.12)
  box(base,0x80c8ea,0,-.384,0,20.54,.22,24.54,.1)
  // Keep plenty of level run-off beyond both baselines.
  ground(base,0x1786cd,0,-.005,0,16.3,20.3)
  ground(base,0x058b8d,0,-.001,0,8.78,16.06)
  ground(base,flooring(),0,.0005,0,2*WIDE+.04,2*HALF+.04)
  const line=.052
  for(const s of [-1,1]) {
    for (const x of [NARROW,WIDE]) box(base,snow,x*s,.003,0,line,.002,HALF*2+line)
    for (const z of [HALF,LONG,SHORT]) box(base,snow,0,.0032,z*s,2*WIDE+line,.002,line)
    box(base,snow,0,.003,(SHORT+HALF)*.5*s,line,.003,HALF-SHORT)
    for (const d of [-1,1]){
      box(base,0x4aaff0,s*4.665,.002,d*6.78,.03,.001,3.9)
      for(let k=0;k<3;k++)box(base,0x57befe,s*(4.61+.08*k),.002,d*4.44,.045,.002,.39).rotation.y=-.34
    }
  }
  const courtLogo=paint(1024,200,c=>{
    c.fillStyle='#d9fefe';c.textAlign='center'
    c.font='italic 900 90px Arial';c.fillText('FEATHER  RUSH',512,123)
  },true)
  courtLogo.opacity=.72
  for(const d of [-1,1]) {
    const word=ground(base,courtLogo,0,.012,d*8.22,3.09,.51)
    word.rotation.z=d===-1?0:PI
  }
  bake(base,false,true)
}
function boundaries(p:T.Object3D) {
  const surround=group(p),ads=[boardMat(0),boardMat(1),boardMat(2)]
  const railSeg=(x:number,z:number,length:number,rot:number,index:number) => {
    const g=group(surround,x,0,z);g.rotation.y=rot
    box(g,0x173b71,0,.446,0,length,.886,.15)
    box(g,rail,0,.902,0,length,.066,.19)
    panel(g,ads[index],0,.469,.078,length-.036,.784)
    box(g,0x1b3963,0,.041,.069,length,.078,.11)
  }
  for(const d of [-1,1]) {
    for(let n=-2;n<=2;n++) {
      railSeg(n*3.82,d*10.62,3.816,d===-1?0:PI,[0,1,0,2,0][n+2])
      railSeg(d*9.39,n*4.19,4.182,-d*PI/2,[1,0,1,0,2][n+2])
    }
    // Bright rails frame the sea without obscuring the horizon.
    for (let j=-4;j<=4;j++) {
      const x=j*2.38
      cyl(surround,rail,x,.836,d*11.33,.043,.043,1.68,10)
      cyl(surround,blue,x,1.637,d*11.33,.056,.056,.132,10)
    }
    for(const y of [1.16,1.62])rod(surround,rail,[-9.5,y,d*11.33],[9.5,y,d*11.33],.032)
    for(const corner of [-1,1]){
      const g=group(surround,corner*7.49,0,d*9.3)
      cyl(g,navy,0,.531,0,.118,.166,1.06)
      cyl(g,rail,0,3.84,0,.073,.115,6.67)
      for(const x of [-.39,.39]) rod(g,steel,[0,6.39,0],[x,6.92,0],.041)
      const lights=group(g,0,7.21,0);lights.rotation.y=-corner*d*.5;lights.rotation.x=d*.47
      box(lights,steel,0,0,0,1.8,.88,.132,.06)
      for(let j=0;j<5;j++)for(let k=0;k<2;k++) {
        box(lights,0x91ccdf,j*.35-.7,k*.396-.2,-d*.07,.31,.341,.081,.024)
        box(lights,new T.MeshBasicMaterial({color:0xfffeea}),j*.35-.7,k*.396-.2,-d*.115,.256,.274,.011)
      }
    }
  }
  bake(surround)
}
function bench(parent:T.Group, x:number,z:number,s:number) {
  const g=group(parent,x,0,z);g.rotation.y=-s*PI/2
  for(const d of [-1,1]) {
    box(g,steel,d*1.15,.25,0,.066,.47,.425)
    box(g,steel,d*1.15,.58,-.219,.066,.752,.056)
  }
  for(let j=0;j<3;j++) box(g,snow,0,.49,-.194+.178*j,3.1,.082,.146,.026)
  for(let j=0;j<2;j++) box(g,rail,0,.693+.198*j,-.222,3.1,.154,.083,.018)
  box(g,s>0?blue:0xff592e,.78,.737,.016,.678,.42,.369,.124)
  curve(g,navy,[[.52,.89,.022],[.612,1.042,.022],[.915,1.042,.022],[1.04,.89,.022]],.028)
  box(g,navy,.78,.697,.202,.64,.066,.03)
  for (let i=0;i<2;i++) {
    cyl(g,snow,-.832+i*.183,.686,.02,.056,.068,.287)
    cyl(g,i===0?0x46cfeb:lemon,-.832+i*.183,.695,.02,.068,.069,.128)
    cyl(g,navy,-.832+i*.183,.853,.02,.032,.042,.061)
  }
  shadow(g,0,0,3.41,1.6)
  bake(g)
}
export function court(parent:T.Group) {
  sidelines(parent);buildNet(parent);boundaries(parent)
  for(const d of [-1,1]) for(const q of [-1,1]) bench(parent,d*5.93,q*3.03,d)
}
