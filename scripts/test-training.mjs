import {strict as assert} from 'node:assert'
import {bootWx} from './wx-test-host.mjs'

// Exercise the exported mini-game through the visible labels and real touch
// events. Never inject an outcome, a fake unlock or a game-engine reference.
export async function testTraining(pageFor,bundle,capture){
  const page=await pageFor(844,390)
  await bootWx(page,bundle)
  const status=()=>page.evaluate(()=>globalThis.probe.status())
  const snap=name=>capture(page,'wx-'+name)
  const act=(...actions)=>page.evaluate(actions=>{
    const g=globalThis.probe
    for(const a of actions){
      if(typeof a==='number')g.step(a)
      else if(typeof a==='string')g.choose(a)
      else g.tap(...a)
    }
  },actions)
  const expect=async(...words)=>{
    const {problems,labels}=await status()
    assert.deepEqual(problems,[])
    for(const word of words)assert.ok(labels.includes(word),word+' missing from '+labels.join(' / '))
  }
  const until=(words,timeout=50)=>page.evaluate(({words,timeout})=>{
    const g=globalThis.probe
    for(let i=0;i<timeout;i++){
      if(words.some(text=>g.status().labels.includes(text)))return
      g.step(105)
    }
    throw Error('Missed '+words.join(' or ')+' in '+g.status().labels.join(' / '))
  },{words,timeout})
  await act('知道了')
  // Compare the 3D court, excluding the menu, venue selector and score text.
  // The same view should return after switching 1v1 -> 2v2 -> 1v1.
  const change=await page.evaluate(()=>{
    const g=globalThis.probe, view=document.querySelector('canvas')
    const thumb=document.createElement('canvas')
    thumb.width=211;thumb.height=98
    const ctx=thumb.getContext('2d',{willReadFrequently:true})
    const pixels=()=>{
      ctx.drawImage(view,0,0,thumb.width,thumb.height)
      return ctx.getImageData(106,15,103,59).data
    }
    const single=pixels()
    const diff=frame=>{
      let changed=0
      for(let i=0;i<single.length;i+=4){
        if(Math.abs(single[i]-frame[i])+Math.abs(single[i+1]-frame[i+1])+Math.abs(single[i+2]-frame[i+2])>105)changed++
      }
      return changed/(single.length/4)
    }
    g.choose('双打')
    const doubles=diff(pixels())
    g.choose('单打')
    return {doubles,restored:diff(pixels())}
  })
  assert.ok(change.doubles>.16&&change.restored<change.doubles/2,JSON.stringify(change))
  await act('双打',100,100,100)
  await expect('双打','训练场')
  await snap('home-doubles')
  await act('训练场')
  await expect('自由训练','专项训练','落点挑战','闯关模式','训练记录')
  await snap('training')
  await act('快速','开始训练')
  await expect('准备接球','自由训练')
  await until(['选择球路回击'])
  await act('击球')
  await until(['好球'])
  await page.evaluate(()=>{const g=globalThis.probe;g.fire('Hide');g.fire('Show');g.step()})
  await expect('训练暂停','结束并统计')
  await act('继续训练',60,[230,31],'结束并统计')
  await expect('训练结算','成功回球 1 次')
  await act('训练场','专项训练','假杀真吊')
  await snap('training-skill')
  await act('开始训练')
  await until(['从「跳杀」向下滑'])
  await snap('training-feint')
  await page.evaluate(()=>{
    const g=globalThis.probe
    g.event('Start',[12,726,216]);g.event('Move',[12,726,254]);g.step()
    g.event('End',[12,726,254]);g.step()
  })
  await until(['假杀真吊成功'])
  await act([230,31],'结束并统计','训练场','专项训练','扑救','开始训练')
  await until(['松开摇杆，点击「击球」'])
  await act(100,'击球')
  await until(['扑救成功'])
  await act([230,31],'结束并统计','训练场','落点挑战')
  await snap('training-target')
  await act('开始挑战')
  const aim=['高远键向左滑','高远键向右滑','吊球键向左滑','吊球键向右滑']
  for(let i=0;i<12;i++){
    await until(aim)
    if(!i)await snap('target-court')
    await page.evaluate(()=>{
      const g=globalThis.probe
      const text=g.status().labels.find(x=>x.includes('键向'))
      const [x,y]=text.startsWith('高远')?[638,315]:[653,245],to=x+(text.includes('左')?-35:35)
      g.step(95)
      g.event('Start',[9,x,y]);g.event('Move',[9,to,y]);g.step(41)
      g.event('End',[9,to,y]);g.step(42)
    })
    await until(['命中目标  +100','正中靶心  +150'])
    if(!i)await snap('target-hit')
  }
  await until(['训练结算'])
  await expect('100%','12 球')
  const {data}=await status()
  assert.equal(data['feather-training-v1'].sessions,4)
  assert.ok(data['feather-training-v1'].high>=1200)
  assert.equal(data['feather-practice-v1'],undefined)
  await snap('target-result')
  await act('训练场','闯关模式')
  await expect('后场高远','未解锁')
  await snap('training-levels')
  await act('开始闯关')
  for(let i=0;i<10;i++){
    await until(['点击「高远」'])
    await act(110,'高远')
    await until(['高远球成功'])
  }
  await until(['训练结算'])
  await expect('下一关','挑战成功')
  await snap('training-stars')
  await act('下一关')
  await expect('第 2 关 · 前后调动')
  await act([230,31],'结束并统计','训练场','训练记录')
  await expect('专项最佳','闯关 3 / 18')
  assert.equal((await status()).data['feather-training-v1'].sessions,5)
  await snap('training-records')
  await act('清空记录','取消','返回训练场',[673,39])
  await expect('开始比赛','训练场')
  await act('开始比赛')
  await expect('双打 · 11 分')
  await page.close()
  console.log('Training on the WeChat bundle: continuous feeds, pause, feint, dive, 12 aimed shots, 3 stars, next level, local log and return to doubles OK')
}
