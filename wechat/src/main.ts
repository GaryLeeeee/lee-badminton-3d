/// <reference types="minigame-api-typings" />
import { mountTouch } from '../../src/touch/app'
import { nicknameHint } from '../../src/game/nickname'
import { wechatRooms } from './cloud'
import { wechatBoard } from './social'
import type { Contact, GameEvents, Screen, ShareCard, Surface, TouchHost, TouchPhase } from '../../src/touch/host'

const shareOptions=(card:ShareCard)=>({...card,imageUrl:'share.png'})

function metrics(): Screen {
  const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync()
  let menu
  try { menu = wx.getMenuButtonBoundingClientRect() } catch { /* Older base library. */ }
  const right = info.safeArea?.right || info.windowWidth
  return {
    width: info.windowWidth, height: info.windowHeight, pixelRatio: info.pixelRatio || 1,
    safeArea: info.safeArea,
    menu: menu?.left ? menu : { left: right - 100, right, top: 0, bottom: 44 }
  }
}

function canvas(visible: boolean) {
  const target = wx.createCanvas()
  // Keep the actual native canvas for texture uploads. Only the display
  // needs the two DOM event hooks used by Three's WebGLRenderer.
  const display=target as unknown as Surface
  if (!visible || (typeof display.addEventListener==='function'&&typeof display.removeEventListener==='function')) return display
  // Native canvases without browser events still expose isContextLost.
  // Notify Three's own recovery listeners first, then the game.
  const handlers=new Map<string,Set<EventListener>>()
  let lost=false
  return {
    get width(){ return target.width }, set width(n: number){ target.width=n },
    get height(){ return target.height }, set height(n: number){ target.height=n },
    getContext: target.getContext.bind(target),
    addEventListener(name:string,fn:EventListener){
      if(!handlers.has(name))handlers.set(name,new Set())
      handlers.get(name)!.add(fn)
    },
    removeEventListener(name:string,fn:EventListener){handlers.get(name)?.delete(fn)},
    pollContext(gl:WebGLRenderingContext){
      const next=!!gl.isContextLost?.()
      if(lost===next)return
      lost=next
      const type=lost?'webglcontextlost':'webglcontextrestored'
      handlers.get(type)?.forEach(fn=>fn({type,preventDefault(){}} as Event))
    }
  } as unknown as Surface
}

function listen(events: GameEvents) {
  const forward = (phase: TouchPhase) => (e: WechatMinigame.OnTouchStartListenerResult) => {
    const contacts: Contact[] = []
    for (const point of e.changedTouches) contacts.push({
      id: point.identifier, x: point.clientX ?? point.pageX, y: point.clientY ?? point.pageY
    })
    events.touch(phase, contacts)
  }
  const start = forward('start'), move = forward('move'), end = forward('end'), cancel = forward('cancel')
  const show = (args?:WechatMinigame.OnShowListenerResult) => {
    events.visibility(true)
    wx.getNetworkType?.({success:({networkType})=>events.network(networkType!=='none',networkType)})
    events.invite(args?.query)
  }
  const hide = () => events.visibility(false)
  const share=()=>shareOptions(events.card())
  wx.onShareAppMessage?.(share)
  wx.showShareMenu?.({withShareTicket:false})
  const network=(event:WechatMinigame.OnNetworkStatusChangeListenerResult|WechatMinigame.GeneralCallbackResult)=>{
    if('isConnected' in event)events.network(event.isConnected,event.networkType)
  }
  wx.onNetworkStatusChange?.(network)
  wx.onTouchStart(start); wx.onTouchMove(move); wx.onTouchEnd(end); wx.onTouchCancel(cancel)
  wx.onShow(show); wx.onHide(hide)
  wx.onWindowResize(events.resize)
  wx.onAudioInterruptionBegin?.(events.interrupt)
  wx.onAudioInterruptionEnd?.(events.audioResume)
  wx.onMemoryWarning?.(events.memoryWarning)
  wx.getDeviceBenchmarkInfo?.({success:({modelLevel})=>events.deviceLevel(modelLevel)})
  return () => {
    wx.offTouchStart(start); wx.offTouchMove(move); wx.offTouchEnd(end); wx.offTouchCancel(cancel)
    wx.offShow(show); wx.offHide(hide)
    wx.offShareAppMessage?.(share)
    wx.offNetworkStatusChange?.(network)
    wx.offWindowResize(events.resize)
    wx.offAudioInterruptionBegin?.(events.interrupt)
    wx.offAudioInterruptionEnd?.(events.audioResume)
    wx.offMemoryWarning?.(events.memoryWarning)
  }
}

const recoveryKey='feather-room-v1'
const host: TouchHost = {
  rooms: wechatRooms(),
  social: wechatBoard(),
  editNickname:(current,title='好友房昵称 · 同房可见')=>new Promise((resolve,reject)=>{
    wx.showModal({
      title,editable:true,content:current,placeholderText:nicknameHint,
      confirmText:'保存',cancelText:'取消',
      success:result=>{
        if(!result.confirm)resolve(undefined)
        else if(typeof result.content==='string')resolve(result.content)
        else reject()
      },
      fail:reject
    })
  }),
  share:typeof wx.shareAppMessage==='function' ? card=>wx.shareAppMessage(shareOptions(card)) : undefined,
  launch:()=>wx.getLaunchOptionsSync?.()?.query,
  recovery:{
    read:()=>wx.getStorageSync(recoveryKey),
    write:value=>value?wx.setStorageSync(recoveryKey,value):wx.removeStorageSync?.(recoveryKey)
  },
  screen: metrics, createCanvas: canvas,
  read: key => wx.getStorageSync(key),
  save: (key,value) => wx.setStorageSync(key,value),
  audio: () => wx.createWebAudioContext?.() as unknown as AudioContext | undefined,
  setFrameRate(fps) {
    if(typeof wx.setPreferredFramesPerSecond!=='function')return false
    wx.setPreferredFramesPerSecond(fps)
    return true
  },
  frame: fn => requestAnimationFrame(fn),
  cancelFrame: id => cancelAnimationFrame(id),
  listen,
  report: message => { wx.showModal({title:'飞羽对决', content:message, showCancel:false}) }
}
try {
  mountTouch(host)
} catch (e) {
  console.error(e)
  host.report('3D 球场未能启动。请在支持 WebGL 2 的设备上打开，或更新微信后重试。')
}
