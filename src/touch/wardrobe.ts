import { catalog, choices, parts, type Fitting } from '../game/outfit'
import { badge } from '../visuals/badges'
import { glass, ice, ink, lime, white, type Paint } from './paint'
import type { Layout } from './layout'

function bounds(l:Layout) {
  const w=Math.min(464,l.w*.575)
  const x=l.w-w-Math.max(12,(l.w-870)/2), left=Math.max(0,(l.w-870)/2)
  const menu=l.screen.menu
  const clear=menu&&menu.left>l.screen.width*.52?(menu.bottom-l.top)/l.scale+8:0
  const y=Math.min(l.h-333,Math.max((l.h-330)/2,clear))
  return {x,y,w,left,cx:(left+x)*.5}
}

// Canvas coordinates include insets, the camera uses the whole viewport.
export function previewArea(l:Layout,fitting:Fitting){
  const {cx,x,left}=bounds(l), f=l.full
  return {fitting,x:(cx-f.x)/f.w,y:(l.h*.46-f.y)/f.h,
    height:Math.min(l.h-162,(x-left)*.86,352)/f.h}
}

export function wardrobe(p:Paint){
  const {l,c,g}=p, {h,full:f}=l, model=g.fitting!
  const {x,y,w,left,cx}=bounds(l)
  const shadow=c.createLinearGradient(0,f.y,0,f.y+f.h)
  for(const [pos,tint] of [[0,'#051b3ac9'],[.22,'#041f420d'],[.74,'#06234300'],[1,'#062141cd']] as const)
    shadow.addColorStop(pos,tint)
  p.rect(f.x,f.y,f.w,f.h,0,shadow)
  p.round('back','back',left+33,34,19)
  p.text('球员装扮',left+66,34,23,white,'left')
  p.rect(left+67,51,31,3,1,lime)
  const team=model.seat%2
  p.target('wear-turn',left,61,x-left,h-146)
  const hintY=h-73
  p.rect(cx-85,hintY-16,170,32,16,glass,'#678cae')
  p.icon('back',cx-64,hintY,19,ice)
  p.icon('next',cx+64,hintY,19,ice)
  p.target('wear-left',cx-90,hintY-20,48,40)
  p.target('wear-front',cx-42,hintY-20,84,40)
  p.target('wear-right',cx+42,hintY-20,48,40)
  p.text(model.turned?'回到正面':'滑动旋转',cx,hintY,14)
  const bottom=h-31
  p.rect(cx-108,bottom-19,216,38,13,glass,'#7092b4')
  for(const i of [0,1]){
    const xx=cx+(i-1)*108, on=i===team
    p.target(i?'wear-orange':'wear-blue',xx,bottom-20,108,41)
    if(on)p.rect(xx+3,bottom-16,102,32,10,i?'#c94a21':'#126aca',i?'#ffbc87':'#75ddff')
    p.text(i?'橙队预览':'蓝队预览',xx+54,bottom,15,on?white:ice)
  }
  const bg=c.createLinearGradient(x,y,x+w*.32,y+328)
  bg.addColorStop(0,'#123964');bg.addColorStop(1,'#061d3b')
  p.rect(x,y+5,w,326,19,'rgba(1,15,38,.32)')
  p.rect(x,y,w,326,19,bg,'#6594bd',1.2)
  const step=(w-71)/4
  parts.forEach((key,row)=>{
    const top=y+11+row*52
    p.text(catalog[key][0],x+32,top+23,15,ice)
    for(const id of choices){
      const xx=x+60+id*step, selected=id===model.draft[key]
      const action=`wear-${key}-${id}` as const
      const fill=selected?'#1b505d':g.isDown(action)?'#275995':'#193858'
      p.target(action,xx,top-1,step-3,49)
      p.rect(xx,top,step-5,45,10,fill,selected?lime:'#355b81',selected?1.7:1)
      badge(c,key,model.seat,{...model.draft,[key]:id},xx+(step-5)*.26,top+22,Math.min(36,step*.42))
      p.text(catalog[key][id+1],xx+(step-5)*.703,top+23,14,selected?lime:white)
      if(selected){
        p.dot(xx+step-9,top+4,6.6,lime)
        p.icon('check',xx+step-9,top+4,10,ink)
      }
    }
  })
  p.button('wear-reset','恢复默认',x+14,y+274,128,40,false,'restart',16)
  p.button('wear-save','保存装扮',x+152,y+274,w-166,40,true,'check',17)
}
