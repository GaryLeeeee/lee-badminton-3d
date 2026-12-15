import { mountTouch } from './app'
import type { GameEvents, TouchHost, TouchPhase } from './host'

const screen = document.querySelector('canvas')!
function listen(events: GameEvents) {
  const handler = (kind: TouchPhase) => (e: PointerEvent) => {
    if (kind === 'start') screen.setPointerCapture(e.pointerId)
    if (kind === 'move' && !screen.hasPointerCapture(e.pointerId)) return
    e.preventDefault()
    events.touch(kind, [{id:e.pointerId,x:e.clientX,y:e.clientY}])
  }
  const start=handler('start'), move=handler('move'), end=handler('end'), cancel=handler('cancel')
  const visible=()=>events.visibility(!document.hidden)
  screen.addEventListener('pointerdown',start); screen.addEventListener('pointermove',move)
  screen.addEventListener('pointerup',end); screen.addEventListener('pointercancel',cancel)
  window.addEventListener('blur',events.interrupt); window.addEventListener('resize',events.resize)
  document.addEventListener('visibilitychange',visible)
  return () => {
    screen.removeEventListener('pointerdown',start); screen.removeEventListener('pointermove',move)
    screen.removeEventListener('pointerup',end); screen.removeEventListener('pointercancel',cancel)
    window.removeEventListener('blur',events.interrupt); window.removeEventListener('resize',events.resize)
    document.removeEventListener('visibilitychange',visible)
  }
}
const host: TouchHost = {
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
