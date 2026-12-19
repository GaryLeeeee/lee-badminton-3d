import test from 'node:test'
import assert from 'node:assert/strict'
import { STEP } from '../src/game/model'
import { trainingKey } from '../src/game/training-center'
import { Match } from '../src/game/sim'
import { TouchGame } from '../src/touch/game'
import { announcementKey, clientVersion } from '../src/touch/announcements'
import { Layout, direction, type Control, type Target } from '../src/touch/layout'
import { preferenceKey } from '../src/touch/preferences'
import { nickname, nicknameHint } from '../src/game/nickname'

const phone = new Layout({
  width: 844, height: 390, pixelRatio: 3,
  safeArea: { left: 47, top: 0, right: 797, bottom: 369 },
  menu: { left: 703, right: 785, top: 6, bottom: 38 }
})
const fixture = () => {
  const saved = new Map<string,unknown>()
  const host = {read:(key:string)=>saved.get(key), save:(key:string,value:unknown)=>{saved.set(key,structuredClone(value))}}
  return {game:new TouchGame(host),host,saved}
}
function point(x: number, y: number, id: number) {
  return {x:phone.left+x*phone.scale,y:phone.top+y*phone.scale,id}
}
function pad(action: Control, id: number, dx=0, dy=0) {
  const c=phone.pads.find(p=>p.action===action)!
  return point(c.x+dx,c.y+dy,id)
}
function advance(g:TouchGame,frames:number) {
  for(let i=0;i<frames;i++)g.advance(STEP)
}

test('launch shows just the latest announcement once, independently of preferences and other players',()=>{
  for(const previous of [undefined, '0.1.0', '0.4.1', '0.5.0', '0.6.0', '0.7.0', 'broken', {version:clientVersion}]) {
    const {host,saved}=fixture()
    saved.set(announcementKey,previous)
    saved.set(preferenceKey,{sound:false})
    const game=new TouchGame(host)
    game.launch({})
    assert.equal(game.page,'announcements')
    assert.equal(saved.get(announcementKey),previous,'no write until the announcement is drawn')
    game.announcementShown()
    assert.equal(saved.get(announcementKey),clientVersion)
    game.act('back')
    assert.equal(game.page,'home')
    const reopened=new TouchGame(host)
    reopened.launch()
    assert.equal(reopened.page,'home')
    assert.equal(reopened.prefs.sound,false)
    assert.deepEqual(saved.get(preferenceKey),{sound:false})
  }
})

test('reopening the current announcement does not write twice or activate buttons behind it',()=>{
  const {host,saved}=fixture()
  let writes=0
  const game=new TouchGame({...host,save(key,value){writes++;host.save(key,value)}})
  game.launch()
  game.announcementShown()
  game.act('play')
  assert.equal(game.match,undefined)
  game.act('back')
  game.act('announcements')
  assert.equal(game.page,'announcements')
  game.announcementShown()
  assert.equal(writes,1)
  assert.equal(saved.get(announcementKey),clientVersion)
  game.act('back')
  game.act('play')
  assert.ok(game.match)
})

test('a rollback cannot show an old announcement or replace a later seen version',()=>{
  const {host,saved}=fixture()
  saved.set(announcementKey,'0.10.0')
  const game=new TouchGame(host)
  game.launch()
  assert.equal(game.page,'home')
  game.act('announcements')
  game.announcementShown()
  assert.equal(saved.get(announcementKey),'0.10.0')
})

test('invitations take priority and do not consume an unseen announcement',()=>{
  const {game,host,saved}=fixture()
  game.launch({room:'123456',invite:'a'.repeat(16)})
  assert.equal(game.page,'friends')
  assert.equal(game.announcementUnread,true)
  game.act('back')
  assert.equal(game.page,'home')
  assert.equal(saved.has(announcementKey),false)
  const next=new TouchGame(host)
  next.launch()
  assert.equal(next.page,'announcements')
  next.openInvite({room:'123456',invite:'b'.repeat(16)})
  assert.equal(next.page,'friends')
  assert.equal(saved.has(announcementKey),false)
  next.act('back');next.act('announcements');next.announcementShown()
  assert.equal(next.announcementUnread,false)
  assert.equal(saved.get(announcementKey),clientVersion)
})

