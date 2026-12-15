import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, isOver } from '../src/game/sim'
import { arc,direction,fault,sample } from '../src/game/flight'
import {emptyInput, makeBot, netHeight, sideOf, type Rules, type Skill} from '../src/game/model'
import {parseInvite,privateHost} from '../src/game/protocol'
const singles:Rules={doubles:false,target:11,venue:0}
const doubles:Rules={doubles:true,target:5,venue:1}
const seats=(n:number,level:Skill=2)=>Array.from({length:n},(_,i)=>makeBot(i,level))
test('shuttle drag, flight endpoints and net clearance',()=>{
  for(const sign of [-1,1])for(const x of [-2.4,-1.3,1.2,2.5])for(const z of [1.3,3.4,6.22]){
    const start={x:-x*.55,y:2.24,z:5.64*sign}, dest={x,z:-z*sign,y:0}
    const f=arc(start,dest,.65,'drop',sign>0?0:1)
    assert.deepEqual(sample(f,0),start)
    const last=sample(f,f.duration)
    assert.ok(Math.abs(last.y)<1e-5 && Math.abs(last.z-dest.z)<1e-5)
    const net=sample(f,f.netTime)
    assert.ok(Math.abs(net.z)<1e-5&&net.y>=netHeight(net.x))
    assert.ok(Math.abs(direction(f,0).z)>Math.abs(direction(f,f.duration).z))
  }
})
test('singles, doubles, line calls and diagonal service boxes',()=>{
  const flight=arc({x:1.3,y:1,z:3.32},{x:-2.88,z:-5.6,y:0},1.36,'serve',0)
  assert.equal(fault(flight,doubles,0),'')
  assert.equal(fault(flight,singles,0),'fault')
  flight.to.x=-1.14;flight.to.z=-6.46
  assert.equal(fault(flight,singles,0),'')
  assert.equal(fault(flight,doubles,0),'fault')
  flight.to.z=-1.88
  assert.equal(fault(flight,singles,0),'fault')
  flight.to.z=-1.98
  assert.equal(fault(flight,singles,0),'')
  assert.equal(fault(flight,singles,1),'fault')
  flight.stroke='clear';flight.to.x=2.59;flight.to.z=-6.7
  assert.equal(fault(flight,singles,0),'')
  flight.to.x=2.75
  assert.equal(fault(flight,singles,0),'out')
  assert.equal(fault(flight,doubles,0),'')
})
test('win by two, or at the hard cap',()=>{
  assert.equal(isOver([11,10],11),false);assert.equal(isOver([12,10],11),true)
  assert.equal(isOver([14,15],11),true);assert.equal(isOver([29,28],21),false)
  assert.equal(isOver([30,29],21),true);assert.equal(isOver([8,9],5),true)
})
test('release does not cancel a buffered tap, held keys do not return future shots',()=>{
  const group=seats(2);group[0].bot=0
  const a=new Match(singles,group,false,134)
  a.setInput(0,{...emptyInput(),hit:'auto',seq:1})
  a.setInput(0,{...emptyInput(),seq:1})
  for(let n=0;n<49;n++)a.step()
  assert.equal(a.s.hits,1)
  for(let n=0;n<300;n++){a.setInput(0,{...emptyInput(),hit:'auto',seq:1});a.step()}
  assert.ok(a.s.score[0]+a.s.score[1]>0)
})
test('LAN serve timer rotates to correct side and receiver',()=>{
  const a=new Match(doubles,seats(4).map(p=>({...p,bot:0})),true,1)
  for(let n=0;n<1820;n++)a.step()
  assert.equal(a.s.reason,'delay');assert.deepEqual(a.s.score,[0,1])
  for(let n=0;n<160;n++)a.step()
  assert.equal(a.s.serve,3);assert.equal(a.s.receive,2)
})
test('all bot levels finish singles and doubles, with service changing on even / odd scores',()=>{
  for(const rule of [singles,doubles])for(let m=1;m<=18;m++){
    const match=new Match(rule,seats(rule.doubles?4:2,1+m%3 as Skill),false,5843*m)
    const s=match.s
    let score=0,serving=0
    for(let n=0;n<81000&&s.phase!=='end';n++){
      match.step()
      if(s.phase==='serve'&&s.timer===0){
        const parity=s.score[s.serve&1]%2?-1:1
        const a=s.players[s.serve],b=s.players[s.receive]
        assert.equal(Math.sign(a.x)*sideOf(a.i),parity)
        assert.equal(Math.sign(b.x)*sideOf(b.i),parity)
        assert.notEqual(a.i&1,b.i&1)
      }
      if(s.phase==='point'&&s.timer===0){
        assert.equal(s.score[0]+s.score[1],++score)
        assert.equal(s.serve&1,s.winner)
        if((serving&1)===s.winner)assert.equal(serving,s.serve)
        serving=s.serve
      }
      if(n%50===0)for(const p of s.players)assert.ok(p.z*sideOf(p.i)>=.459 && p.z*sideOf(p.i)<=7.221)
    }
    assert.equal(s.phase,'end');assert.ok(isOver(s.score,rule.target));assert.ok(s.best>0)
  }
})
test('local invitations parse without accepting arbitrary hosts',()=>{
  assert.equal(privateHost('10.0.0.1'),true);assert.equal(privateHost('172.32.0.1'),false)
  assert.equal(privateHost('192.168.23.259'),false)
  assert.deepEqual(parseInvite('http://192.168.1.3:3789/#join=FRT75Y'),{address:'192.168.1.3:3789',code:'FRT75Y'})
  assert.deepEqual(parseInvite('192.168.1.3'),{address:'192.168.1.3:3789',code:''})
  assert.equal(parseInvite('http://example.com/#join=FRT75Y'),null)
  assert.equal(parseInvite('frt75y')?.code,'FRT75Y')
})
