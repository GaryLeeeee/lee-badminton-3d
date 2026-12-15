/// <reference types="minigame-api-typings" />
import { mountTouch } from '../../src/touch/app'
import { wechatRooms } from './cloud'
import type { Contact, GameEvents, Screen, TouchHost, TouchPhase } from '../../src/touch/host'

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
  if (!visible || 'addEventListener' in target) return target as unknown as HTMLCanvasElement
  return {
    get width(){ return target.width }, set width(n: number){ target.width=n },
    get height(){ return target.height }, set height(n: number){ target.height=n },
    getContext: target.getContext.bind(target),
    addEventListener(){}, removeEventListener(){}
  } as unknown as HTMLCanvasElement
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
  const show = () => events.visibility(true), hide = () => events.visibility(false)
  wx.onTouchStart(start); wx.onTouchMove(move); wx.onTouchEnd(end); wx.onTouchCancel(cancel)
  wx.onShow(show); wx.onHide(hide)
  wx.onWindowResize(events.resize)
  wx.onAudioInterruptionBegin?.(events.interrupt)
  return () => {
    wx.offTouchStart(start); wx.offTouchMove(move); wx.offTouchEnd(end); wx.offTouchCancel(cancel)
    wx.offShow(show); wx.offHide(hide)
    wx.offWindowResize(events.resize)
    wx.offAudioInterruptionBegin?.(events.interrupt)
  }
}

const host: TouchHost = {
  rooms: wechatRooms(),
  screen: metrics, createCanvas: canvas,
  read: key => wx.getStorageSync(key),
  save: (key,value) => wx.setStorageSync(key,value),
  audio: () => wx.createWebAudioContext?.() as unknown as AudioContext | undefined,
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
