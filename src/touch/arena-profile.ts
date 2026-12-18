import type { ArenaMode, RankCard } from '../game/arena'
import type { ServerMessage } from '../game/protocol'
import type { Connector, Wire } from '../online/client'

// A rank lookup is not a room or a queue ticket. Closing this short-lived
// connection must not discard an active match's recovery information.
export class ArenaProfile {
  mode:ArenaMode='quick'
  doubles=false
  rules=false
  card?:RankCard
  error=''
  private deadline=0
  private generation=0
  private wire?:Wire
  constructor(private connector:Connector|undefined,private changed:()=>void){}
  get busy(){return !!this.deadline}
  get rating(){return this.card?.[this.doubles?'doubles':'singles']}
  close(){
    this.generation++
    this.deadline=0
    const wire=this.wire
    this.wire=undefined
    try{wire?.close()}catch{ /* The host already closed it. */ }
  }
  private finish(error:string,card?:RankCard){
    this.close()
    this.card=card
    this.error=error
    this.changed()
  }
  tick(now:number){
    if(this.deadline&&now>=this.deadline)this.finish('积分读取超时，请重试')
  }
  load(){
    this.close()
    this.error=''
    this.card=undefined
    if(this.mode!=='ranked')return
    if(!this.connector)return this.finish('联机服务尚未配置')
    const generation=this.generation
    this.deadline=Date.now()+12000
    this.changed()
    let sent=false
    try{
      const wire=this.connector.connect({
        message:text=>{
          if(this.generation!==generation)return
          let msg:ServerMessage
          try{msg=JSON.parse(text)}catch{return}
          if(msg?.type==='hello'&&!sent){
            if(!msg.online||!msg.arena||!msg.records||msg.v!==1)return this.finish('排位服务暂未开放')
            sent=true
            try{this.wire?.send(JSON.stringify({type:'rank'}))}catch{this.finish('积分读取失败，请重试')}
          }else if(msg?.type==='rank'&&sent)this.finish('',msg.card)
          else if(msg?.type==='notice')this.finish(msg.text)
        },
        closed:()=>{if(this.generation===generation)this.finish('积分读取失败，请重试')}
      })
      if(this.generation!==generation)wire.close()
      else this.wire=wire
    }catch{this.finish('积分读取失败，请重试')}
  }
}