test('unavailable storage leaves the announcement dismissible for this session',()=>{
  const unavailable=()=>{throw Error('storage unavailable')}
  const game=new TouchGame({read:unavailable,save:unavailable})
  game.launch()
  game.announcementShown()
  game.act('back')
  game.launch()
  assert.equal(game.page,'home')
  game.act('play')
  assert.ok(game.match)
})

test('friend names are optional, validated locally and saved without changing solo play',async()=>{
  const {host,saved}=fixture()
  let next:string|undefined='  羽毛球Max88  '
  const g=new TouchGame({...host,editNickname:async()=>next})
  assert.equal(g.prefs.nickname,'')
  g.act('friends')
  g.act('nickname');await Promise.resolve()
  assert.equal(new TouchGame(host).prefs.nickname,'羽毛球Max88')
  for(const bad of ['第九个字就会超长了','<姓名>','\u200b','a\nB','🥎','a\u202eb']) {
    next=bad;g.act('nickname');await Promise.resolve()
    assert.equal(g.net.notice,nicknameHint)
    assert.equal(g.prefs.nickname,'羽毛球Max88')
  }
  next=undefined;g.act('nickname');await Promise.resolve()
  assert.equal(g.prefs.nickname,'羽毛球Max88')
  g.act('back');g.act('play')
  assert.equal(g.seats[0].name,'我')
  g.act('home');g.act('friends')
  next='';g.act('nickname');await Promise.resolve()
  assert.equal(new TouchGame(host).prefs.nickname,'')
  saved.set(preferenceKey,{nickname:{name:'not a string'}})
  assert.equal(new TouchGame(host).prefs.nickname,'')
  assert.equal(nickname('   '),'')
})

test('a late nickname dialog cannot apply after leaving or write to a different room',async()=>{
  const {host,saved}=fixture()
  let done!:(value:string)=>void
  const g=new TouchGame({...host,editNickname:()=>new Promise(resolve=>{done=resolve})})
  g.act('friends');g.act('nickname');g.act('back')
  done('小羽');await Promise.resolve()
  assert.equal(g.prefs.nickname,'')
  assert.equal(saved.size,0)
})

test('mobile preferences sanitize old data, persist individual bot skills and never mutate an active lineup',()=>{
  const {game,host,saved}=fixture()
  game.act('doubles');game.act('target-5');game.act('bot-2-3');game.act('bot-1-2');game.act('next')
  game.act('assist');game.act('sound')
  const restored=new TouchGame(host)
  assert.deepEqual(restored.prefs,game.prefs)
  restored.act('play')
  assert.deepEqual(restored.match!.rules,{doubles:true,target:5,venue:1})
  assert.deepEqual(restored.seats.map(s=>s.bot),[0,2,3,1])
  assert.equal(restored.match!.controls[0].input.assist,false)
  saved.set(preferenceKey,{rules:{target:6,venue:17},bots:[2,0,9,null]})
  const migrated=new TouchGame(host)
  assert.deepEqual(migrated.prefs.rules,{target:11,venue:0,doubles:false})
  assert.deepEqual(migrated.prefs.bots.slice(1),[1,2,1])
  migrated.act('play')
  assert.equal(migrated.match!.s.players.length,2)
  assert.equal(restored.match!.s.players[2].bot,3)
})

test('impact style defaults to a recording and persists separately from the sound master switch',()=>{
  const {game,host}=fixture()
  assert.equal(game.prefs.realHits,true)
  game.act('realHits')
  assert.equal(new TouchGame(host).prefs.realHits,false)
  game.act('sound')
  game.act('realHits')
  const saved=new TouchGame(host).prefs
  assert.equal(saved.realHits,true)
  assert.equal(saved.sound,false)
})

