import type { WinTotals } from '../game/records'
import type { TouchHost } from './host'

// A boolean lets the next successful profile read retry interrupted removal.
// It contains neither a profile nor any numbers from the leaderboard.
const sharedKey='feather-shared-v1'

// No friend metadata leaves the host. Its private surface goes straight
// to the renderer, never through the game's 2D drawing context.
export class SocialView {
  canvas?:HTMLCanvasElement
  state:'closed'|'asking'|'denied'|'error'|'showing'='closed'
  warning=''
  published=false
  private readonly board
  private version=0
  private write=0
  constructor(private host:Pick<TouchHost,'social'|'read'|'save'>,private changed:()=>void){
    this.board=host.social
    try{this.published=this.board!==undefined&&host.read(sharedKey)===true}catch{ /* Best effort. */ }
  }
  get available(){return !!this.board}
  hide(){
    this.version++
    if(this.canvas)try{this.board?.hide()}catch{ /* Host no longer available. */ }
    this.canvas=undefined
    this.state='closed'
  }
  async open(settings:boolean,score?:WinTotals){
    if(!this.board||this.state==='asking')return
    const token=++this.version
    this.state='asking'
    this.changed()
    try{
      const ok=await this.board.authorize(settings)
      if(token!==this.version)return
      if(!ok){this.state='denied';return}
      if(score)await this.sync(score)
      if(token!==this.version)return
      this.show()
    }catch{if(token===this.version)this.state='error'}
    finally{this.changed()}
  }
  private show(){
    this.canvas=this.board!.show()
    this.state='showing'
  }
  page(delta:number){
    if(!this.canvas)return
    try{this.board?.page(delta)}catch{this.hide();this.state='error'}
  }
  async sync(score?:WinTotals){
    if(!this.board)return
    const token=++this.write
    this.warning=''
    if(score?.games)this.mark(true)
    try{
      await this.board.sync(score)
      if(token!==this.write)return
      if(!score?.games)this.mark(false)
      if(this.state==='showing')this.show()
    }catch{
      if(token===this.write){
        this.mark(true)
        this.warning=score?.games?'微信榜同步失败，请刷新':'微信榜移除失败，请重试'
      }
    }finally{this.changed()}
  }
  private mark(value:boolean){
    this.published=value
    try{this.host.save(sharedKey,value)}catch{ /* Recovery is still available this session. */ }
  }
}
