import { mountTouch } from './app'
import { nicknameHint } from '../game/nickname'
import type { GameEvents, TouchHost, TouchPhase } from './host'

const screen = document.querySelector('canvas')!
// Give each local preview tab a separate test identity. Cloud servers reject
// all query strings and only accept the trusted gateway's identity.
let previewId=''
function previewPath() {
  if(previewId)return '/play?preview='+previewId
  try {
    previewId=sessionStorage.getItem('feather-preview')||''
    if(!/^[a-f0-9]{32}$/.test(previewId)){
      previewId=crypto.randomUUID().replace(/-/g,'')
      sessionStorage.setItem('feather-preview',previewId)
    }
  } catch { return '/play' }
  return '/play?preview='+previewId
}
function listen(events: GameEvents) {
  const handler = (kind: TouchPhase) => (e: PointerEvent) => {
    if (kind === 'start') screen.setPointerCapture(e.pointerId)
    if (kind === 'move' && !screen.hasPointerCapture(e.pointerId)) return
    e.preventDefault()
    events.touch(kind, [{id:e.pointerId,x:e.clientX,y:e.clientY}])
  }
  const start=handler('start'), move=handler('move'), end=handler('end'), cancel=handler('cancel')
  // Two local tabs share one screen. Keep the other seat while switching tabs.
  const visible=()=>events.visibility(!document.hidden,true)
  screen.addEventListener('pointerdown',start); screen.addEventListener('pointermove',move)
  screen.addEventListener('pointerup',end); screen.addEventListener('pointercancel',cancel)
  window.addEventListener('blur',events.interrupt); window.addEventListener('resize',events.resize)
  window.addEventListener('focus',events.audioResume)
  document.addEventListener('visibilitychange',visible)
  return () => {
    screen.removeEventListener('pointerdown',start); screen.removeEventListener('pointermove',move)
    screen.removeEventListener('pointerup',end); screen.removeEventListener('pointercancel',cancel)
    window.removeEventListener('blur',events.interrupt); window.removeEventListener('resize',events.resize)
    window.removeEventListener('focus',events.audioResume)
    document.removeEventListener('visibilitychange',visible)
  }
}
const host: TouchHost = {
  editNickname:async (current,title='好友房昵称 · 同房可见')=>window.prompt(title+'\n'+nicknameHint,current)??undefined,
  // Only the loopback preview serves the touch client with a room endpoint.
  rooms: location.protocol==='http:' && location.hostname==='127.0.0.1' ? {
    connect(events) {
      const socket = new WebSocket('ws://'+location.host+previewPath())
      socket.onmessage = e => events.message(e.data)
      socket.onclose = socket.onerror = events.closed
      return {send:data=>socket.send(data), close:()=>socket.close()}
    }
  } : undefined,
  screen: () => {
    const style=getComputedStyle(document.body)
    return {width:innerWidth,height:innerHeight,pixelRatio:devicePixelRatio,
      safeArea:{left:parseFloat(style.paddingLeft),top:parseFloat(style.paddingTop),
        right:innerWidth-parseFloat(style.paddingRight),bottom:innerHeight-parseFloat(style.paddingBottom)}}
  },
  createCanvas: visible => visible ? screen : document.createElement('canvas'),
  read: key => JSON.parse(localStorage.getItem(key) || 'null'),
  save: (key,prefs) => localStorage.setItem(key,JSON.stringify(prefs)),
  audio: () => new AudioContext(),
  frame: fn => requestAnimationFrame(fn), cancelFrame: id => cancelAnimationFrame(id),
  listen,
  report: message => { document.querySelector('output')!.textContent=message }
}
try { mountTouch(host) } catch(e) {
  console.error(e)
  host.report('请开启图形加速，使用支持 WebGL 2 的浏览器。')
}
