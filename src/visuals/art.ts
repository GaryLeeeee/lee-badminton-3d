import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export const PI = Math.PI, TAU = PI * 2
export const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
export const Y = V(0,1,0), Z = V(0,0,1)
export type Point = [number, number, number]
export type Tint = string | number | T.Material
// Only the synchronous scene construction pass allocates procedural textures.
// Keep its canvas provider scoped so desktop rendering remains independent.
let canvasProvider: (() => HTMLCanvasElement) | undefined
export function withTouchSurfaces<T>(create: () => HTMLCanvasElement, build: () => T): T {
  const previous = canvasProvider
  canvasProvider = create
  try { return build() } finally { canvasProvider = previous }
}
export function group(parent: T.Object3D, x=0,y=0,z=0) {
  const g = new T.Group()
  g.position.set(x,y,z); parent.add(g)
  return g
}
const materials = new Map<number|string,T.MeshPhongMaterial>()
function colored(tint: Tint) {
  if (tint instanceof T.Material) return tint
  let m = materials.get(tint)
  if (!m) {
    m = new T.MeshPhongMaterial({color:tint,shininess:18,specular:0x111219})
    materials.set(tint,m)
  }
  return m
}
export function mesh(parent:T.Object3D, geometry:T.BufferGeometry, tint:Tint, x=0,y=0,z=0) {
  const m = new T.Mesh(geometry,colored(tint))
  m.position.set(x,y,z)
  m.castShadow = m.receiveShadow = true
  parent.add(m); return m
}
const unitBox = new T.BoxGeometry()
const ball = new T.SphereGeometry(1,24,16)
const midBall = new T.SphereGeometry(1,16,10)
const lowBall = new T.SphereGeometry(1,12,8)
export function box(p:T.Object3D, t:Tint, x:number,y:number,z:number,w:number,h:number,d:number,r=0) {
  if (r) return mesh(p,new RoundedBoxGeometry(w,h,d,2,r),t,x,y,z)
  const obj = mesh(p,unitBox,t,x,y,z)
  obj.scale.set(w,h,d); return obj
}
export function egg(p:T.Object3D, t:Tint, x:number,y:number,z:number,w:number,h:number,d:number,low=false) {
  const obj = mesh(p,low?lowBall:canvasProvider?midBall:ball,t,x,y,z)
  obj.scale.set(w,h,d); return obj
}
export function cyl(p:T.Object3D, t:Tint, x:number,y:number,z:number,r1:number,r2:number,h:number,segs=20) {
  return mesh(p,new T.CylinderGeometry(r1,r2,h,segs),t,x,y,z)
}
export function rod(p:T.Object3D,t:Tint,a:Point,b:Point,ra:number,rb=ra,segs=12) {
  const start = V(...a), end = V(...b), delta = end.clone().sub(start)
  const tube = cyl(p,t,0,0,0,rb,ra,delta.length(),segs)
  tube.position.addVectors(start,end).multiplyScalar(.5)
  tube.quaternion.setFromUnitVectors(Y,delta.normalize())
  return tube
}
export function curve(p:T.Object3D,t:Tint,points:Point[],thickness:number,segs=12,sides=7) {
  const path = new T.CatmullRomCurve3(points.map(v=>V(...v)))
  return mesh(p,new T.TubeGeometry(path,segs,thickness,sides),t)
}
export function ring(p:T.Object3D,t:Tint,x:number,y:number,z:number,r:number,size:number,segments=48) {
  return mesh(p,new T.TorusGeometry(r,size,8,segments),t,x,y,z)
}
// Smooth elliptical rings. Each level is [height, half width, half depth, x, z].
export function loft(p:T.Object3D,t:Tint,levels:number[][],n=32) {
  const vertices:number[]=[],uv:number[]=[],idx:number[]=[]
  levels.forEach(([y,w,d,x=0,z=0],i)=>{
    for(let j=0;j<=n;j++){
      const theta = j/n*TAU-PI
      vertices.push(x+w*Math.sin(theta),y,z+d*Math.cos(theta)); uv.push(j/n,i/(levels.length-1))
      if (i && j) {
        const a=i*(n+1)+j-n-2, b=a+1,c=b+n+1,d=a+n+1
        idx.push(a,b,d,b,c,d)
      }
    }
  })
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2)); g.setIndex(idx)
  g.computeVertexNormals()
  const normal = g.getAttribute('normal')
  for(let i=0;i<levels.length;i++){
    const a=i*(n+1),b=a+n
    const v=V().fromBufferAttribute(normal,a).add(V().fromBufferAttribute(normal,b)).normalize()
    normal.setXYZ(a,v.x,v.y,v.z); normal.setXYZ(b,v.x,v.y,v.z)
  }
  return mesh(p,g,t)
}
export function paint(w:number,h:number,draw:(ctx:CanvasRenderingContext2D)=>void,alpha=false,unlit=false) {
  const canvas = canvasProvider ? canvasProvider() : document.createElement('canvas')
  const scale = canvasProvider ? Math.min(1,512/Math.max(w,h)) : 1
  canvas.width=w*scale; canvas.height=h*scale
  const ctx=canvas.getContext('2d')!
  if(scale!==1)ctx.scale(scale,scale)
  draw(ctx)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8
  const opts = {map, transparent:alpha,depthWrite:!alpha,side:T.DoubleSide}
  return unlit ? new T.MeshBasicMaterial(opts) : new T.MeshLambertMaterial(opts)
}
export function panel(p:T.Object3D,t:Tint,x:number,y:number,z:number,w:number,h:number) {
  const obj = mesh(p,new T.PlaneGeometry(w,h),t,x,y,z)
  obj.castShadow=false
  return obj
}
export function ground(p:T.Object3D,t:Tint,x:number,y:number,z:number,w:number,h:number) {
  const obj = panel(p,t,x,y,z,w,h); obj.rotation.x=-PI/2
  return obj
}
// Merge all plain, rigid pieces in local coordinates. Moving joints remain
// independent. Original indexed geometry is retained to keep GPU cost small.
const surface = new T.MeshPhongMaterial({vertexColors:true,specular:0x111219,shininess:18})
export function bake(p:T.Object3D,shadow=true,receive=true) {
  p.updateWorldMatrix(true,true)
  const inv = new T.Matrix4().copy(p.matrixWorld).invert()
  const positions:number[]=[],colors:number[]=[],normals:number[]=[],indices:number[]=[]
  const remove:T.Mesh[]=[]
  const v=V(), n=V()
  p.traverse(obj=>{
    if (!(obj instanceof T.Mesh) || !(obj.material instanceof T.MeshPhongMaterial) || obj.material.map || obj.material.vertexColors || obj.material.transparent) return
    const mat = new T.Matrix4().multiplyMatrices(inv,obj.matrixWorld)
    const normalMat = new T.Matrix3().getNormalMatrix(mat)
    const g = obj.geometry, offset = positions.length/3
    const pos = g.attributes.position, normal = g.attributes.normal, color = obj.material.color
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(mat)
      n.fromBufferAttribute(normal,i).applyNormalMatrix(normalMat)
      positions.push(v.x,v.y,v.z); normals.push(n.x,n.y,n.z); colors.push(color.r,color.g,color.b)
    }
    const negative=mat.determinant()<0
    for(let i=0;i<(g.index?.count??pos.count);i+=3){
      const a=g.index?g.index.getX(i):i, b=g.index?g.index.getX(i+1):i+1, c=g.index?g.index.getX(i+2):i+2
      indices.push(a+offset,(negative?c:b)+offset,(negative?b:c)+offset)
    }
    remove.push(obj)
  })
  for (const obj of remove) obj.removeFromParent()
  if(!positions.length) return
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  const result = mesh(p,g,surface); result.castShadow=shadow; result.receiveShadow=receive
  return result
}
let shadeMat:T.Material
export function shadow(p:T.Object3D,x:number,z:number,w:number,d:number,level=.014) {
  if (!shadeMat) shadeMat = paint(128,128,ctx=>{
    const grad = ctx.createRadialGradient(64,64,0,64,64,64)
    grad.addColorStop(0,'rgba(9,28,60,.48)');grad.addColorStop(.5,'rgba(10,34,56,.22)');grad.addColorStop(1,'rgba(10,32,68,0)')
    ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
  },true,true)
  const m = ground(p,shadeMat,x,level,z,w,d);m.receiveShadow=false;return m
}
export function seedRandom(seed:number) {
  return () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296 }
}
