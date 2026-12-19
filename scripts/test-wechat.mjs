import { bootWx } from './wx-test-host.mjs'
import { testOutfit } from './test-outfit.mjs'
import { testTraining } from './test-training.mjs'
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
assert.doesNotMatch(bundle,/vibrateShort|击球振动|击球震动|冲刺/)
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
  const p = await pageFor(390,844)
  await bootWx(p,bundle,page=>page.evaluate(()=>{
    const g=globalThis.probe
    Object.assign(g.screen,{windowWidth:390,windowHeight:844,safeArea:undefined})
  }))
  const status = () => p.evaluate(()=>globalThis.probe.status())
  const check = async (...expected) => {
    const s=await status()
    assert.deepEqual(s.problems,[])
    for (const word of expected) assert.ok(s.labels.includes(word),word+' missing, got '+s.labels.join(' / '))
  }
  assert.deepEqual((await status()).frameRates,[60])
  await check('请横屏游玩')
  assert.equal((await status()).data['feather-announcement-v1'],undefined)
  await p.setViewportSize({width:844,height:390})
  await p.evaluate(()=>{
    const g=globalThis.probe
    Object.assign(g.screen,{windowWidth:844,windowHeight:390,safeArea:{left:47,right:797,top:0,bottom:369}})
    g.fire('WindowResize');g.step()
  })
  const first=await status(), version=first.data['feather-announcement-v1']
  assert.match(version,/^\d+\.\d+\.\d+$/)
  await check('更新公告','V'+version,'知道了')
  assert.equal(version,'0.8.0')
  await check('我的球员与个性装扮','自由搭配','试穿预览','联机亮相')
  assert.ok(!first.labels.some(label=>/较新版本|更早版本|历史版本|^\s*\d+\s*\/\s*\d+\s*$/.test(label)))
  await capture(p,'wx-announcement')
  await p.evaluate(()=>{const g=globalThis.probe;g.tap(220,310);g.tap(620,310)})
  assert.deepEqual((await status()).labels,first.labels,'no history navigation on either side of the button')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('知道了');g.fire('Hide');g.fire('Show');g.step()
    g.choose('公告')
  })
  assert.deepEqual((await status()).labels,first.labels)
  await p.evaluate(()=>globalThis.probe.choose('知道了'))
  await check('开始比赛','对战设置','单打','双打','蔚蓝海岸','战绩','公告')
  assert.deepEqual((await status()).frameRates,[60,60])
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
  await check('知道了','时机','瞄准','跳杀','假吊','扑救')
  await capture(p,'wx-guide')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.choose('知道了');g.choose('继续比赛')
    g.tap(668,32)
  })
  await check('杀球','高远')
  await p.evaluate(()=>globalThis.probe.tap(230,31))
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
  return version
}