test('one multi-touch event applies aim before hitting, edge-triggered shots, independent release and cancellation',()=>{
  const {game:g}=fixture()
  g.act('play')
  const m=g.match!
  g.touch('start',[pad('auto',18),pad('stick',0,46,-25)],phone,[])
  assert.equal(m.controls[0].aimX,1)
  assert.equal(m.controls[0].aimZ,-1)
  assert.equal(m.controls[0].input.seq,1)
  g.touch('end',[pad('auto',18)],phone,[])
  assert.equal(g.isDown('stick'),true)
  g.touch('move',[pad('stick',0,-110,0)],phone,[])
  assert.equal(g.stick.x,-1)
  assert.equal(m.controls[0].input.x,-1)
  advance(g,45)
  assert.equal(m.s.phase,'rally')
  assert.equal(m.s.hits,1)
  const oldDash=point(171,phone.h-118,2)
  g.touch('start',[oldDash],phone,[])
  advance(g,2)
  assert.equal(m.s.players[0].cool,0)
  assert.equal(g.pressed.has(2),false)
  g.touch('start',[pad('clear',3)],phone,[])
  g.touch('cancel',[pad('stick',0)],phone,[])
  assert.equal(m.controls[0].input.x,0)
  assert.ok(g.isDown('clear'))
  g.touch('cancel',[],phone,[])
  assert.equal(g.pressed.size,0)
  assert.equal(g.stick.dz,0)
  assert.equal(direction(.02,.03).dz,0)
})

test('the three alternate shot contacts queue their own stroke and a short serve is playable',()=>{
  for(const shot of ['clear','drop','smash'] as const) {
    const {game:g}=fixture()
    g.act('play')
    g.touch('start',[pad(shot,1)],phone,[])
    assert.equal(g.match!.controls[0].request,shot)
    g.touch('end',[pad(shot,1)],phone,[])
    advance(g,44)
    assert.equal(g.match!.s.hits,1)
    assert.equal(Math.abs(g.match!.s.flight!.to.z)<3,shot==='drop')
    advance(g,30)
    assert.equal(g.match!.controls[0].input.seq,1)
  }
})

test('all four pads swipe in screen coordinates while the other hand moves oppositely, with mirrored controls',()=>{
  for(const leftHanded of [false,true])for(const controlSize of [0,1,2] as const){
    const l=new Layout(phone.screen,{leftHanded,controlSize})
    const stick=l.pads[0]
    for(const shot of l.pads.slice(1))for(const sign of [-1,1]){
      const {game:g}=fixture()
      g.act('play')
      const m=g.match!, c=m.controls[0]
      const start=point(shot.x+5,shot.y,3)
      const joystick=point(stick.x-sign*stick.r*.76,stick.y,0)
      const drag=point(shot.x+sign*30,shot.y+4,3)
      g.touch('start',[start,joystick],l,[])
      g.touch('move',[point(shot.x+7,shot.y+3,3)],l,[])
      assert.equal(c.swipe,0,'small touches remain taps')
      g.touch('move',[drag],l,[])
      assert.equal(g.aimHint?.aim,sign)
      assert.equal(c.input.x,-sign)
      assert.equal(c.swipe,sign)
      g.touch('end',[drag],l,[])
      assert.equal(c.held,false)
      assert.equal(c.input.seq,1)
      assert.ok(g.isDown('stick'))
      advance(g,44)
      const landing=m.s.flight!.to
      assert.ok(landing.x<0,'serve must cross diagonally')
      assert.equal(Math.abs(landing.x)>1.5,sign===-1,'swipe overrides the moving stick')
      assert.equal(Math.abs(landing.z)<3,shot.action==='drop')
      assert.equal(c.swipe,0)
    }
  }
})

