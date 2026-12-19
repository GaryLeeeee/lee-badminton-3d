import test from 'node:test'
import assert from 'node:assert/strict'
import { choices, defaultOutfit, Fitting, originals, parts, readOutfit, sameOutfit, type Outfit } from '../src/game/outfit'
import { emptyInput } from '../src/game/model'
import { Match } from '../src/game/sim'
import { normalizeRoomOutfits } from '../src/game/protocol'
import { TouchGame } from '../src/touch/game'
import { Layout, hitTarget } from '../src/touch/layout'
import { Paint } from '../src/touch/paint'
import { home } from '../src/touch/menus'
import { previewArea, wardrobe } from '../src/touch/wardrobe'
import { localPlayers, preferenceKey, readPreferences } from '../src/touch/preferences'
import { palette, racketColors } from '../src/visuals/palette'

const look:Outfit={character:3,tone:1,jersey:2,racket:1,skin:3}

test('outfits keep only the five supported IDs and preserve team identity for every combination',()=>{
  for(const raw of [null,undefined,'',[],[0,1,2,3,0],0,{},false])assert.equal(readOutfit(raw),undefined)
  for(const key of parts)for(const bad of ['2',null,undefined,false,-1,4,1.5,Infinity,NaN,{},[]])
    assert.equal(readOutfit({...look,[key]:bad}),undefined)
  const clean=readOutfit({...look,name:'fake',team:8,speed:20,extra:{data:123}})
  assert.deepEqual(clean,look)
  assert.ok(sameOutfit(clean!,look))
  for(const character of choices)for(const tone of choices)for(const jersey of choices)
    for(const racket of choices)for(const skin of choices){
      const value={character,tone,jersey,racket,skin}
      assert.deepEqual(readOutfit(value),value)
      const colors=choices.map(at=>palette(at,value))
      assert.deepEqual(colors.map(c=>c.number),['07','11','19','23'])
      choices.forEach(at=>{
        assert.equal(colors[at].main,palette(at,originals[at]).main)
        assert.ok(racketColors(at,value).strings)
      })
    }
})

test('unknown future IDs and unsolicited bot cosmetics fall back without changing the seat',()=>{
  const p=readPreferences({read:()=>({outfit:look})})
  const seats=localPlayers(p)
  seats[0].outfit={...look,skin:5} as unknown as Outfit
  seats[1].outfit=look
  normalizeRoomOutfits({code:'local',host:'player',seats,rules:p.rules,status:'lobby',waiting:[],paused:false,round:0})
  assert.equal(seats[0].outfit,undefined)
  assert.equal(seats[0].id,'player')
  assert.equal(seats[1].outfit,undefined)
  assert.ok(seats[1].bot)
})

test('team preview never changes the real seat, and a reset or a drag cannot mutate the saved look',()=>{
  const model=new Fitting(look,3)
  model.select('wear-blue')
  model.select('wear-character-1')
  model.select('wear-tone-9')
  model.select('wear-__proto__-0')
  model.select('wear-right')
  assert.equal(model.seat,2)
  assert.equal(model.at,3)
  assert.deepEqual(model.draft,{...look,character:1})
  assert.equal(look.character,3)
  assert.ok(model.angle>0)
  model.select('wear-reset')
  assert.equal(model.seat,3)
  assert.equal(model.angle,0)
  assert.deepEqual(model.draft,defaultOutfit)
})

test('trial, save, restart and restore keep unrelated preferences and old saves intact',()=>{
  const data=new Map<string,unknown>([[preferenceKey,{nickname:'小北',sound:false,frameRate:45,outfit:{...look,tone:8}}]])
  const host={read:(key:string)=>data.get(key),save:(key:string,value:unknown)=>{data.set(key,structuredClone(value))}}
  const g=new TouchGame(host)
  assert.deepEqual(g.prefs.outfit,defaultOutfit)
  g.act('wardrobe');g.act('wear-skin-3');g.act('play')
  assert.equal(g.match,undefined)
  g.act('back')
  assert.deepEqual(g.prefs.outfit,defaultOutfit)
  assert.equal(readPreferences(host).outfit.skin,0)
  g.act('wardrobe')
  for(const key of parts)g.act(`wear-${key}-${look[key]}`)
  g.act('wear-orange')
  assert.deepEqual(g.fitting?.draft,look)
  g.act('wear-save')
  assert.equal(g.page,'home')
  assert.equal(g.fitting,undefined)
  const again=new TouchGame(host)
  assert.deepEqual(again.prefs.outfit,look)
  assert.equal(again.prefs.nickname,'小北')
  assert.equal(again.prefs.frameRate,45)
  assert.equal(again.prefs.sound,false)
  again.act('wardrobe');again.act('wear-reset');again.act('back')
  assert.deepEqual(again.prefs.outfit,look)
  again.act('play');again.act('wardrobe')
  assert.equal(again.page,'playing')
  assert.equal(again.fitting,undefined)
  assert.deepEqual(again.seats[0].outfit,look)
  assert.equal(again.seats[1].outfit,undefined)
  g.act('wardrobe');g.act('wear-reset');g.act('wear-save')
  assert.deepEqual(readPreferences(host).outfit,defaultOutfit)
})