async function touchSettings(version) {
  const p=await pageFor(844,390)
  await bootWx(p,bundle,page=>page.evaluate(version=>{
    globalThis.hostArgs[0].setStorageSync('feather-announcement-v1',version)
    globalThis.hostArgs[0].setStorageSync('badminton.touch.v1',{haptics:true,frameRate:30})
    globalThis.hostArgs[0].getDeviceBenchmarkInfo=({success})=>success({modelLevel:3})
    // The native bridge has no DOM listeners. The browser test has to allow
    // the underlying GPU to restore while the game observes the GL state.
    document.querySelector('canvas').addEventListener('webglcontextlost',e=>e.preventDefault())
  },version))
  const check=async (...words)=>{
    const {labels,problems}=await p.evaluate(()=>globalThis.probe.status())
    assert.deepEqual(problems,[])
    for(const word of words)assert.ok(labels.includes(word),word+' missing from '+labels.join(','))
  }
  const choose=(...words)=>p.evaluate(words=>words.forEach(w=>globalThis.probe.choose(w)),words)
  const pixels=()=>p.evaluate(()=>document.querySelector('canvas').width)
  const low=await pixels()
  await choose('对战设置','操作设置','左手','大','清晰','45 帧')
  await check('比赛帧率','30 帧','45 帧','60 帧','大','左手','清晰')
  assert.ok(await pixels()>low)
  await capture(p,'wx-controls')
  await choose('完成','开始比赛')
  await check('点击左侧「发球」','拖动摇杆移动，松开自动追球')
  await capture(p,'wx-left')
  await p.evaluate(()=>{
    const g=globalThis.probe, gl=document.querySelector('canvas').getContext('webgl2')
    const clear=gl.clear
    let draws=0
    gl.clear=function(...args){draws++;return clear.apply(this,args)}
    // The host has already limited callbacks to 45 FPS. Uneven callbacks
    // should still render once each, even when some arrive a little early.
    for(const ms of [17,27,20,24,19,26])g.step(ms)
    gl.clear=clear
    if(draws!==6)throw Error('Double throttling: '+draws+' of 6 callbacks rendered')
  })
  await choose('发球')
  await p.evaluate(()=>{for(let i=0;i<5;i++)globalThis.probe.step(100)})
  const state=await p.evaluate(()=>globalThis.probe.status())
  assert.deepEqual(state.frameRates,[30,45])
  assert.equal(state.data['badminton.touch.v1'].frameRate,45)
  assert.ok(!('haptics' in state.data['badminton.touch.v1']))
  assert.deepEqual(state.problems,[])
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
  await check('击球','高远')
  await capture(p,'wx-restored')
  for(const [width,height,name] of [[718,340,'compact'],[1024,768,'tablet'],[900,820,'fold']]){
    await p.setViewportSize({width,height})
    await p.evaluate(({width,height})=>{
      const g=globalThis.probe
      Object.assign(g.screen,{windowWidth:width,windowHeight:height,safeArea:{left:30,right:width-23,top:8,bottom:height-19}})
      globalThis.hostArgs[0].getMenuButtonBoundingClientRect=()=>({left:width-152,right:width-22,top:5,bottom:38})
      g.fire('WindowResize');g.step()
    },{width,height})
    await check('击球','杀球','高远')
    await capture(p,'wx-'+name)
  }
  await p.close()
  console.log('Touch options: mirrored controls, frame rate, graphics, GPU loss and recovery, notch, tablet and foldable OK')
}

async function matchFrameRate(version) {
  const p=await pageFor(890,400)
  await bootWx(p,bundle,page=>page.evaluate(()=>{
    const g=globalThis.probe, wx=globalThis.hostArgs[0]
    Object.assign(g.screen,{windowWidth:890,windowHeight:400,safeArea:{left:45,right:845,top:0,bottom:390}})
    wx.getMenuButtonBoundingClientRect=()=>({left:770,right:862,top:9,bottom:44})
    // An older client may have a missing or unusable preferred-rate API.
    wx.setPreferredFramesPerSecond=()=>{throw Error('unsupported')}
    wx.setStorageSync('feather-announcement-v1','0.2.0')
    wx.setStorageSync('badminton.touch.v1',{guided:true,frameRate:30})
  }))
  assert.deepEqual(await p.evaluate(()=>globalThis.probe.status().labels.filter(label=>/^V\d+\./.test(label))),['V'+version])
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.tap(707,48) // Close without stepping through missed releases.
    g.choose('开始比赛')
    g.tap(735,33) // extra system game icon, to the left of the reported capsule
    if(!g.status().labels.includes('发球'))throw Error('System controls overlap the pause button')
  })
  await capture(p,'wx-patch-serve')
  await p.evaluate(()=>{
    const g=globalThis.probe
    g.tap(238,33);g.choose('操作设置')
    delete globalThis.hostArgs[0].setPreferredFramesPerSecond
    g.choose('45 帧')
  })
  await capture(p,'wx-patch-fps')
  const result=await p.evaluate(()=>{
    const g=globalThis.probe, gl=document.querySelector('canvas').getContext('webgl2')
    const clear=gl.clear.bind(gl)
    let draws=0
    gl.clear=(...args)=>{draws++;clear(...args)}
    const counts=[]
    for(const fps of [30,45,60]){
      g.choose(fps+' 帧');g.choose('完成');g.choose('继续比赛')
      draws=0
      for(let i=0;i<24;i++)g.step(1000/120)
      counts.push(draws)
      g.tap(238,33);g.choose('操作设置')
    }
    return {counts,errors:g.status().problems}
  })
  assert.deepEqual(result,{counts:[6,9,12],errors:[]})
  await p.close()
  console.log('Actual WebGL draws over 24 callbacks at 120 Hz:',result.counts,'for 30/45/60 FPS with no native cap')
}

