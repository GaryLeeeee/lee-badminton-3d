import { randomBytes, randomInt } from 'node:crypto'
import { CONFIRM_MS, QUEUE_MS, type ArenaMode, type QueueState } from '../game/arena'

type Ticket<T> = {
  peer:T; mode:ArenaMode; doubles:boolean; points:number; entered:number
  offer?:Offer<T>; ready?:boolean; last?:string
}
type Offer<T> = {id:string; until:number; players:Ticket<T>[]}
type Hooks<T> = {
  state(peer:T,state:QueueState):void
  left(peer:T,reason:string):void
  capacity():number
  start(peers:T[],mode:ArenaMode,doubles:boolean):void
}

// One ticket per authenticated player. A proposal reserves capacity, not a
// room. Only the last confirmation creates a match and its reconnect tokens.
export class MatchQueue<T> {
  private tickets=new Map<T,Ticket<T>>()
  private offers=new Set<Offer<T>>()
  constructor(private hooks:Hooks<T>){}
  get size(){return this.tickets.size}
  get reserved(){return this.offers.size}
  has(peer:T){return this.tickets.has(peer)}
  add(peer:T,mode:ArenaMode,doubles:boolean,points:number,now:number){
    if(this.has(peer))return
    this.tickets.set(peer,{peer,mode,doubles,points,entered:now})
    this.tick(now)
  }
  private disband(offer:Offer<T>){
    this.offers.delete(offer)
    for(const t of offer.players){t.offer=undefined;t.ready=false}
  }
  cancel(peer:T,now:number){
    const t=this.tickets.get(peer)
    if(!t)return
    if(t.offer)this.disband(t.offer)
    this.tickets.delete(peer)
    this.tick(now)
  }
  close(reason:string){
    const peers=[...this.tickets.keys()]
    this.tickets.clear();this.offers.clear()
    for(const peer of peers)this.hooks.left(peer,reason)
  }
  confirm(peer:T,id:string,now:number){
    this.tick(now)
    const ticket=this.tickets.get(peer), offer=ticket?.offer
    if(!ticket||!offer||offer.id!==id||ticket.ready)return
    ticket.ready=true
    if(offer.players.every(t=>t.ready)){
      this.offers.delete(offer)
      for(const t of offer.players)this.tickets.delete(t.peer)
      this.hooks.start(this.seats(offer.players),ticket.mode,ticket.doubles)
    }
    this.tick(now)
  }
  private seats(group:Ticket<T>[]){
    const order=[...group]
    for(let i=order.length-1;i>0;i--){
      const j=randomInt(i+1)
      ;[order[i],order[j]]=[order[j],order[i]]
    }
    // In ranked doubles pair the strongest with the weakest, randomize the
    // serving team and the two partners' positions independently.
    if(order.length===4&&order[0].mode==='ranked'){
      order.sort((a,b)=>a.points-b.points)
      const a=[order[0],order[3]],b=[order[1],order[2]]
      if(randomInt(2))a.reverse()
      if(randomInt(2))b.reverse()
      return (randomInt(2)?[a[0],b[0],a[1],b[1]]:[b[0],a[0],b[1],a[1]]).map(t=>t.peer)
    }
    return order.map(t=>t.peer)
  }
  private group(first:Ticket<T>,now:number){
    const limit=first.doubles?4:2
    const range=100+Math.min(3,Math.floor((now-first.entered)/15000))*100
    const group=[first]
    let low=first.points,high=first.points
    const peers=[...this.tickets.values()].filter(t=>t!==first&&!t.offer&&t.doubles===first.doubles&&t.mode===first.mode)
    if(first.mode==='ranked')peers.sort((a,b)=>Math.abs(a.points-first.points)-Math.abs(b.points-first.points))
    for(const p of peers){
      const min=Math.min(low,p.points), max=Math.max(high,p.points)
      if(first.mode==='ranked'&&max-min>range)continue
      group.push(p);low=min;high=max
      if(group.length===limit)break
    }
    return group
  }
  tick(now:number){
    if(!this.size)return
    for(const offer of this.offers){
      if(offer.until>now)continue
      for(const t of offer.players)if(!t.ready){
        this.tickets.delete(t.peer)
        this.hooks.left(t.peer,'确认超时，可重新匹配')
      }
      this.disband(offer)
    }
    for(const [peer,t] of this.tickets)if(!t.offer&&now-t.entered>=QUEUE_MS){
      this.tickets.delete(peer)
      this.hooks.left(peer,'暂时没有合适的球友，请再试一次')
    }
    for(const t of this.tickets.values()){
      if(this.offers.size>=this.hooks.capacity())break
      if(t.offer)continue
      const players=this.group(t,now)
      if(players.length!==(t.doubles?4:2))continue
      const offer={players,until:now+CONFIRM_MS,id:randomBytes(12).toString('hex')}
      this.offers.add(offer)
      for(const p of players)p.offer=offer
    }
    for(const t of this.tickets.values()){
      const {mode,doubles,offer}=t
      const seconds=Math.ceil(((offer?.until??t.entered+QUEUE_MS)-now)/1000)
      const players=(offer?.players??this.group(t,now)).length
      const ready=offer?.players.filter(p=>p.ready).length
      const key=[seconds,players,ready,t.ready,offer?.id].join('/')
      if(t.last===key)continue
      t.last=key
      this.hooks.state(t.peer,{mode,doubles,seconds,players,offer:offer?.id,ready,accepted:offer?!!t.ready:undefined})
    }
  }
}
