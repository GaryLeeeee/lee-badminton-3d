import assert from 'node:assert/strict'
import { bootWx } from './wx-test-host.mjs'

// Exercise the exported game without DOM access in the mini-game realm.
// Observe the real backing canvas and resource lifetimes from the test host.
export async function testOutfit(pageFor,bundle,capture){
  const key='badminton.touch.v1'
  const saved={character:2,tone:2,jersey:2,racket:2,skin:2}
  const page=await pageFor(844,390)
  await bootWx(page,bundle,p=>p.evaluate(()=>{
    const gl=WebGL2RenderingContext.prototype
    const counts=globalThis.live={Texture:0,Buffer:0}
    for(const kind in counts)for(const op of ['create','delete']){
      const method=op+kind,original=gl[method]
      gl[method]=function(...args){
        const result=original.apply(this,args)
        if(op==='create'?result:args[0])counts[kind]+=op==='create'?1:-1
        return result
      }
    }
  }))
  const choose=(...labels)=>page.evaluate(list=>list.forEach(label=>globalThis.probe.choose(label)),labels)
  const status=()=>page.evaluate(()=>globalThis.probe.status())
  const counts=()=>page.evaluate(()=>({...globalThis.live}))
  const pixels=()=>page.evaluate(()=>{
    // Crop only the player's side. The menu already changes on each tap.
    const view=document.querySelector('canvas'),sample=document.createElement('canvas')
    sample.width=125;sample.height=160
    const c=sample.getContext('2d')
    c.drawImage(view,view.width*.08,view.height*.17,view.width*.3,view.height*.54,0,0,125,160)
    const bytes=c.getImageData(0,0,125,160).data
    let blue=0,orange=0
    for(let i=0;i<bytes.length;i+=4){
      const r=bytes[i],g=bytes[i+1],b=bytes[i+2]
      if(b>r+85&&b>g+40)blue++
      if(r>g+70&&r>b+65)orange++
    }
    return {blue,orange}
  })
  await choose('知道了','装扮','阿焰','星冠')
  await page.evaluate(()=>globalThis.probe.tap(78,32))
  assert.ok((await status()).labels.includes('开始比赛'))
  assert.equal((await status()).data[key]?.outfit,undefined)
  await choose('装扮','小葵','小麦','逐浪','霓虹','樱花')
  await capture(page,'wx-outfit')
  const blue=await pixels()
  await choose('橙队预览')
  await capture(page,'wx-outfit-orange')
  const orange=await pixels()
  assert.ok(blue.blue>orange.blue+100&&orange.orange>blue.orange+100,JSON.stringify({blue,orange}))
  await page.evaluate(()=>{
    const g=globalThis.probe
    g.event('Start',[1,151,180]);g.event('Move',[1,294,180]);g.event('End',[1,294,180]);g.step()
  })
  assert.ok((await status()).labels.includes('回到正面'))
  await capture(page,'wx-outfit-turn')
  await choose('回到正面','蓝队预览')
  const before=await counts()
  assert.ok(before.Texture>0&&before.Buffer>0)
  for(let i=0;i<3;i++){
    await choose('夏晴','浅桃','疾电','青柠','新芽','阿焰','棕褐','夜翼','黑金','星冠',
      '恢复默认','小葵','小麦','逐浪','霓虹','樱花')
  }
  const after=await counts()
  // The occasional blink may instantiate a second face texture.
  assert.ok(after.Texture<=before.Texture+1&&after.Buffer<=before.Buffer,JSON.stringify({before,after}))
  await choose('保存装扮')
  const {data,problems}=await status()
  assert.deepEqual(problems,[])
  assert.deepEqual(data[key].outfit,saved)
  await capture(page,'wx-outfit-home')
  await page.close()

  const next=await pageFor(844,390)
  await bootWx(next,bundle,p=>p.evaluate(data=>{
    for(const [k,value] of Object.entries(data))globalThis.hostArgs[0].setStorageSync(k,value)
  },data))
  const act=(...labels)=>next.evaluate(list=>list.forEach(label=>globalThis.probe.choose(label)),labels)
  await act('装扮','保存装扮')
  assert.deepEqual(await next.evaluate(key=>globalThis.probe.status().data[key].outfit,key),saved)
  await act('双打','开始比赛')
  await capture(next,'wx-outfit-match')
  await next.evaluate(()=>globalThis.probe.tap(230,31))
  await act('结束本局，返回首页','返回首页','装扮','恢复默认','保存装扮')
  const state=await next.evaluate(()=>globalThis.probe.status())
  assert.deepEqual(state.problems,[])
  assert.deepEqual(state.data[key].outfit,{character:0,tone:0,jersey:0,racket:0,skin:0})
  await next.close()
  console.log('WeChat outfits: team colours, rotate, cancel, persist, restore and bounded GPU resources OK',before,after)
}
