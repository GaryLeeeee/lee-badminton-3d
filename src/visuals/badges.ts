import type { Outfit, Part } from '../game/outfit'
import { css, palette, racketColors } from './palette'

// The lobby and both pickers use the same small, locally drawn portraits.
// A single 2D pass avoids extra WebGL contexts or snapshots of the display.
export function badge(c:CanvasRenderingContext2D,kind:Part|'player',at:number,o:Outfit,
                      x:number,y:number,size:number) {
  const k=palette(at,o), hair=css(k.hair), lite=css(k.lite), trim=css(k.trim), shade=css(k.shade)
  const main=css(k.main), deep=css(k.deep), skin=css(k.skin), white='#fffefa', navy='#0e1b39'
  const dot=(x:number,y:number,r:number,color:string,aspect=1)=>{
    c.save();c.translate(x,y);c.scale(1,aspect)
    c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.fillStyle=color;c.fill();c.restore()
  }
  const shape=(color:string,...points:number[])=>{
    c.beginPath();c.moveTo(points[0],points[1])
    for(let j=2;j<points.length;j+=2)c.lineTo(points[j],points[j+1])
    c.closePath();c.fillStyle=color;c.fill()
  }
  const line=(color:string,width:number,x:number,y:number,ex:number,ey:number)=>{
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);c.stroke()
  }
  const charm=()=>{
    switch(o.skin){
      case 0:
        shape(white,-12,-9,11,-9,17,-5,15,10,-16,10,-17,-6)
        line(main,2,-15,6,15,6)
        for(const d of [-1,1])line(main,3,d*3-1,1,d*3+1,-4)
        break
      case 1:
        line('#6fbf43',3,0,14,-1,-2)
        for(const d of [-1,1]){
          c.save();c.scale(d,1);c.rotate(-.51)
          dot(9,0,10,d>0?trim:'#68e052',.65)
          line('#edff8d',1.4,0,0,14,0)
          c.restore()
        }
        break
      case 2:
        for(let j=0;j<5;j++){
          c.rotate(Math.PI*.4);dot(0,-9,7,j%2?trim:'#ffc8df',1.18)
        }
        dot(0,0,5,'#ffd03f');dot(-1,-1,2,'#ffffbd')
        break
      case 3:
        shape('#ec8722',-17,-8,-9,-2,0,-13,9,-2,17,-8,13,13,-13,13)
        shape('#ffd74b',-17,-10,-8,-3,0,-14,8,-3,17,-10,12,8,-12,8)
        for(const d of [-1,0,1])dot(d*16,d?-10:-13,2.6,'#ffeda0')
        shape('#1edbe9',0,-6,4,0,0,5,-4,0)
        break
    }
  }
  const head=()=>{
    if(o.character===1){dot(6,-12,8,hair);dot(6,-13,5,lite);line(trim,4,-1,-10,12,-9)}
    if(o.character===2)for(const d of [-1,1]){
      dot(13*d,-10,7.6,hair);dot(14*d,-12,5,lite);dot(11*d,-7,5,trim)
    }
    dot(0,0,16.5,shade,1.02)
    for(const d of [-1,1])dot(d*14,6,3.5,skin)
    dot(0,5,14.3,skin,.96)
    const band=o.skin?trim:o.character>1?main:white
    shape(band,-14,-5,14,-5,14,0,-14,0)
    line(o.skin||o.character<2?main:white,1,-13,-1,13,-1)
    if(k.girl){
      dot(0,-10,12,hair,.58)
      shape(hair,8,-14,2,-6,-6,-1,-16,2,-12,-11)
      shape(lite,4,-13,-3,-7,-12,-5,-6,-10)
    }else{
      shape(hair,-15,-3,-20,-12,-13,-10,-10,-17,6,-15,16,-20,15,-13,20,-11,14,-5)
      shape(lite,-13,-7,-7,-13,4,-12,13,-15,7,-10)
    }
    for(const d of [-1,1]){
      line(shade,1.1,4*d,3,8*d,2)
      dot(6*d,7,2.1,navy,1.5);dot(6*d-.56,5.8,.88,white)
      dot(10*d,10,2.2,o.tone===3?'#b45648':'#fb946e',.52)
    }
    line('#843c39',1,-1.8,12.8,1.8,12.3)
    if(o.skin){
      c.save()
      if(o.skin===2){c.translate(12,-4);c.scale(.38,.38)}
      else {c.translate(0,-18);c.scale(.48,.48)}
      charm();c.restore()
    }
  }
  const shirt=()=>{
    shape(deep,-19,-10,-7,-16,7,-16,19,-10,16,0,12,-1,12,17,-12,17,-12,-1,-16,0)
    shape(main,-18,-11,-7,-16,7,-16,18,-11,16,-3,11,-5,11,15,-11,15,-11,-5,-16,-3)
    if(!o.jersey){
      line(trim,2,-9,12,9,12)
      line(white,1.8,5,-5,8,-5)
    }else if(o.jersey===1){
      shape(deep,-11,-11,11,3,11,12,-11,-1)
      shape(trim,-11,-9,2,-2,0,1,11,6,-4,2,-2,0)
    }else if(o.jersey===2){
      line(white,4,-9,7,9,7);line(trim,1.7,-10,3,10,3)
      shape(white,-18,-11,-7,-16,7,-16,18,-11,17,-9,-17,-9)
    }else{
      shape(css(k.ink),-9,-13,9,-13,11,16,-11,16)
      for(let i=0;i<3;i++)for(const d of [-1,1])line(i===1?trim:main,2,0,11-4*i,d*10,5-4*i)
    }
    shape(white,-7,-16,7,-16,0,-8)
    shape(deep,-5,-16,5,-16,0,-11)
  }
  const bat=()=>{
    const b=racketColors(at,o)
    c.rotate(.67)
    line(css(b.ink),4,0,17,0,4);line(css(b.trim),2.2,0,18,0,4)
    dot(0,-7,11,css(b.ink),1.18);dot(0,-7,9.3,css(b.trim),1.2)
    dot(0,-7,7,navy,1.21)
    for(const n of [-4,0,4]){
      line(css(b.strings),.84,n,-13,n,-1)
      line(css(b.strings),.84,-5,-7+n,5,-7+n)
    }
    line(css(b.main),4,0,18,0,12)
  }
  c.save();c.translate(x,y);c.scale(size/40,size/40);c.lineCap='round'
  switch(kind){
    case 'player':
      c.save();c.translate(-2,12);c.scale(.59,.49);shirt();c.restore()
      c.save();c.translate(-2,-5);c.scale(.66,.66);head();c.restore()
      c.translate(11,7);c.scale(.52,.52);c.rotate(-.38);bat();break
    case 'character':c.scale(.91,.91);head();break
    case 'tone':dot(0,0,15,white);dot(0,0,13.2,skin);dot(-4,-5,3,'rgba(255,255,255,.37)',.82);break
    case 'jersey':shirt();break
    case 'racket':bat();break
    case 'skin':charm();break
  }
  c.restore()
}
