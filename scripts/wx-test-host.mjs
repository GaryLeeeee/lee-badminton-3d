// Drive the normal mini game entry through a minimal canvas, touch and lifecycle surface.
export async function bootWx(p,bundle,beforeBoot) {
  await p.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;background:#132649}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>')
  await p.evaluate(() => {
    const calls = {}, data = {}, problems = [], shares=[], frameRates=[]
    let visible = true, clock = Date.now(), frame, position = {}, labels = [], touches = new Map()
    const screen = {
      windowWidth:844,windowHeight:390,pixelRatio:2.5,
      safeArea:{left:47,right:797,top:0,bottom:369}
    }
    function canvas() {
      if (visible) {
        visible=false
        const view = document.querySelector('canvas')
        return {
          get width(){return view.width},set width(v){view.width=v},
          get height(){return view.height},set height(v){view.height=v},
          getContext(name,opts) {
            return view.getContext(name,{...opts,preserveDrawingBuffer:true})
          }
        }
      }
      const layer = document.createElement('canvas')
      const c = layer.getContext('2d')
      // Some native 2D contexts only implement the basic path API.
      c.ellipse = c.setLineDash = undefined
      const clear = c.clearRect.bind(c), text = c.fillText.bind(c)
      c.clearRect=(...args)=>{labels=[]; position={}; clear(...args)}
      c.fillText=(str,x,y,...args)=>{
        const m=c.getTransform()
        labels.push(str)
        position[str]=[(m.a*x+m.c*y+m.e)*screen.windowWidth/layer.width,(m.b*x+m.d*y+m.f)*screen.windowHeight/layer.height]
        text(str,x,y,...args)
      }
      return layer
    }
    const wx = {
      createCanvas:canvas,getWindowInfo:()=>screen,
      getMenuButtonBoundingClientRect:()=>({left:703,right:785,top:6,bottom:38}),
      getStorageSync:key=>data[key],setStorageSync:(key,value)=>data[key]=structuredClone(value),
      removeStorageSync:key=>delete data[key],
      shareAppMessage:card=>shares.push(card),
      vibrateShort:()=>problems.push('Unexpected vibration'),
      setPreferredFramesPerSecond:fps=>frameRates.push(fps),
      showModal:msg=>problems.push(msg.content)
    }
    for (const name of ['TouchStart','TouchMove','TouchEnd','TouchCancel','WindowResize','Show','Hide','AudioInterruptionBegin',
      'AudioInterruptionEnd','NetworkStatusChange','ShareAppMessage','MemoryWarning']) {
      wx['on'+name]=cb=>calls[name]=cb
      wx['off'+name]=()=>delete calls[name]
    }
    function step(ms=40) {
      if (!frame) throw Error('No next frame. '+problems.join(','))
      clock+=ms
      const fn=frame;frame=undefined;fn(clock)
    }
    function event(phase, ...pts) {
      const changedTouches=pts.map(([identifier,clientX,clientY])=>({identifier,clientX,clientY}))
      for (const t of changedTouches) {
        if (phase==='End'||phase==='Cancel') touches.delete(t.identifier)
        else touches.set(t.identifier,t)
      }
      calls['Touch'+phase]({changedTouches,touches:Array.from(touches.values()),timeStamp:clock})
    }
    function tap(x,y) { event('Start',[44,x,y]);event('End',[44,x,y]);step() }
    function choose(name) {
      if (!position[name]) throw Error('Missing '+name+' in '+labels.join(','))
      tap(...position[name])
    }
    class ManualDate extends Date {static now(){return clock}}
    globalThis.hostArgs=[wx, f=>{frame=f;return 1}, ()=>{frame=undefined},ManualDate]
    globalThis.probe={
      step,tap,event,choose,fire:(name,payload)=>calls[name](payload),screen,
      advanceTo:time=>{clock=Math.max(time,clock)},
      status:()=>({labels,problems,data,shares,frameRates,scheduled:!!frame})
    }
  })
  if (beforeBoot) await beforeBoot(p)
  // Shadow the browser APIs available to the renderer in Chrome but absent
  // from a bare mini game. Keep the test driver's own browser realm intact.
  const unavailable = [
    'window','document','navigator','self','globalThis','OffscreenCanvas','Image',
    'HTMLCanvasElement','HTMLVideoElement','HTMLImageElement','ImageBitmap','VideoFrame',
    'AudioContext','performance','fetch','XMLHttpRequest','AbortController','AbortSignal',
    'WebGLRenderingContext','WebGL2RenderingContext'
  ]
  await p.addScriptTag({content:
    '(function(wx,requestAnimationFrame,cancelAnimationFrame,Date,'+unavailable.join(',')+'){\n'+bundle+'\n})(...globalThis.hostArgs)'})
}
