import { Match } from '../src/game/sim'
import { emptyInput, makeBot, type Skill } from '../src/game/model'
for (const doubles of [false,true]) for (const skill of [1,2,3] as Skill[]) {
 for (const strategy of ['bots','auto','mix','late','manual']) {
  let a=0,b=0,secs=0,hits=0,net=0,out=0,clear=0,smash=0,drop=0,best=0
  for(let m=1;m<=30;m++) {
   const players = Array.from({length:doubles?4:2},(_,i)=>makeBot(i,skill))
   if(strategy!=='bots') players[0].bot=0
   const match = new Match({doubles,target:11,venue:0},players,false,132345*m)
   const s = match.s
   const input = emptyInput()
   input.assist = strategy!=='manual'
   let l = 0
   for(let n=0;n<90*1500 && s.phase!=='end';n++){
    if (!players[0].bot) {
     input.hit = strategy==='mix' ? (['clear','smash','drop'] as const)[Math.floor(n/90)%3] : strategy==='late' && s.phase==='rally' && s.flight!.duration-s.flight!.time > .2 ? '' : 'auto'
     if(n%12===0) input.seq++
     match.setInput(0,input)
    }
    match.step()
    if(s.hits!==l) {
     l=s.hits
     if(s.flight?.stroke==='smash') smash++
     if(s.flight?.stroke==='drop') drop++
     if(s.flight?.stroke==='clear') clear++
    }
    if(s.phase==='point' && s.timer === 0) {
     if(s.reason==='net') net++
     if(s.reason==='out') out++
    }
   }
   a+=s.score[0];b+=s.score[1];secs+=s.elapsed;hits+=s.hits;best=Math.max(best,s.best)
  }
  console.log(doubles?'2v2':'1v1',skill,strategy.padEnd(6),'win%',(a/(a+b)*100).toFixed(1),'avg s',(secs/30).toFixed(1),'hits',(hits/(a+b)).toFixed(1),'best',best,'net',net,'out',out,'C/S/D',clear,smash,drop)
 }
}