test('a swipe can finish outside the pad, change lanes, cancel or finish in a single end event',()=>{
  const {game:g}=fixture()
  g.act('play')
  const c=g.match!.controls[0]
  g.touch('start',[pad('smash',1)],phone,[])
  g.touch('move',[pad('smash',1,-20,35)],phone,[])
  assert.equal(c.feint,true)
  assert.equal(c.swipe,-1)
  g.touch('move',[pad('smash',1,24,35)],phone,[])
  assert.equal(c.swipe,1)
  g.touch('cancel',[pad('smash',1)],phone,[])
  assert.equal(g.aimHint,undefined)
  assert.equal(c.request,'')
  assert.equal(c.feint,false)
  g.touch('start',[pad('clear',2)],phone,[])
  g.touch('end',[pad('clear',2,-79)],phone,[])
  assert.equal(c.swipe,-1)
  assert.equal(c.request,'clear')
  assert.equal(c.input.seq,2)
  advance(g,43)
  assert.equal(g.state!.hits,1)
  assert.ok(g.state!.flight!.to.x < -1.6)
  assert.ok(g.state!.players[0].recovery>0)
  g.touch('start',[pad('smash',3)],phone,[])
  g.touch('end',[pad('smash',3)],phone,[])
  assert.equal(c.input.seq,2,'recovery blocks a second input edge')
})

test('a menu tap must finish inside its target, and pause freezes time until explicit resume',()=>{
  const {game:g}=fixture()
  const buttons:Target[]=[{x:20,y:50,w:120,h:60,action:'play'}]
  const inside=point(62,76,7)
  g.touch('start',[inside],phone,buttons)
  g.touch('end',[point(236,65,7)],phone,buttons)
  assert.equal(g.page,'home')
  g.touch('start',[inside],phone,buttons)
  g.touch('end',[inside],phone,buttons)
  g.touch('start',[pad('stick',6,20,32),pad('auto',7)],phone,[])
  advance(g,66)
  const tick=g.match!.s.tick
  g.pause()
  assert.equal(g.pressed.size,0)
  g.act('help');g.act('back')
  assert.equal(g.page,'paused')
  advance(g,400)
  assert.equal(g.match!.s.tick,tick)
  g.act('resume'); advance(g,2)
  assert.equal(g.match!.s.tick,tick+2)
  g.act('pause');g.act('quit');g.act('back')
  assert.equal(g.page,'paused')
  g.act('quit');g.act('home')
  assert.equal(g.match,undefined)
})

test('suspending an incoming rally clears touches without losing the current interception point',()=>{
  const {game:g}=fixture()
  g.act('play')
  const m=new Match(g.prefs.rules,g.seats,false,134)
  g.match=m
  g.touch('start',[pad('auto',1)],phone,[])
  g.touch('end',[pad('auto',1)],phone,[])
  for(let i=0;i<900 && m.s.chase!==0;i++)g.advance(STEP)
  assert.equal(m.s.chase,0)
  const {tx,tz,think}=m.controls[0]
  assert.ok(tz>0)
  g.touch('start',[pad('stick',0,38),pad('smash',2)],phone,[])
  g.pause();g.act('resume')
  const c=m.controls[0]
  assert.deepEqual([c.tx,c.tz,c.think],[tx,tz,think])
  assert.deepEqual([c.request,c.boost,c.input.x,c.input.z],['',false,0,0])
})

test('menu button and touch pads stay inside the safe area on phone and tablet layouts',()=>{
  for(const l of [phone,...[[568,320],[667,375],[1024,768],[932,430],[840,360]].map(([width,height])=>new Layout({width,height,pixelRatio:2}))]) {
    for(const pad of l.pads) {
      assert.ok(pad.x-pad.r>=0 && pad.x+pad.r<=l.w)
      assert.ok(pad.y-pad.r>=0 && pad.y+pad.r<=l.h)
      assert.equal(l.controlAt({id:1,x:pad.x,y:pad.y})?.action,pad.action)
      for(const peer of l.pads) if(peer!==pad) assert.ok(Math.hypot(peer.x-pad.x,peer.y-pad.y)>peer.r+pad.r)
    }
    assert.ok(l.pauseX-24>161 && l.pauseX+24<l.w/2)
    if(l.screen.menu)assert.ok((l.panelCloseX+20)*l.scale+l.left<l.screen.menu.left)
  }
  assert.equal(new Layout({width:390,height:844,pixelRatio:3}).portrait,true)
})

