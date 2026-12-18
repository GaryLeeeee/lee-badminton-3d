import { bootWx } from './wx-test-host.mjs'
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
assert.equal(JSON.parse(readFileSync('wechat/game/game.json','utf8')).openDataContext,'open-data')
assert.ok(readFileSync('wechat/game/open-data/index.js','utf8').includes('getFriendCloudStorage'))
const card=readFileSync('wechat/game/share.png')
assert.equal(card.readUInt32BE(16)*4,card.readUInt32BE(20)*5)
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
  await bootWx(p,bundle)
  const status = () => p.evaluate(()=>globalThis.probe.status())
  const check = async (...expected) => {
    const s=await status()
    assert.deepEqual(s.problems,[])
    for (const word of expected) assert.ok(s.labels.includes(word),word+' missing, got '+s.labels.join(' / '))
  }
  await check('开始比赛','对战设置','单打','双打','蔚蓝海岸','战绩')
  await capture(p,'wx-home')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('双打');g.choose('对战设置');g.choose('5 分')
  })
  await check('队友  晴川','对手  小柚','对手  小满','高手','真实挥拍')
  await capture(p,'wx-lineup')
  await p.evaluate(()=>globalThis.probe.choose('击球音效'))
  await check('经典音效')
  assert.equal((await status()).data['badminton.touch.v1'].realHits,false)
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
  await check('比赛暂停','继续比赛','经典音效')
  await p.evaluate(()=>globalThis.probe.choose('经典音效'))
  await check('真实挥拍')
  assert.equal((await status()).data['badminton.touch.v1'].realHits,true)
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
    g.fire('AudioInterruptionBegin');g.step();g.fire('AudioInterruptionEnd')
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
  await check('本局结算','最长回合','再来一局','本机已记录','查看战绩')
  await capture(p,'wx-result')
  const choose=(...labels)=>p.evaluate(labels=>labels.forEach(l=>globalThis.probe.choose(l)),labels)
  await choose('查看战绩')
  await check('近 1 场','仅本机','个人杀球','最快球速')
  assert.equal((await status()).data['feather-practice-v1'].length,1)
  await capture(p,'wx-practice')
  await choose('查看记录','机器人练习')
  await check('个人最快','个人击球','我方')
  await capture(p,'wx-practice-detail')
  await choose('返回','记录管理','清空练习记录','取消')
  assert.equal((await status()).data['feather-practice-v1'].length,1)
  await choose('清空练习记录','确认清空')
  await check('本机练习记录已清空')
  assert.equal((await status()).data['feather-practice-v1'].length,0)
  await p.evaluate(()=>globalThis.probe.tap(668,37))
  await check('本局结算','再来一局')
  await p.evaluate(()=>globalThis.probe.choose('再来一局'))
  await check('点击右侧「发球」','00:00','单打 · 5 分')
  console.log('WeChat bundle: no DOM, safe area, lineup, multi-touch, serve, controls, pause, resize, full match and replay OK')
  await p.close()
}

async function touchSettings() {
  const p=await pageFor(844,390)
  await bootWx(p,bundle,page=>page.evaluate(()=>{
    globalThis.hostArgs[0].getDeviceBenchmarkInfo=({success})=>success({modelLevel:3})
    // The native bridge has no DOM listeners. The browser test has to allow
    // the underlying GPU to restore while the game observes the GL state.
    document.querySelector('canvas').addEventListener('webglcontextlost',e=>e.preventDefault())
  }))
  const check=async (...words)=>{
    const {labels,problems}=await p.evaluate(()=>globalThis.probe.status())
    assert.deepEqual(problems,[])
    for(const word of words)assert.ok(labels.includes(word),word+' missing from '+labels.join(','))
  }
  const choose=(...words)=>p.evaluate(words=>words.forEach(w=>globalThis.probe.choose(w)),words)
  const pixels=()=>p.evaluate(()=>document.querySelector('canvas').width)
  const low=await pixels()
  await choose('对战设置','操作设置','左手','大','清晰','已关闭')
  await check('已开启','大','左手','清晰')
  assert.ok(await pixels()>low)
  await capture(p,'wx-controls')
  await choose('完成','开始比赛')
  await check('点击左侧「发球」','拖动摇杆移动，松开自动追球')
  await capture(p,'wx-left')
  await choose('发球')
  await p.evaluate(()=>{for(let i=0;i<5;i++)globalThis.probe.step(100)})
  const state=await p.evaluate(()=>globalThis.probe.status())
  assert.deepEqual(state.haptics,['light','light'])
  assert.equal(state.data['badminton.touch.v1'].leftHanded,true)
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.fire('MemoryWarning');g.step()
  })
  assert.equal(await pixels(),low)
  await p.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    globalThis.loss=gl.getExtension('WEBGL_lose_context')
    globalThis.loss.loseContext()
  })
  await p.waitForFunction(()=>document.querySelector('canvas').getContext('webgl2').isContextLost())
  await p.evaluate(()=>globalThis.probe.step())
  await p.evaluate(()=>globalThis.loss.restoreContext())
  await p.waitForFunction(()=>!document.querySelector('canvas').getContext('webgl2').isContextLost())
  await p.evaluate(()=>globalThis.probe.step())
  await check('继续比赛','比赛暂停')
  await choose('继续比赛')
  await check('击球','冲刺')
  await capture(p,'wx-restored')
  for(const [width,height,name] of [[718,340,'compact'],[1024,768,'tablet'],[900,820,'fold']]){
    await p.setViewportSize({width,height})
    await p.evaluate(({width,height})=>{
      const g=globalThis.probe
      Object.assign(g.screen,{windowWidth:width,windowHeight:height,safeArea:{left:30,right:width-23,top:8,bottom:height-19}})
      globalThis.hostArgs[0].getMenuButtonBoundingClientRect=()=>({left:width-152,right:width-22,top:5,bottom:38})
      g.fire('WindowResize');g.step()
    },{width,height})
    await check('击球','杀球','冲刺')
    await capture(p,'wx-'+name)
  }
  await p.close()
  console.log('Touch options: mirrored controls, haptics, graphics, GPU loss and recovery, notch, tablet and foldable OK')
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
  await touchSettings()
  await browserPreview()
  assert.deepEqual(errors,[])
} finally {
  if(errors.length)console.error(errors)
  await browser.close()
}