// Use a repeatable opening serve, then drive only visible controls and the
// virtual clock. These are screenshots of the same bundle imported into wx.
async function testTechniques(version) {
  for(const mode of ['jump','feint','dive']){
    const p=await pageFor(844,390)
    await bootWx(p,bundle,page=>page.evaluate(({version,manual})=>{
      const wx=globalThis.hostArgs[0]
      wx.setStorageSync('feather-announcement-v1',version)
      wx.setStorageSync('badminton.touch.v1',{assist:!manual,guided:true})
    },{version,manual:mode==='dive'}))
    const checkpoint=async (ms,name,...expected)=>{
      const status=await p.evaluate(ms=>{
        const g=globalThis.probe
        g.advance(ms)
        return g.status()
      },ms)
      assert.deepEqual(status.problems,[])
      for(const word of expected)assert.ok(status.labels.includes(word),mode+' '+name+' missing '+word+' in '+status.labels.join(' / '))
      await capture(p,'wx-'+mode+'-'+name)
    }
    await p.evaluate(()=>{
      const g=globalThis.probe, random=Math.random
      Math.random=()=>132345.25/4294967296
      try { g.choose('开始比赛') } finally { Math.random=random }
      g.choose('发球')
      let clock=40
      g.advance=time=>{
        while(clock<time){
          const dt=Math.min(80,time-clock)
          g.step(dt);clock+=dt
        }
      }
    })
    if(mode==='dive'){
      await p.evaluate(()=>{
        const g=globalThis.probe
        // Move toward the baseline but leave one arm's length to the side.
        g.advance(1840);g.event('Start',[1,128,337]);g.advance(2280);g.event('End',[1,128,337])
        g.advance(2840);g.event('Start',[2,725,307]);g.advance(2920);g.event('End',[2,725,307])
      })
      await checkpoint(3360,'save','极限','扑救','回合  3 拍')
      await checkpoint(3640,'rise','起身中')
      await checkpoint(4020,'standing','击球')
      assert.ok(!await p.evaluate(()=>globalThis.probe.status().labels.includes('起身中')))
    }else{
      await checkpoint(2600,'cue','体力','跳杀')
      await p.evaluate(feint=>{
        const g=globalThis.probe, x=feint?751:692, y=feint?251:214
        g.event('Start',[2,726,215]);g.event('Move',[2,x,y]);g.advance(2680);g.event('End',[2,x,y])
      },mode==='feint')
      await checkpoint(2680,'aim',mode==='feint'?'假杀真吊':'瞄准左侧')
      // Allow the HUD's 30 ms paint interval to elapse after the contact.
      await checkpoint(2880,'hit','回合  3 拍',mode==='feint'?'假杀真吊':'跳杀')
    }
    await p.close()
  }
  console.log('WeChat techniques: swipe, jump, feint, diving save and recovery OK')
}

async function browserPreview(version) {
  const p=await pageFor(740,360)
  await p.goto(pathToFileURL('dist/touch.html').href)
  const tap=async(x,y)=>{await p.touchscreen.tap(x,y);await p.waitForTimeout(150)}
  await tap(370,303)
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('feather-announcement-v1'))),version)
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
  const version=await testWx()
  await testOutfit(pageFor,bundle,capture)
  await testTechniques(version)
  await testTraining(pageFor,bundle,capture)
  await touchSettings(version)
  await matchFrameRate(version)
  await browserPreview(version)
  assert.deepEqual(errors,[])
} finally {
  if(errors.length)console.error(errors)
  await browser.close()
}