test('mobile matches reach the result panel and restart with a clean score in both modes',()=>{
  for(const mode of ['singles','doubles'] as const) {
    const {game:g}=fixture()
    g.act(mode);g.act('target-5');g.act('play')
    for(let i=0;i<30000 && g.page==='playing';i++) {
      const s=g.match!.s
      if((s.phase==='serve' && s.serve===0 || s.phase==='rally' && s.chase===0) && i%20===0) {
        g.touch('start',[pad('auto',1)],phone,[])
        g.touch('end',[pad('auto',1)],phone,[])
      }
      g.advance(STEP*4)
    }
    assert.equal(g.page,'result')
    assert.ok(Math.max(...g.match!.s.score)>=5)
    assert.ok(g.match!.s.best>=1)
    g.act('play')
    assert.equal(g.match!.s.phase,'serve')
    assert.deepEqual(g.match!.s.score,[0,0])
    assert.equal(g.match!.s.players.length,mode==='singles'?2:4)
  }
})

test('mirrored controls of all sizes stay reachable and distinct on cutouts, foldable and tablet screens',()=>{
  const screens=[phone.screen,
    {width:720,height:340,pixelRatio:3,safeArea:{left:39,right:684,top:5,bottom:327},menu:{left:558,top:4,bottom:39,right:680}},
    {width:1024,height:768,pixelRatio:2,safeArea:{left:0,right:1024,top:24,bottom:740}},
    {width:926,height:850,pixelRatio:3,safeArea:{left:6,right:905,top:21,bottom:822}},
    {width:900,height:360,pixelRatio:2,safeArea:{left:0,right:840,top:12,bottom:350}}]
  for(const screen of screens)for(const controlSize of [0,1,2] as const){
    const a=new Layout(screen,{controlSize,leftHanded:false}),b=new Layout(screen,{controlSize,leftHanded:true})
    for(const [i,p] of a.pads.entries()){
      const mate=b.pads[i]
      assert.equal(mate.action,p.action)
      assert.equal(mate.r,p.r)
      assert.ok(Math.abs(p.x+mate.x-b.w)<.001)
    }
    for(const l of [a,b]){
      assert.ok(!l.portrait)
      assert.deepEqual(l.pads.map(p=>p.action),['stick','auto','clear','drop','smash'])
      assert.ok(l.pauseX-24>161 && l.pauseX+24<l.w/2)
      if(screen.menu)assert.ok((l.panelCloseX+20)*l.scale+l.left<screen.menu.left||l.top>=screen.menu.bottom)
      const edge=171*l.factor
      assert.equal(l.controlAt({id:2,x:l.mirrored?l.w-edge:edge,y:l.h-118*l.factor}),undefined)
      for(const pad of l.pads){
        assert.ok(pad.x-pad.r>=0 && pad.x+pad.r<=l.w && pad.y-pad.r>=0 && pad.y+pad.r<=l.h)
        const at=l.local({id:11,x:pad.x*l.scale+l.left,y:pad.y*l.scale+l.top})
        assert.equal(l.controlAt(at)?.action,pad.action)
        for(const peer of l.pads)if(peer!==pad)assert.ok(Math.hypot(peer.x-pad.x,peer.y-pad.y)>peer.r+pad.r)
      }
    }
  }
})

