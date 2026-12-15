/// <reference types="minigame-api-typings" />
import type { Connector } from '../../src/online/client'

declare const __WX_CLOUD__: {env:string; service:string}

export function wechatRooms(): Connector | undefined {
  const {env,service}=__WX_CLOUD__
  if (!env || !wx.cloud || typeof wx.cloud.connectContainer !== 'function') return
  let initialized=false
  return {
    connect(events) {
      if (!initialized) {
        wx.cloud.init({env,traceUser:false})
        initialized=true
      }
      let socket:WechatMinigame.SocketTask|undefined
      let closed=false
      const failed=()=>{ if(!closed) events.closed() }
      wx.cloud.connectContainer({config:{env},service,path:'/play'}).then(({socketTask})=>{
        if (closed) { socketTask.close({code:1000}); return }
        socket=socketTask
        socket.onMessage(({data})=>{ if(!closed && typeof data==='string')events.message(data) })
        socket.onError(failed)
        socket.onClose(failed)
      }).catch(failed)
      return {
        send(data) { socket?.send({data, fail:failed}) },
        close() { closed=true; socket?.close({code:1000}) }
      }
    }
  }
}
