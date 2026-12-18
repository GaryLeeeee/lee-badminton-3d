import assert from 'node:assert/strict'
import test from 'node:test'
import { arc, fault, sample } from '../src/game/flight'
import { pack, unpack, type PackedState } from '../src/game/frames'
import { asInput, emptyInput, makeBot, sideOf, STEP, type Input } from '../src/game/model'
import { Match } from '../src/game/sim'
import { sampleSnapshot } from '../src/game/snapshot'
import { planReturn } from '../src/game/tactics'
import { Keyboard } from '../src/client/input'
import { diveCost, diveTarget, diveTime, jumpCost, jumpHeight, jumpWindow, recoveryTime } from '../src/game/technique'

function incoming(left=.56, i=0, doubles=false) {
  const seats=Array.from({length:doubles?4:2},(_,n)=>({...makeBot(n,1),bot:0 as const}))
  const match=new Match({doubles,target:11,venue:0},seats,false,6721)
  const s=match.s, p=s.players[i], sign=sideOf(i)
  const f=arc({x:0,y:2.3,z:-sign*5},{x:0,y:0,z:sign*5.6},1.54,'clear',i^1)
  f.time=f.duration-left
  s.phase='rally';s.hits=s.combo=1;s.last=f.by;s.flight=f;s.chase=i;s.ball=sample(f)
  p.x=0;p.z=sample(f,f.duration-.36).z+sign*.28
  const send=(input:Partial<Input>)=>match.setInput(i,{...emptyInput(),assist:false,seq:1,...input})
  const advance=(ticks:number)=>{for(let n=0;n<ticks;n++)match.step()}
  const untilContact=()=>{
    for(let n=0;n<150&&s.phase==='rally'&&s.hits===1;n++)match.step()
    assert.equal(s.hits,2)
    assert.equal(s.last,i)
  }
  return {match,s,p,f,send,advance,untilContact}
}

test('jump smash has a real take-off, increased reach, pace, and a single stamina charge',()=>{
  const high=incoming(), tired=incoming()
  tired.p.stamina=jumpCost-8
  assert.ok(jumpWindow(high.s,high.p))
  assert.ok(!jumpWindow(tired.s,tired.p))
  for(const g of [high,tired])g.send({hit:'smash',aim:1})
  high.advance(7)
  assert.ok(jumpHeight(high.p.jump)>0)
  assert.equal(high.s.hits,1)
  high.untilContact();tired.untilContact()
  assert.equal(high.p.technique,'jump');assert.equal(high.p.timing,'perfect')
  assert.equal(tired.p.technique,'');assert.equal(tired.s.flight?.stroke,'smash')
  assert.ok(high.s.ball.y>tired.s.ball.y)
  assert.ok(high.s.speed>tired.s.speed)
  assert.equal(high.p.stamina,100-jumpCost)
  assert.equal(high.s.smashes[0],1)
  assert.equal(high.match.performance[0].smashes,1)
  high.advance(60)
  assert.equal(high.p.jump,0)
  assert.ok(high.p.stamina>=0 && high.p.stamina<=100)
})

test('a feint looks like a jump until contact, then drops short and delays assisted pursuit',()=>{
  const fake=incoming(),real=incoming(),drop=incoming()
  for(const g of [fake,real]){
    g.send({hit:'smash',gesture:'hold'})
    g.advance(6)
    g.send({gesture:'release',aim:-1,feint:g===fake})
  }
  assert.deepEqual(fake.s,real.s)
  fake.untilContact();real.untilContact()
  drop.send({hit:'drop'});drop.untilContact()
  assert.equal(fake.p.technique,'feint');assert.equal(fake.s.flight?.stroke,'drop')
  assert.ok(fake.s.flight!.to.x<0 && Math.abs(fake.s.flight!.to.z)<2)
  assert.ok(fake.s.speed<real.s.speed)
  assert.ok(fake.match.controls[1].think>drop.match.controls[1].think)
  assert.equal(fake.match.performance[0].smashes,0)
  assert.equal(fake.s.smashes[0],0)
  assert.equal(fault(fake.s.flight!,fake.match.rules,0),'')
})