test('a failed write keeps the outfit for this session, retrying can persist it',()=>{
  let fail=true
  const game=new TouchGame({read:()=>undefined,save:()=>{if(fail)throw Error('storage full')}})
  game.act('wardrobe');game.act('wear-racket-2');game.act('wear-save')
  assert.equal(game.temporaryOutfit,true)
  assert.equal(game.prefs.outfit.racket,2)
  fail=false
  game.act('wardrobe');game.act('wear-save')
  assert.equal(game.temporaryOutfit,false)
})

test('costumes have no effect on human input, robot movement, physics or score',()=>{
  const p=readPreferences({read:()=>({outfit:look,rules:{doubles:true,target:11,venue:2}})})
  const seats=localPlayers(p)
  const a=new Match(p.rules,seats,true,23)
  const b=new Match(p.rules,seats.map(s=>({...s,outfit:undefined})),true,23)
  for(let tick=0;tick<2400;tick++){
    if(tick%36===0)for(const game of [a,b])
      game.setInput(0,{...emptyInput(),assist:true,hit:'auto',seq:tick/36+1})
    a.step();b.step()
    if(tick%120===0)assert.deepEqual(a.s,b.s)
  }
  assert.deepEqual(a.s,b.s)
  assert.ok(a.s.score[0]+a.s.score[1]>0)
  assert.doesNotMatch(JSON.stringify(a.s),/outfit|jersey|racket/)
})

test('wardrobe controls stay reachable in the safe area and only the first drag rotates the preview',()=>{
  const context=new Proxy({},{
    get(_,key){
      if(key==='measureText')return ()=>({width:40})
      return ()=>({addColorStop(){}})
    }
  }) as CanvasRenderingContext2D
  for(const [width,height,inset,bottom] of [[844,390,47,21],[667,375,0,0],[960,400,44,20],[1024,768,0,24],[568,320,0,0]]){
    const menu={left:width-inset-96,right:width-inset-6,top:6,bottom:38}
    const l=new Layout({width,height,pixelRatio:2,safeArea:{left:inset,right:width-inset,top:0,bottom:height-bottom},menu})
    const g=new TouchGame({read:()=>undefined,save(){}})
    const menuPaint=new Paint(context,g,l)
    home(menuPaint)
    const button=menuPaint.targets.find(t=>t.action==='wardrobe')!
    assert.equal(hitTarget(menuPaint.targets,{id:1,x:button.x+button.w/2,y:button.y+button.h/2}),'wardrobe')
    g.act('wardrobe')
    const p=new Paint(context,g,l)
    wardrobe(p)
    assert.equal(new Set(p.targets.map(t=>t.action)).size,29)
    for(const {x,y,w,h,action} of p.targets){
      assert.ok(x>=0&&x+w<=l.w&&y>=0&&y+h<=l.h,action+' inside safe area')
      assert.ok(l.left+(x+w)*l.scale<=menu.left||l.top+y*l.scale>=menu.bottom,action+' clear of capsule')
      assert.equal(hitTarget(p.targets,{id:1,x:x+w/2,y:y+h/2}),action)
    }
    const area=previewArea(l,g.fitting!)
    const point=(id:number,offset:number)=>({id,x:area.x*width+offset*l.scale,y:area.y*height})
    g.touch('start',[point(1,0),point(2,12)],l,p.targets)
    g.touch('move',[point(2,-50)],l,p.targets)
    assert.equal(g.fitting?.angle,0)
    g.touch('move',[point(1,80)],l,p.targets)
    const angle=g.fitting!.angle
    assert.ok(angle>1)
    g.touch('cancel',[],l,p.targets)
    g.touch('move',[point(1,110)],l,p.targets)
    assert.equal(g.fitting?.angle,angle)
    g.act('wear-front')
    assert.equal(g.fitting?.angle,0)
  }
})
