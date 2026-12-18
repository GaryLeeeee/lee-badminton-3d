/// <reference types="minigame-api-typings" />
import type { SocialBoard } from '../../src/touch/host'
import type { WinTotals } from '../../src/game/records'
import { boardWidth,boardHeight,scoreKey } from './score'

const scope='scope.WxFriendInteraction'
function permission(settings:boolean){
  return new Promise<boolean>((resolve,reject)=>{
    if(settings){
      wx.openSetting({success:r=>resolve(!!r.authSetting[scope]),fail:reject})
      return
    }
    const ask=()=>wx.authorize({scope,success:()=>resolve(true),fail:()=>resolve(false)})
    if(typeof wx.requirePrivacyAuthorize==='function')wx.requirePrivacyAuthorize({success:ask,fail:()=>resolve(false)})
    else ask()
  })
}
function write(score?:WinTotals){
  return new Promise<void>((resolve,reject)=>{
    const done={success:()=>resolve(),fail:reject}
    if(score?.games){
      const value=JSON.stringify({games:score.games,wins:score.wins})
      wx.setUserCloudStorage({...done,KVDataList:[{key:scoreKey,value}]})
    }else wx.removeUserCloudStorage({...done,keyList:[scoreKey]})
  })
}

export function wechatBoard():SocialBoard|undefined{
  if(!wx.getOpenDataContext||!wx.authorize||!wx.setUserCloudStorage||!wx.removeUserCloudStorage)return
  let context:WechatMinigame.OpenDataContext|undefined
  let tail=Promise.resolve()
  return {
    authorize:permission,
    sync(score){
      // Don't let a slow write finish after a later opt-out.
      const request=tail.then(()=>write(score))
      tail=request.catch(()=>{})
      return request
    },
    show(){
      if(!context){
        context=wx.getOpenDataContext()
        context.canvas.width=boardWidth*2
        context.canvas.height=boardHeight*2
      }
      context.postMessage({action:'show'})
      return context.canvas as unknown as HTMLCanvasElement
    },
    page(delta){context?.postMessage({action:'page',delta})},
    hide(){context?.postMessage({action:'hide'})}
  }
}