test('swing timing is authoritative, ignores forged stats, and keeps early and late returns playable',()=>{
  const early=incoming(.79),ideal=incoming(.47),late=incoming(.11)
  late.p.z=late.f.to.z
  for(const g of [early,ideal,late]){
    g.send(asInput({...emptyInput(),assist:false,seq:1,hit:'clear',timing:'perfect',
      stamina:999,technique:'jump',aim:123,feint:'true',gesture:'bogus'}))
    g.untilContact()
    assert.equal(g.p.technique,'')
    assert.equal(g.p.stamina,98)
  }
  assert.deepEqual([early.p.timing,ideal.p.timing,late.p.timing],['early','perfect','late'])
  assert.equal(late.s.flight?.stroke,'lift')
  assert.deepEqual(asInput({...emptyInput(),aim:15,feint:'false',gesture:'anything'}),emptyInput())
})

test('air swings have recovery, never hit remotely, and repeated taps cannot queue a second swing',()=>{
  const g=incoming(1.24)
  g.send({hit:'auto'})
  assert.equal(g.p.stroke,'air')
  assert.equal(g.p.recovery,recoveryTime)
  g.advance(10)
  const t=g.p.swing
  for(let seq=2;seq<14;seq++)g.send({hit:'smash',seq})
  assert.equal(g.p.swing,t)
  assert.equal(g.match.controls[0].request,'')
  assert.equal(g.p.stamina,100)
  assert.equal(g.s.hits,1)
  assert.deepEqual(g.match.performance[0],{hits:0,smashes:0,speed:0})
  g.advance(50)
  g.send({seq:14,hit:'clear'})
  g.untilContact()
  g.send({seq:15,hit:'auto'})
  assert.equal(g.p.stroke,'clear')
  assert.equal(g.p.recovery,recoveryTime)
  assert.equal(g.match.controls[0].request,'')
  g.advance(30)
  g.send({seq:16,hit:'auto'})
  assert.equal(g.p.stroke,'air')
  assert.equal(g.s.hits,2)
})

test('an input edge has one buffer, one cancellation and no re-aim after release or pause',()=>{
  const g=incoming()
  g.send({hit:'clear',gesture:'hold',aim:-1})
  g.advance(5)
  const drive=g.match.controls[0], left=drive.buffer
  g.send({seq:2,hit:'smash',aim:1})
  g.send({seq:2,gesture:'release',aim:1})
  assert.equal(drive.request,'clear')
  assert.equal(drive.buffer,left)
  assert.equal(drive.swipe,-1)
  g.send({gesture:'release',aim:1})
  g.send({gesture:'hold',aim:-1})
  g.untilContact()
  assert.ok(g.s.flight!.to.x>0)
  for(const cancel of [true,false]){
    const other=incoming()
    other.send({hit:'smash',gesture:'hold',aim:-1})
    if(cancel)other.send({gesture:'cancel'})
    else other.match.release(0,true)
    other.send({gesture:'release',feint:true,aim:1})
    other.advance(64)
    assert.equal(other.s.hits,1)
    assert.equal(other.s.phase,'point')
    assert.equal(other.p.technique,'')
  }
})

test('an in-range touch can swipe against running direction, while a plain tap commits immediately',()=>{
  for(const sign of [-1,1] as const)for(const hit of ['auto','clear','drop','smash'] as const){
    const g=incoming(.268)
    g.p.z=g.s.ball.z+.22
    g.send({hit,gesture:'hold',x:-sign})
    g.advance(4)
    assert.equal(g.s.hits,1)
    g.send({gesture:'release',aim:sign,x:-sign})
    g.advance(1)
    assert.equal(g.s.hits,2)
    assert.ok(g.s.flight!.to.x*sign>1.8)
    assert.ok(g.p.vx*sign<0)
  }
  const g=incoming(.23)
  g.send({hit:'auto',gesture:'hold'})
  g.send({gesture:'release'})
  g.advance(1)
  assert.equal(g.s.hits,2)
})

test('desktop feints are separate for the two local keyboards and do not stick to the next smash',()=>{
  const latest=[emptyInput(),emptyInput()]
  const keys=new Keyboard((who,input)=>latest[who]=input)
  keys.setup(1,true)
  const press=(code:string,down=true)=>keys.event({code,preventDefault(){}} as KeyboardEvent,down)
  press('KeyI');press('KeyM')
  for(const input of latest)assert.deepEqual([input.hit,input.feint,input.seq],['smash',true,1])
  press('KeyI',false);press('KeyL')
  assert.equal(latest[0].feint,false)
  assert.equal(latest[1].feint,true)
  keys.reset()
  for(const input of latest)assert.ok(!input.hit&&!input.feint)
})

