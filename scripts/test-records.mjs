import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// Exercise the actual separate open-data bundle. Only this test harness can
// inspect the sandbox text, never the application or its WebSocket server.
export async function mockSocial(p) {
  await p.evaluate(()=>{
    const wx=globalThis.hostArgs[0]
    const canvas=document.createElement('canvas')
    let receive
    const audit=globalThis.audit={requested:0,storage:[],erased:0,labels:[],reads:0,allowed:false}
    const c=canvas.getContext('2d')
    const text=c.fillText.bind(c),clear=c.clearRect.bind(c)
    c.fillText=(v,...args)=>{audit.labels.push(v);return text(v,...args)}
    c.clearRect=(...args)=>{audit.labels=[];return clear(...args)}
    wx.requirePrivacyAuthorize=({success})=>success()
    wx.authorize=({scope,success,fail})=>{
      if(scope!=='scope.WxFriendInteraction')throw Error('wrong scope')
      audit.requested++
      if(audit.allowed)success()
      else fail()
    }
    wx.openSetting=({success})=>{audit.allowed=true;success({authSetting:{'scope.WxFriendInteraction':true}})}
    wx.setUserCloudStorage=({KVDataList,success})=>{audit.storage=KVDataList;success()}
    wx.removeUserCloudStorage=({keyList,success,fail})=>{
      if(audit.failRemove)return fail()
      audit.storage=audit.storage.filter(p=>!keyList.includes(p.key))
      audit.erased++;success()
    }
    wx.getOpenDataContext=()=>({canvas,postMessage:message=>receive(message)})
    globalThis.subDomain={
      onMessage:fn=>{receive=fn},getSharedCanvas:()=>canvas,
      getFriendCloudStorage:({keyList,success,fail})=>{
        audit.reads++
        if(audit.failRead)return fail()
        const names=['栗子','青柠','夏天','晨风','小海','无效数据']
        const data=names.map((nickname,i)=>({nickname,openid:'private-'+i,KVDataList:[
          {key:keyList[0],value:JSON.stringify({games:12,wins:[8,6,5,10,3,99][i]})}]}))
        if(audit.storage.length)data.push({nickname:'自测',KVDataList:audit.storage})
        success({data})
      }
    }
  })
  const source=readFileSync('wechat/game/open-data/index.js','utf8')
  await p.addScriptTag({content:'(function(wx){'+source+'})(globalThis.subDomain)'})
}

export async function recordSession(port,device){
  const a=await device(port,'stats-a',{social:true}),b=await device(port,'stats-b')
  const close=phone=>phone.p.evaluate(()=>globalThis.probe.tap(668,37))
  const audit=()=>a.p.evaluate(()=>globalThis.audit)
  for(const [phone,name] of [[a,'蓝羽'],[b,'青柠']]){
    await phone.choose('战绩')
    await phone.wait('开启好友房战绩')
    await phone.edit('修改',name)
    await phone.wait(name)
    if(phone===a)await phone.capture('records-consent')
    await phone.choose('开启并上球友榜')
    await phone.wait('近 0 场')
    await phone.wait('微信好友榜')
    await phone.wait(name)
    if(phone===a){
      assert.equal((await audit()).requested,0)
      await phone.choose('微信好友榜','授权查看')
      await phone.wait('打开微信设置')
      assert.equal((await audit()).reads,0)
      await phone.choose('打开微信设置')
      await phone.wait('同步并上榜')
      assert.equal((await audit()).storage.length,0)
      assert.ok((await audit()).labels.includes('晨风'))
      assert.ok(!(await audit()).labels.includes('无效数据'))
      await phone.choose('下一页')
      assert.ok((await audit()).labels.includes('小海'))
      await phone.choose('上一页','同步并上榜')
      await phone.wait('完赛后上榜')
    }
    await close(phone)
    await phone.wait('开始比赛')
    await phone.choose('好友对战')
    await phone.wait('设置昵称')
  }
  await a.choose('5 分','创建房间')
  await a.wait('房间码')
  const code=await a.p.evaluate(()=>globalThis.probe.status().labels.find(s=>/^\d{6}$/.test(s)))
  await b.choose(...code,'加入房间')
  await b.wait('准备')
  await b.choose('准备')
  await a.wait('开始比赛')
  await a.choose('开始比赛')
  for(let i=0;i<5;i++){
    await a.wait('点击右侧「发球」')
    await a.choose('发球')
    await a.wait('我方得分  +1')
  }
  await Promise.all([a.wait('本局结算'),b.wait('本局结算')])
  await a.wait('服务重启后清空')
  assert.deepEqual(JSON.parse((await audit()).storage[0].value),{games:1,wins:1})
  await a.choose('查看战绩')
  await a.wait('100%')
  await a.capture('records-overview')
  await a.choose('比赛记录','青柠')
  await a.wait('5 ∶ 0')
  await a.capture('records-detail')
  await a.choose('返回','球友榜')
  await a.wait('我 · 蓝羽')
  await a.capture('records-ranking')
  await a.choose('青柠')
  await a.wait('交手   1 胜  0 负')
  await a.capture('records-duel')
  await a.choose('微信好友榜','授权查看')
  await a.wait('已上榜')
  await a.p.evaluate(()=>globalThis.probe.step(200))
  await a.capture('records-wechat')
  await a.choose('退出微信榜')
  await a.wait('同步并上榜')
  assert.deepEqual((await audit()).storage,[])
  await a.choose('同步并上榜')
  await a.wait('已上榜')
  await a.choose('资料管理')
  assert.equal((await audit()).labels.length,0)
  await a.edit('修改','苍蓝','蓝羽')
  await a.wait('苍蓝')
  await a.capture('records-profile')
  await a.p.evaluate(()=>{globalThis.audit.failRemove=true})
  await a.choose('删除资料和战绩','取消','删除资料和战绩','确认删除')
  await a.wait('重试移除微信榜数据')
  assert.equal((await audit()).storage.length,1)
  await a.p.evaluate(()=>{globalThis.audit.failRemove=false})
  await a.choose('重试移除微信榜数据')
  await a.wait('个人资料、好友房战绩和排位积分已删除')
  assert.deepEqual((await audit()).storage,[])
  await b.choose('查看战绩')
  await b.wait('0%')
  await b.choose('比赛记录')
  await b.wait('未公开')
  for(const phone of [a,b]){
    const state=await phone.p.evaluate(()=>globalThis.probe.status())
    assert.deepEqual(state.problems,[])
    assert.ok(!JSON.stringify(state.data).includes('private-'))
    await close(phone)
    await phone.wait('本局结算')
    await phone.choose('返回首页')
    await phone.p.close()
  }
  console.log('Records: opt-in, WeChat permission, shared canvas, real 5-point game, personal stats, two boards, opt-out and deletion OK')
}