test('touch preferences migrate without haptics, frame rate persists, first rally tips can be replayed',()=>{
  const {host,saved}=fixture()
  saved.set(preferenceKey,{haptics:true,nickname:'小羽'})
  const game=new TouchGame(host)
  assert.equal(game.prefs.frameRate,60)
  assert.ok(!('haptics' in game.prefs))
  game.act('settings');game.act('controls');game.act('left-hand');game.act('size-2')
  game.act('graphics-low');game.act('fps-45');game.act('back')
  assert.equal(game.page,'settings')
  assert.ok(!('haptics' in (saved.get(preferenceKey) as object)))
  const restored=new TouchGame(host)
  assert.deepEqual(restored.prefs,game.prefs)
  assert.deepEqual([restored.prefs.leftHanded,restored.prefs.controlSize,restored.prefs.graphics,
    restored.prefs.frameRate,restored.prefs.nickname],[true,2,'low',45,'小羽'])
  const layout=new Layout(phone.screen,game.prefs)
  game.act('play')
  const shot=layout.pads.find(p=>p.action==='auto')!
  game.touch('start',[point(shot.x,shot.y,4)],layout,[])
  advance(game,60)
  assert.equal(game.state?.hits,1)
  for(let i=0;i<1600&&!game.prefs.guided;i++)game.advance(STEP)
  assert.equal(new TouchGame(host).prefs.guided,true)
  game.pause();game.act('controls');game.act('fps-30');game.act('guide-again');game.act('back')
  assert.equal(game.page,'paused')
  assert.equal(new TouchGame(host).prefs.guided,false)
  assert.equal(new TouchGame(host).prefs.frameRate,30)
  for(const frameRate of [null,0,25,90,'30',{},Infinity]){
    saved.set(preferenceKey,{frameRate})
    assert.equal(new TouchGame(host).prefs.frameRate,60)
  }
})

test('training pauses on an invitation and records only completed balls outside match history',()=>{
  const {game:g,saved,host}=fixture()
  g.act('doubles')
  const rules={...g.prefs.rules}
  g.act('training');g.act('train-tab-target');g.act('train-start')
  const t=g.training!
  assert.equal(g.page,'playing')
  assert.equal(g.rules.doubles,false)
  assert.ok(t)
  assert.equal(t.s.ball.y,1.02)
  g.touch('start',[pad('drop',8)],phone,[])
  g.touch('end',[pad('drop',8)],phone,[])
  assert.equal(g.tapPulse,undefined)
  assert.equal(t.controls[0].input.seq,0)
  advance(g,140)
  assert.equal(t.s.phase,'rally')
  g.openInvite({room:'123456',invite:'b'.repeat(16)})
  assert.ok(g.invitation)
  assert.equal(g.page,'paused')
  const tick=t.s.tick
  advance(g,100)
  assert.equal(t.s.tick,tick)
  g.act('decline');g.act('resume')
  advance(g,150)
  assert.equal(t.stats.attempts,1)
  g.hide()
  g.act('train-finish')
  assert.equal(g.page,'training-result')
  assert.ok(saved.has(trainingKey))
  assert.equal(saved.has('feather-practice-v1'),false)
  assert.equal(new TouchGame(host).gym.data.sessions,1)
  assert.equal(g.gym.data.high,0)
  g.act('train-retry')
  assert.notEqual(g.training,t)
  assert.equal(g.training!.stats.attempts,0)
  g.pause();g.act('train-finish')
  assert.equal(g.gym.data.sessions,1)
  g.act('training');g.act('back')
  assert.equal(g.page,'home')
  assert.deepEqual(g.rules,rules)
  g.act('play')
  assert.equal(g.training,undefined)
  assert.equal(g.seats.length,4)
})

test('a tap shorter than a frame has visual feedback without faking contact and is cleared on pause',()=>{
  const {game:g}=fixture()
  g.act('play')
  g.touch('start',[pad('auto',1)],phone,[])
  g.touch('end',[pad('auto',1)],phone,[])
  assert.equal(g.isDown('auto'),false)
  assert.equal(g.tapPulse?.hit,'auto')
  assert.equal(g.state!.hits,0)
  g.pause()
  assert.equal(g.tapPulse,undefined)
})

test('an invitation dismisses a pending training reset without clearing progress or blocking the next selection',()=>{
  const {game:g}=fixture()
  g.act('training');g.act('train-start');advance(g,290)
  g.pause();g.act('train-finish');g.act('training');g.act('train-log')
  assert.equal(g.gym.data.sessions,1)
  g.act('train-clear')
  assert.equal(g.gym.clearing,true)
  g.openInvite({room:'123456',invite:'a'.repeat(16)})
  assert.equal(g.gym.clearing,false)
  assert.equal(g.gym.data.sessions,1)
  g.act('back')
  g.act('training');g.act('train-tab-stage')
  assert.equal(g.gym.mode,'stage')
})