test('low lateral saves require input, reachable distance and energy, then lock until the player gets up',()=>{
  for(const i of [0,1]){
    const g=incoming(.135,i)
    g.p.x=1.92*sideOf(i);g.p.z=g.f.to.z
    assert.ok(diveTarget(g.s,g.p))
    g.send({hit:'auto',aim:-1})
    g.advance(1)
    assert.equal(g.p.dive,diveTime)
    assert.equal(g.s.hits,1)
    assert.equal(g.p.stamina,100-diveCost)
    g.untilContact()
    assert.equal(g.p.technique,'dive')
    assert.equal(g.s.flight?.stroke,'lift')
    assert.ok(g.s.flight!.to.x*sideOf(i)<0)
    assert.ok(Math.hypot(g.p.x-g.s.ball.x,g.p.z-g.s.ball.z)<1.44)
    g.advance(34)
    const x=g.p.x
    g.send({seq:2,hit:'smash',x:1})
    g.advance(12)
    assert.equal(g.p.x,x)
    assert.equal(g.match.controls[i].request,'')
    assert.ok(g.p.dive>0)
    g.advance(Math.ceil(g.p.dive/STEP)+3)
    assert.equal(g.p.dive,0)
    assert.ok((g.p.x-x)*sideOf(i)>0)
  }
  for(const reason of ['no input','too far','tired','behind','too late']){
    const g=incoming(reason==='too late'?.034:.135)
    g.p.x=reason==='too far'?2.5:1.93
    g.p.z=g.f.to.z-(reason==='behind'?1.4:0)
    if(reason==='tired')g.p.stamina=12
    g.send(reason==='no input'?{}:{hit:'auto'})
    g.advance(18)
    assert.equal(g.s.phase,'point',reason)
    assert.equal(g.s.hits,1,reason)
    assert.equal(g.p.dive,0,reason)
    g.advance(160)
    assert.equal(g.s.phase,'serve')
    assert.equal(g.p.stamina,100)
  }
})

test('doubles service restriction and a partner in reach prevent unnecessary dives',()=>{
  for(const serve of [true,false]){
    const g=incoming(.13,2,true)
    g.p.x=1.9;g.p.z=g.f.to.z
    if(serve){g.f.stroke='serve';g.s.receive=0}
    g.s.players[0].x=0;g.s.players[0].z=g.f.to.z
    g.send({hit:'auto'})
    g.match.setInput(0,{...emptyInput(),seq:1,hit:'clear',assist:false})
    g.advance(1)
    assert.equal(g.s.last,0)
    assert.equal(g.p.dive,0)
    assert.equal(g.p.stamina,100)
  }
})

test('compact frames carry movement phases and accept the previous player tuple',()=>{
  const g=incoming(.13)
  g.p.x=1.9;g.p.z=g.f.to.z
  g.send({hit:'auto'});g.untilContact()
  const a=unpack(pack(g.s))
  g.advance(3)
  const b=unpack(pack(g.s))
  const frame=sampleSnapshot(a,b,2,false)!
  assert.ok(frame.players[0].dive<a.players[0].dive && frame.players[0].dive>b.players[0].dive)
  assert.equal(frame.players[0].technique,'dive')
  assert.equal(sampleSnapshot(a,b,1,true),b)
  const old=JSON.parse(JSON.stringify(pack(g.s))) as PackedState
  for(const fields of old[3]) (fields as unknown as unknown[]).splice(12)
  const player=unpack(old).players[0]
  assert.deepEqual([player.jump,player.dive,player.recovery,player.stamina,player.timing,player.technique],[0,0,0,100,'',''])
})

test('experienced bots use open space and recover conservatively when tired',()=>{
  const {s,p}=incoming(.45)
  p.bot=3
  const rival=s.players[1]
  rival.x=-1.6;rival.z=-5.3
  assert.deepEqual(planReturn(s,p,.4),{shot:'drop',lane:1,feint:false})
  assert.deepEqual(planReturn(s,p,.1),{shot:'smash',lane:1,feint:true})
  rival.x=1.3;rival.z=-1.8
  assert.deepEqual(planReturn(s,p,.4),{shot:'smash',lane:-1,feint:false})
  p.stamina=10
  assert.deepEqual(planReturn(s,p,.4),{shot:'clear',lane:-1,feint:false})
})
