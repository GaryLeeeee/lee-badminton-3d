/// <reference types="minigame-api-typings" />
// Separate WeChat sandbox. Never return friend rows, IDs or canvas pixels.
import { winRate, type WinTotals } from '../../src/game/records'
import { scoreKey,readTotals,boardWidth,boardHeight } from './score'

type Row=WinTotals & {name:string}
const canvas=wx.getSharedCanvas() as unknown as HTMLCanvasElement
const pageSize=4
let list:Row[]=[], page=0, generation=0, status='', visible=false

function render(){
  const c=canvas.getContext('2d')!
  c.clearRect(0,0,canvas.width,canvas.height)
  if(!visible)return
  c.save()
  c.scale(canvas.width/boardWidth,canvas.height/boardHeight)
  c.textBaseline='middle'
  const text=(value:string|number,x:number,y:number,px=15,color='#ffffff',align:CanvasTextAlign='center')=>{
    c.fillStyle=color;c.textAlign=align;c.font='bold '+px+'px sans-serif'
    c.fillText(String(value),x,y)
  }
  const ice='#b5d7f2',lime='#d3ff42'
  if(status)text(status,300,88,16,ice)
  else{
    const pages=Math.max(1,Math.ceil(list.length/pageSize))
    page=Math.max(0,Math.min(page,pages-1))
    text('名次',33,12,13,ice);text('微信昵称',72,12,13,ice,'left')
    text('场次',313,12,13,ice);text('胜场',395,12,13,ice);text('胜率',478,12,13,ice)
    text((page+1)+' / '+pages,562,12,13,ice)
    list.slice(page*pageSize,(page+1)*pageSize).forEach((row,i)=>{
      const n=i+1+page*pageSize, y=44+i*38
      c.fillStyle=n===1?'#204c64':'#12375e'
      c.fillRect(0,y-17,boardWidth,34)
      text(n,33,y,16,n===1?lime:'#80daff');text(row.name,72,y,15,'#ffffff','left')
      text(row.games,313,y);text(row.wins,395,y,16,lime);text(winRate(row.wins,row.games),478,y)
    })
  }
  c.restore()
}

function load(){
  const id=++generation
  visible=true;page=0;list=[];status='正在读取微信好友榜…';render()
  const fail=()=>{
    if(id!==generation)return
    status='读取失败，请检查微信好友权限后刷新';render()
  }
  try{
    wx.getFriendCloudStorage({keyList:[scoreKey],fail,success:res=>{
      if(id!==generation)return
      const entries:Row[]=[]
      for(const player of res.data??[]){
        const item=player?.KVDataList?.find(entry=>entry.key===scoreKey)
        const value=item&&readTotals(item.value)
        if(!value)continue
        const alias=String(player.nickname||'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim()
        entries.push({...value,name:[...alias].slice(0,12).join('')||'微信球友'})
      }
      list=entries.sort((a,b)=>b.wins-a.wins||a.games-b.games)
      status=list.length?'':'还没有好友上榜，邀微信好友打一局吧'
      render()
    }})
  }catch{fail()}
}

wx.onMessage(({action,delta})=>{
  if(action==='show')load()
  if(action==='page'&&visible&&(delta===1||delta===-1)){page+=delta;render()}
  if(action==='hide'){generation++;visible=false;list=[];render()}
})
