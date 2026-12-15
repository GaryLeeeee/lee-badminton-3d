import * as T from 'three'
import { bake, box, curve, cyl, egg, group, mesh, PI, rod, seedRandom, shadow, TAU, V, type Point } from './art'
import { lightPalettes } from './court'

const skyVertex = `
  varying vec3 dir;
  void main() {
    dir = position;
    vec4 screen = projectionMatrix * modelViewMatrix * vec4(position,1.);
    gl_Position=screen.xyww;
  }`
const skyFragment = `
  varying vec3 dir;
  uniform vec3 topCol;
  uniform vec3 horizon;
  uniform vec3 sun;
  uniform float night;
  void main(){
    vec3 ray = normalize(dir);
    float f = pow(smoothstep(-.04,.45,ray.y),.56);
    vec3 col = mix(horizon,topCol,f);
    float a = dot(ray,normalize(sun));
    float falloff = exp(-max(0.,1.-a)*36.);
    col += mix(vec3(.33,.27,.174),vec3(.062,.068,.13),night)*falloff;
    col += mix(vec3(2.,1.78,1.27),vec3(.74,.91,1.),night)*smoothstep(.9984,.99865,a);
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
const white=0xf0f8fb,navy=0x183767
// Polygonal fronds with an arched centre and split, tapered blades.
function palm(parent:T.Object3D, x:number,z:number,h:number,bend:number,rnd:()=>number) {
  const plant=group(parent,x,0,z)
  const pot=group(plant);cyl(pot,0xf0fbff,0,.332,0,.633,.502,.667,12)
  cyl(pot,0xb7d5e8,0,.65,0,.675,.675,.134,12)
  cyl(pot,0x72523b,0,.724,0,.614,.614,.022,12)
  let prev:Point=[0,.62,0]
  for(let j=1;j<=12;j++){
    const k=j/12,next:Point=[bend*k*k,h*k+.63,.31*Math.sin(k*2.6)]
    rod(plant, j%2?0xb7744b:0xcc8753,prev,next,.175-k*.073,.155-k*.066,9)
    prev=next
  }
  const crown=group(plant,...prev)
  for (let j=0;j<14;j++){
    const high=j>8, l=(.82+.38*rnd())*h*(high?.36:.48)
    const g=group(crown);g.rotation.y=j*2.399
    const color=[0x069f71,0x129263,0x3abe56,0x79cb3c,0x3abb72][j%5]
    const vert:number[]=[],tri:number[]=[]
    function pt(u:number,d:number): Point {
      const v=l*.138*Math.pow(Math.max(0,Math.sin(u*PI)),.7)*d
      return [u*l+Math.abs(v)*.48, l*(u*(high?1.33:.68)-u*u*(high?1.11:1.03))-Math.abs(v)*.476, v]
    }
    const line:Point[]=[]
    for(let k=0;k<=9;k++) line.push(pt(k/9,0))
    curve(g,color,line,.017,12,4)
    for(let k=0;k<12;k++)for (const d of [-1,1]) {
      const a=k/12,b=(k+1)/12
      const im=vert.length/3
      vert.push(...pt(a,0),...pt(b,0),...pt(b-.015,d),...pt(a,d))
      tri.push(im,im+1,im+2,im+2,im+3,im, im+2,im+1,im,im,im+3,im+2)
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(vert,3))
    geo.setIndex(tri);geo.computeVertexNormals()
    const norm=geo.getAttribute('normal')
    for(let n=0;n<norm.count;n++)norm.setXYZ(n,.01,.86,.32)
    mesh(g,geo,color)
  }
  for(let j=0;j<3;j++) egg(crown,0x997334,rnd()*.32-.16,-.182,rnd()*.38-.19,.165,.19,.15,true)
  shadow(plant,0,0,2,1.55)
}
function awning(p:T.Group,x:number,z:number,sgn:number,accent:number){
  const g=group(p,x,0,z);g.rotation.y=sgn*-.5*PI
  for (let i=0;i<3;i++){
    box(g,0x61a3d8,0,.245*i,-.6*i,5.23,.488+.24*i,.68)
    for(let j=0;j<9;j++) {
      const xx=j*.561-2.24
      const mat=(i+j)%4===0?white:(i===1?0x2196d8:accent)
      box(g,mat,xx,.32+i*.36,-i*.61,.49,.091,.409,.031)
      box(g,mat,xx,.514+i*.36,-i*.61-.214,.489,.384,.074,.022).rotation.x=-.145
    }
  }
  for(const d of [-1,1]){
    cyl(g,white,d*2.52,1.66,-1.47,.067,.067,3.32)
    rod(g,white,[d*2.52,2.51,-1.47],[d*2.52,3.12,.647],.045)
  }
  for(let j=0;j<9;j++){
    const c=j%2?white:accent,x=(j-4)*.64
    box(g,c,x,3.313,-.442,.64,.092,2.56).rotation.x=.076
    box(g,c,x,3.116,.82,.64,.241,.078)
  }
}
function sail(p:T.Group,x:number,z:number,scale:number,accent:number){
  const g=group(p,x,-2.38,z);g.scale.setScalar(scale)
  box(g,white,0,.12,0,3.43,.39,.78,.172)
  box(g,navy,0,.07,0,3.52,.12,.803)
  cyl(g,navy,0,1.94,0,.024,.052,3.81)
  for(const d of [-1,1]){
    const tri=new T.BufferGeometry()
    tri.setAttribute('position', new T.Float32BufferAttribute([.08*d,.613,0,1.72*d,.613,.05,.08*d,d<0?3.66:2.89,0],3))
    tri.setIndex([0,1,2,2,1,0]);tri.setAttribute('normal',new T.Float32BufferAttribute([0,.2,1,0,.2,1,0,.2,1],3))
    mesh(g,tri,d<0?white:accent)
  }
}
function headland(p:T.Group,x:number,z:number,scale:number,rand:()=>number) {
  const g=group(p,x,-2.67,z);g.scale.setScalar(scale)
  egg(g,0x6ac7a4,0,.32,0,9,1.75,4,true)
  for(let n=0;n<20;n++){
    const dx=rand()*13-6.5
    egg(g,n%2?0x51ae77:0x6fbe5b,dx,1,-.2,rand()*2+.3,rand()*2+.54,1.65,true)
  }
  for(let j=0;j<7;j++)cyl(g,j%2?white:0xe24234,0,2.142+j*.888,0,1.06-j*.073,1.14-j*.073,.886,14)
  cyl(g,navy,0,7.97,0,1.02,1.11,.27,14)
  cyl(g,0xffe892,0,8.52,0,.662,.662,1.08,14)
  cyl(g,0xd6483e,0,9.38,0,0,1.08,.916,14)
  cyl(g,white,0,10.48,0,.034,.034,1.72,10)
  for(let j=-2;j<3;j++)box(g,navy,Math.sin(j*1.25)*.651,8.54,Math.cos(j*1.25)*.651,.089,1.17,.12)
}

export class Coast {
  private sky:T.Mesh<T.SphereGeometry,T.ShaderMaterial>
  private clouds:T.Group
  private sea:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>
  private stars:T.Points
  private flags:T.Mesh[]=[]
  private gulls:T.Group[]=[]
  private townLights:T.InstancedMesh
  private city:T.Group
  private bg:T.Group
  private bobs:T.Group
  private sparkle:T.Group
  constructor(readonly scene:T.Scene){
    const rng=seedRandom(972)
    const skyMaterial=new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,vertexShader:skyVertex,fragmentShader:skyFragment,
      uniforms:{topCol:{value:new T.Color()},horizon:{value:new T.Color()},sun:{value:V()},night:{value:0}}
    })
    this.sky=new T.Mesh(new T.SphereGeometry(165,32,24),skyMaterial)
    this.sky.renderOrder=-99;this.sky.frustumCulled=false;scene.add(this.sky)
    const stars:number[]=[]
    for(let i=0;i<870;i++){
      const theta=rng()*TAU,r=rng()*1.25
      stars.push(Math.sin(theta)*125*Math.cos(r),Math.sin(r)*125,Math.cos(theta)*125*Math.cos(r))
    }
    const pointGeo=new T.BufferGeometry()
    pointGeo.setAttribute('position',new T.Float32BufferAttribute(stars,3))
    this.stars=new T.Points(pointGeo,new T.PointsMaterial({color:white,size:1.7,sizeAttenuation:false,fog:false}))
    scene.add(this.stars)
    this.clouds=group(scene)
    for(let n=0;n<34;n++) {
      const theta=n/34*TAU, y=4+rng()*19
      const cloud=group(this.clouds,Math.sin(theta)*73,y,Math.cos(theta)*73);cloud.rotation.y=theta
      cloud.scale.setScalar(.5+rng()*1.32)
      const cols=[0xffffff,0xfafeff,0xe2f3fe]
      const l=3+rng()*5.5
      egg(cloud,cols[2],0,0,0,l*1.17,.83,1.5,true)
      for(let j=-3;j<=3;j++) {
        const h=(1-Math.abs(j)/4)*(.7+rng()*3.1)
        egg(cloud,cols[j%2?0:1],j*l*.265,h*.52,0,l*.35,h,2.01,true)
      }
    }
    const cloudMesh=bake(this.clouds,false,false)!
    cloudMesh.material=new T.MeshLambertMaterial({vertexColors:true,fog:false})
    const seaMat=new T.MeshBasicMaterial()
    this.sea=new T.Mesh(new T.PlaneGeometry(315,315),seaMat)
    this.sea.position.y=-2.48;this.sea.rotation.x=-PI/2;scene.add(this.sea)
    this.sparkle=group(scene)
    for(let j=0;j<350;j++){
      const theta=rng()*TAU, r=12+rng()*57
      box(this.sparkle,0xb7fafb,Math.sin(theta)*r,-2.436,Math.cos(theta)*r,.9+rng()*3.3,.02,rng()*.22+.02)
    }
    const highlights=bake(this.sparkle,false,false)!
    highlights.material=new T.MeshBasicMaterial({color:0xeeffff,transparent:true,opacity:.49})
    this.bobs=group(scene)
    sail(this.bobs,-9,-23,1.16,0xfe7e31);sail(this.bobs,6,-32,.92,0xff5373)
    sail(this.bobs,13,30,1.22,0xffe461);sail(this.bobs,-15,23,.76,0x2172ff)
    bake(this.bobs,false,false)
    this.bg=group(scene)
    headland(this.bg,13.9,-42,1.2,rng)
    headland(this.bg,-22.5,46,1.12,rng)
    for(let i=0;i<42;i++){
      const a=i/42*TAU
      egg(this.bg,i%3?0x4da5c6:0x408caf,Math.sin(a)*81,-3.6,Math.cos(a)*81,8+rng()*14,3+rng()*7,10+rng()*7,true)
    }
    bake(this.bg,false,false)
    this.city=group(scene)
    const lamps:T.Matrix4[]=[]
    for(const side of [-1,1]){
      for(let i=0;i<62;i++) {
        const x=side*(17+rng()*34), z=(rng()-.66)*84
        if(Math.abs(z)<19 && Math.abs(x)<28 || Math.abs(x/z)<.52) continue
        const h=3+rng()*10, width=2+rng()*2.7
        box(this.city,[0x90c0da,0xbad7e5,0xf6eee2,0x6da5ce,0xa8cddd][i%5],x,h*.5-2.51,z,width,h,3.1)
        box(this.city,0x6894b0,x,h-2.26,z,width*.56,.6,1.6)
        for(let f=1;f<h-1;f+=1.06){
          const level=f-2
          box(this.city,0x568cb6,x-side*(width*.5+.018),level,z,.061,.425,2.77)
          box(this.city,0x699bba,x,level,z+1.561,width-.41,.39,.061)
          for(let j=-1;j<=1;j++){
            if(rng()>.61) lamps.push(new T.Matrix4().makeTranslation(x-side*(width*.5+.068),level,z+j*.814).multiply(new T.Matrix4().makeRotationY(PI/2)))
            if(rng()>.63) lamps.push(new T.Matrix4().makeTranslation(x+j*.64,level,z+1.611))
          }
        }
      }
    }
    bake(this.city,false,false)
    this.townLights=new T.InstancedMesh(new T.BoxGeometry(.453,.306,.037),new T.MeshBasicMaterial({color:0xffde79}),lamps.length)
    lamps.forEach((matrix,index)=>this.townLights.setMatrixAt(index,matrix));scene.add(this.townLights)
    const furniture=group(scene)
    for(const s of [-1,1]) {
      for(const d of [-1,1]){
        palm(furniture,s*6.36,d*7.72,4.03+rng()*1.25,s*(.44+rng()*.6),rng)
        palm(furniture,s*8.1,d*10.16,3.34+rng()*.84,s*-.56,rng)
        awning(furniture,s*7.72,d*4.37,s,s*d<0?0x2283e6:0xff7043)
      }
      palm(furniture,s*7.18,.42,5.24,s*.89,rng)
    }
    bake(furniture)
    // Festoon across the side stands. Each pennant sways with the sea breeze.
    const flags=group(scene)
    for(const d of [-1,1]) {
      const prev:Point[]=[]
      for(let j=0;j<=30;j++){
        const z=(j-15)*.616, x=d*7.49,y=5.97-(1-(z/9.24)**2)*2.06
        prev.push([x,y,z])
        const mat=new T.MeshBasicMaterial({color:[0xfc5c38,0xefffff,0xffdc24,0x18a2ff][j%4],side:T.DoubleSide})
        const geom=new T.BufferGeometry()
        geom.setAttribute('position',new T.Float32BufferAttribute([0,0,-.25,0,0,.25,.027,-.52,0],3))
        const flag=mesh(flags,geom,mat,x,y,z); flag.castShadow=false
        flag.rotation.x=-.048*(j-15);this.flags.push(flag)
      }
      curve(flags,white,prev,.014,60)
    }
    bake(flags,false)
    for(let i=0;i<6;i++) {
      const gull=group(scene)
      for(const d of [-1,1]) {
        curve(gull,0x344e71,[[0,0,0],[d*.256,.21,-.05],[d*.592,.173,-.034]],.027,7,4)
      }
      bake(gull,false,false); this.gulls.push(gull)
    }
    this.venue(0)
  }
  venue(v:number) {
    const light=lightPalettes[v]
    const unis=this.sky.material.uniforms
    unis.topCol.value.set(light.top);unis.horizon.value.set(light.low)
    unis.sun.value.set(.44,[.37,.136,.29][v],-1)
    unis.night.value = v===2 ? 1:0
    this.scene.fog=new T.FogExp2(light.fog,v===0?.014:.017)
    this.sea.material.color.set([0x39c2dd,0xec9075,0x10366a][v])
    this.stars.visible=v===2;this.townLights.visible=v!==0
    this.gulls.forEach(g=>g.visible=v!==2)
    this.clouds.visible=v!==2
  }
  animate(t:number, camera:T.Camera) {
    this.sky.position.copy(camera.position)
    this.clouds.rotation.y=t*.002
    this.sparkle.position.x=Math.sin(t*.67)*.82
    this.bobs.position.y=Math.sin(t*1.7)*.12;this.bobs.position.x=Math.sin(t*.11)*2.2
    this.flags.forEach((flag,n)=>flag.rotation.z=.21+.32*Math.sin(3*t+n*.71))
    this.gulls.forEach((g,i)=>{
      const phase=t*.065+i*.17
      g.position.set(Math.sin(phase)*23-12,6.76+Math.sin(phase*4.04)*1.54,-33-i*.84)
      g.rotation.z=Math.sin(phase*5)*.39
    })
  }
}
