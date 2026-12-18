import type { ServerMessage } from '../game/protocol'
import { nickname, nicknameHint } from '../game/nickname'
import { headToHead, summarize, type RecordCommand, type RecordData, type RecordMode, type ResultLine } from '../game/records'
import type { Wire } from '../online/client'
import type { Action } from './layout'
import type { TouchHost } from './host'
import { Practice } from './practice'
import { SocialView } from './social'

type Tab='overview'|'history'|'ranking'|'wechat'|'manage'
export type BookAction=Tab|'cloud'|'practice'|'retry'|'private'|'publish'|'list-toggle'|'edit-profile'|
  'erase-data'|'confirm-erase'|'cancel-erase'|'detail-back'|'older'|'newer'|'vs'|'paired'|
  'wx-view'|'wx-settings'|'wx-list'|'wx-clear'|'wx-prev'|'wx-next'|
  `match-${number}`|`peer-${number}`
export const PAGE_SIZE=4
type Host=Pick<TouchHost,'read'|'save'|'rooms'|'editNickname'|'social'>

// Use a short, separate connection so opening the book after a game never
// steals the seat or changes its reconnect marker. Never cache peers on disk.
export class PlayerBook {
  readonly practice:Practice
  readonly social:SocialView
  local=false
  tab:Tab='overview'
  offset=0
  detail?:ResultLine
  rival?:number
  paired=false
  confirm=false
  name=''
  mode?:RecordMode
  data?:RecordData
  error=''
  notice=''
  writing=false
  private wire?:Wire
  private generation=0
  private deadline=0
  private editing=false
  constructor(private host:Host,private changed:()=>void){
    this.practice=new Practice(host)
    this.social=new SocialView(host,changed)
  }
  get canEdit(){return !!this.host.editNickname}
  get busy(){return !!this.deadline}
  get history(){return this.local?this.practice.history:this.data?.history??[]}
  get board(){return this.data?.board??[]}
  get duel(){if(this.rival!==undefined)return headToHead(this.history,this.rival)}
  get lines(){
    const duel=this.duel
    return duel?(this.paired?duel.together:duel.meetings):this.history
  }
  get length(){return this.tab==='ranking'&&this.rival===undefined?this.board.length:this.lines.length}
  private reset(tab:Tab='overview'){
    if(tab!=='wechat')this.social.hide()
    this.tab=tab;this.offset=0;this.detail=undefined;this.rival=undefined
    this.confirm=false;this.notice=''
  }
  open(local:boolean,name:string){
    this.close()
    this.reset()
    this.local=local
    this.name=name
    if(!local)this.request({op:'read'})
  }
  private disconnect(){
    this.generation++
    this.deadline=0
    this.writing=false
    const old=this.wire
    this.wire=undefined
    try{old?.close()}catch{ /* Host already closed the connection. */ }
  }
  close(){
    this.disconnect()
    this.social.hide()
    this.data=this.mode=this.detail=this.rival=undefined
    this.error=this.notice=this.name=''
    this.editing=this.confirm=false
  }
  private fail(message='无法读取战绩，请检查网络后重试'){
    this.disconnect()
    this.social.hide()
    this.data=undefined
    this.error=message
    this.changed()
  }
  tick(now:number){
    if(this.busy&&now>=this.deadline)this.fail('战绩请求超时，请重新读取')
  }
  private request(command:RecordCommand){
    if(this.local||this.busy)return
    if(!this.host.rooms)return this.fail('当前未连接好友房服务')
    this.error=this.notice=''
    const token=++this.generation
    this.deadline=Date.now()+12000
    this.writing=command.op!=='read'
    this.changed()
    let sent=false
    try {
      const wire=this.host.rooms.connect({
        closed:()=>{if(token===this.generation)this.fail()},
        message:text=>{
          if(token!==this.generation)return
          try {
            const msg=JSON.parse(text) as ServerMessage
            if(msg.type==='hello'&&!sent){
              if(!msg.online||msg.v!==1||!(msg.records==='mysql'||msg.records==='memory'))
                return this.fail('此服务暂未开启好友房战绩')
              // Never write to a different storage mode without renewed consent.
              if(command.op!=='read' && this.mode!==msg.records)return this.fail('存储方式已变更，请重新读取')
              this.mode=msg.records
              sent=true
              this.wire!.send(JSON.stringify({type:'book',command}))
            }else if(msg.type==='notice')this.fail(msg.text)
            else if(msg.type==='book'&&sent){
              if(!Array.isArray(msg.data?.history)||!Array.isArray(msg.data.board))return this.fail()
              this.disconnect()
              const shared=this.data?.profile?.wechat
              this.data=msg.data
              this.reset((command.op==='profile'||command.op==='wechat')&&msg.data.profile?this.tab:'overview')
              if(msg.data.profile?.wechat){
                if(command.op==='wechat')void this.social.sync(summarize(msg.data.history))
              }else if(shared||this.social.published)void this.social.sync()
              if(command.op==='delete')this.notice='个人资料、好友房战绩和排位积分已删除'
              this.changed()
            }
          }catch{this.fail()}
        }
      })
      if(token===this.generation)this.wire=wire
      else wire.close()
    }catch{this.fail()}
  }
  private async edit(){
    if(!this.host.editNickname||this.editing||this.local)return
    const profile=this.data?.profile, token=this.generation
    this.editing=true
    try{
      const raw=await this.host.editNickname(profile?.name??this.name,'战绩昵称 · 上榜后球友可见')
      if(raw===undefined||token!==this.generation)return
      const name=nickname(raw)
      if(name===undefined)this.notice=nicknameHint
      else if(profile)this.request({op:'profile',name,listed:profile.listed})
      else this.name=name
    }catch{if(token===this.generation)this.notice='无法打开昵称输入框，请重试'}
    finally{this.editing=false;this.changed()}
  }
  act(action:Action,roomName:string){
    if(this.writing)return
    if(action==='cloud'||action==='practice'){
      this.open(action==='practice',roomName)
      return
    }
    if(this.busy||this.editing)return
    if(action==='wx-clear'){void this.social.sync();return}
    if(action==='retry'){this.open(false,roomName);return}
    const profile=this.data?.profile
    this.notice=''
    if(this.confirm){
      this.confirm=false
      if(action==='confirm-erase'){
        if(this.local){
          this.practice.clear()
          this.notice=this.practice.persistent?'本机练习记录已清空':'本机存储不可用，请重试清空'
        }else if(profile)this.request({op:'delete'})
      }
      return
    }
    if(action==='edit-profile'){void this.edit();return}
    if(!this.local&&!profile){
      if(this.data&&(action==='private'||action==='publish'))
        this.request({op:'enable',listed:action==='publish',name:this.name})
      return
    }
    switch(action){
      case 'overview':case 'manage':case 'history':case 'ranking':case 'wechat':this.reset(action);break
      case 'wx-view':case 'wx-settings':
        void this.social.open(action==='wx-settings',profile?.wechat?summarize(this.history):undefined)
        break
      case 'wx-prev':case 'wx-next':this.social.page(action==='wx-next'?1:-1);break
      case 'wx-list':
        if(profile&&(profile.wechat||this.social.canvas))
          this.request({op:'wechat',listed:!profile.wechat})
        break
      case 'list-toggle':
        if(profile)this.request({op:'profile',name:profile.name,listed:!profile.listed})
        break
      case 'erase-data':this.confirm=true;break
      case 'newer':this.offset=Math.max(0,this.offset-PAGE_SIZE);break
      case 'older':if(this.offset+PAGE_SIZE<this.length)this.offset+=PAGE_SIZE;break
      case 'detail-back':
        if(this.detail)this.detail=undefined
        else if(this.rival!==undefined){
          this.offset=Math.floor(this.rival/PAGE_SIZE)*PAGE_SIZE
          this.rival=undefined
        }
        break
      case 'paired':case 'vs':this.paired=action==='paired';this.offset=0;break
      default:
        if(action.startsWith('match-'))this.detail=this.lines[Number(action.slice(6))]
        if(action.startsWith('peer-')){
          const i=Number(action.slice(5))
          if(this.board[i]&&!this.board[i].self){
            this.rival=i;this.offset=0;this.paired=!this.duel?.meetings.length
          }
        }
    }
  }
}
