// Run the exact game bundle with a minimal wx surface and a real GPU context.
// This is a repeatable adapter check, not a substitute for device testing.
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { chromium } from 'playwright-core'

const output = 'test-results/touch'
mkdirSync(output, { recursive: true })
const config = JSON.parse(readFileSync('wechat/project.config.example.json','utf8'))
assert.equal(config.appid,'')
assert.equal(config.compileType,'game')
assert.equal(config.miniprogramRoot,'game/')
assert.equal(JSON.parse(readFileSync('wechat/game/game.json','utf8')).deviceOrientation,'landscape')
const bundle = readFileSync('wechat/game/game.js','utf8')
assert.ok(!/\b(?:eval|new Function)\s*\(/.test(bundle))
assert.ok(!bundle.includes('touristappid'))
// A headless browser still provides fetch globals even when its DOM is
// shadowed. Verify that module initializers can reach wx in a JS-only realm.
let reachedCanvas = false
runInNewContext(bundle, {
  wx: {
    createCanvas() { reachedCanvas = true; throw new Error('End of bootstrap check') },
    showModal() {}
  }
}, {filename:'game.js', timeout:5000})
assert.ok(reachedCanvas,'WeChat entry must reach canvas creation without browser globals')
const browser = await chromium.launch({
  channel:'chrome', headless:true,
  args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']
})
const errors = []
async function pageFor(width,height) {
  const p = await browser.newPage({viewport:{width,height},deviceScaleFactor:1.5,isMobile:true,hasTouch:true})
  p.setDefaultTimeout(15000)
  p.on('pageerror', error => errors.push(String(error)))
  p.on('console', message => { if(message.type()==='error') errors.push(message.text()) })
  return p
}
const capture = (p,name) => p.screenshot({path:output+'/'+name+'.png'})
async function testWx() {
  const p = await pageFor(844,390)
  await p.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;background:#132649}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>')
  await p.evaluate(() => {
    const calls = {}, data = {}, problems = []
    let visible = true, clock = 1000, frame, position = {}, labels = [], touches = new Map()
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
      showModal:msg=>problems.push(msg.content)
    }
    for (const name of ['TouchStart','TouchMove','TouchEnd','TouchCancel','WindowResize','Show','Hide','AudioInterruptionBegin']) {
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
      step,tap,event,choose,fire:name=>calls[name](),screen,
      status:()=>({labels,problems,data,scheduled:!!frame})
    }
  })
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
  const status = () => p.evaluate(()=>globalThis.probe.status())
  const check = async (...expected) => {
    const s=await status()
    assert.deepEqual(s.problems,[])
    for (const word of expected) assert.ok(s.labels.includes(word),word+' missing, got '+s.labels.join(' / '))
  }
  await check('开始比赛','对战设置','单打','双打','蔚蓝海岸')
  await capture(p,'wx-home')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('双打');g.choose('对战设置');g.choose('5 分')
  })
  await check('队友  晴川','对手  小柚','对手  小满','高手')
  await capture(p,'wx-lineup')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('高手');g.choose('开始比赛')
  })
  assert.equal((await status()).data['badminton.touch.v1'].bots[3],3)
  await check('双打 · 5 分','发球','短发','点击右侧「发球」')
  await capture(p,'wx-serve')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.event('Start',[44,724,308],[0,166,300])
    g.step()
    g.event('End',[44,724,308])
    for(let i=0;i<5;i++)g.step(100)
    g.event('Move',[0,100,300]);g.step()
    g.event('Cancel',[0,100,300]);g.step()
  })
  await check('击球','杀球','高远','吊球')
  assert.ok((await status()).labels.some(x=>x.endsWith(' km/h')))
  await capture(p,'wx-rally')
  await p.evaluate(()=>globalThis.probe.fire('Hide'))
  assert.equal((await status()).scheduled,false)
  await p.evaluate(()=>{const g=globalThis.probe;g.fire('Show');g.step()})
  await check('比赛暂停','继续比赛')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('辅助跑位');g.choose('比赛镜头');g.choose('操作指南')
  })
  await check('知道了')
  await capture(p,'wx-guide')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('知道了');g.choose('继续比赛')
    g.tap(668,32)
  })
  await check('比赛暂停')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('结束本局，返回首页');g.choose('返回首页');g.choose('单打');g.choose('开始比赛')
  })
  await check('单打 · 5 分','发球')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('短发')
    for(let i=0;i<6;i++)g.step(100)
  })
  await check('击球')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.fire('AudioInterruptionBegin');g.step()
    g.choose('继续比赛')
    g.screen.windowHeight=844;g.screen.windowWidth=390;g.screen.safeArea=undefined
    g.fire('WindowResize');g.step()
  })
  await check('请横屏游玩')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.screen.windowHeight=390;g.screen.windowWidth=844
    g.fire('WindowResize');g.step()
  })
  await check('继续比赛')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('辅助跑位');g.choose('继续比赛')
  })
  // Finish a 5-point game by letting the opponent play. Drive the real
  // visible serve button whenever it is our turn, with no access to Match.
  let finished = false
  for (let i=0; i<60 && !finished; i++) {
    finished = await p.evaluate(()=>{
      const g=globalThis.probe
      for(let j=0;j<16;j++) {
        const labels=g.status().labels
        if (labels.includes('本局结算')) return true
        if (labels.includes('点击右侧「发球」')) g.tap(768,326)
        g.step(120)
      }
      return false
    })
  }
  assert.ok(finished,'5-point game should reach results')
  await check('本局结算','最长回合','再来一局')
  await capture(p,'wx-result')
  await p.evaluate(()=>globalThis.probe.choose('再来一局'))
  await check('点击右侧「发球」','00:00','单打 · 5 分')
  console.log('WeChat bundle: no DOM, safe area, lineup, multi-touch, serve, controls, pause, resize, full match and replay OK')
  await p.close()
}

async function browserPreview() {
  const p=await pageFor(740,360)
  await p.goto(pathToFileURL('dist/touch.html').href)
  const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(150)}
  await tap(246,174)
  const prefs=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('badminton.touch.v1')||'{}'))
  assert.equal((await prefs()).rules.doubles,true)
  await p.reload()
  await tap(620,325)
  assert.equal((await prefs()).rules.venue,1)
  await capture(p,'touch-sunset')
  await tap(171,240);await tap(672,300)
  await p.waitForTimeout(610)
  await capture(p,'touch-match')
  assert.equal(await p.locator('output').innerText(),'')
  await p.close()
  console.log('Browser touch preview: live pointer events and persisted settings OK')
}
try {
  await testWx()
  await browserPreview()
  assert.deepEqual(errors,[])
} finally {
  if(errors.length)console.error(errors)
  await browser.close()
}
