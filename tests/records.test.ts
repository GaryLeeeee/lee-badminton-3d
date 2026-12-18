import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { createConnection, type RowDataPacket } from 'mysql2/promise'
import { headToHead, HISTORY_SIZE, summarize, winRate } from '../src/game/records'
import { emptyInput, makeBot, type Seat } from '../src/game/model'
import { Match } from '../src/game/sim'
import { configuredRecords, MysqlRecords } from '../src/server/mysql'
import { MemoryRecords, finishMatch, validCommand, type FinishedMatch, type RecordStore } from '../src/server/records'
import { Practice } from '../src/touch/practice'
import { PlayerBook } from '../src/touch/book'

const [a,b,c,d]=['a','b','c','d'].map(x=>x.repeat(64))
const rules={doubles:false,target:5,venue:2} as const
const person=(i:number):Seat=>({...makeBot(i,1),bot:0,id:'p'+i})
function result(started=Date.now()):FinishedMatch{
  return {...rules,id:randomBytes(16).toString('hex'),started,at:started+60000,score:[5,3],seconds:60,best:9,
    bots:0,players:[{key:a,slot:0,hits:11,smashes:2,speed:162},{key:b,slot:1,hits:8,smashes:1,speed:143}]}
}

test('only validated self-service commands can enter the store',()=>{
  for(const raw of [null,[],{op:'settle'},{op:'profile',name:'hi😄',listed:false},{op:'enable',name:'Lee',listed:1}])
    assert.equal(validCommand(raw),undefined)
  assert.deepEqual(validCommand({op:'enable',name:' 小羽8 ',listed:false,id:'spoof',wins:200}),{op:'enable',name:'小羽8',listed:false})
  assert.deepEqual(validCommand({op:'delete',key:b}),{op:'delete'})
  assert.equal(configuredRecords({}),undefined)
  assert.equal(configuredRecords({RECORDS_DRIVER:'memory'})?.mode,'memory')
  assert.throws(()=>configuredRecords({RECORDS_DRIVER:'mysql'}),/环境变量/)
  assert.throws(()=>configuredRecords({RECORDS_DRIVER:'other'}),/RECORDS_DRIVER/)
})

test('only completed human contests count, with per-seat hit counters',()=>{
  const capture={id:result().id,started:Date.now(),keys:[a,b]}
  const m=new Match(rules,[person(0),person(1)])
  assert.equal(finishMatch(m,capture),'interrupted')
  m.setInput(0,{...emptyInput(),seq:1,hit:'auto'})
  for(let i=0;i<90&&m.s.hits===0;i++)m.step()
  assert.equal(m.performance[0].hits,1)
  assert.equal(m.performance[0].speed,m.s.topSpeed[0])
  assert.equal(m.performance[1].hits,0)
  Object.assign(m.s,{phase:'end',winner:0,score:[5,4]})
  assert.equal(finishMatch(m,capture),'interrupted')
  m.s.score=[8,1]
  assert.equal(finishMatch(m,capture),'interrupted')
  m.s.score=[6,4]
  assert.equal(finishMatch(m,{...capture,keys:[a,a]}),'interrupted')
  assert.equal(finishMatch(m,{...capture,interrupted:true}),'interrupted')
  const game=finishMatch(m,capture)
  assert.ok(typeof game==='object')
  assert.equal(game.players[0].hits,1)
  m.performance[0].hits=20
  assert.equal(game.players[0].hits,1)
  m.s.players[1].bot=2
  assert.equal(finishMatch(m,capture),'practice')
  m.s.hits=0
  assert.equal(finishMatch(m,capture),'interrupted')
})

test('practice stays on the device, persists valid entries only, and never counts an end twice',()=>{
  let raw:unknown
  const storage={read:()=>raw,save:(_key:string,value:unknown)=>{raw=value}}
  const book=new Practice(storage)
  const game=new Match(rules,[person(0),makeBot(1,1)])
  book.finish(game)
  assert.equal(raw,undefined)
  Object.assign(game.s,{phase:'end',winner:1,score:[3,5],best:7})
  book.finish(game);book.finish(game)
  assert.equal(book.history.length,1)
  raw=[null,{}, {...book.history[0],mine:5},{...book.history[0],speed:-30},...book.history]
  const reload=new Practice(storage)
  assert.deepEqual(reload.history,book.history)
  assert.equal(summarize(reload.history).losses,1)
  reload.clear()
  assert.deepEqual(raw,[])
  const blocked=new Practice({read:()=>null,save:()=>{throw Error('storage full')}})
  blocked.finish(game)
  assert.ok(!blocked.persistent)
  assert.equal(blocked.history.length,1)
})

async function contract(store:RecordStore){
  const enable=(key:string,name:string,listed=true)=>store.request(key,{op:'enable',name,listed})
  const read=(key:string)=>store.request(key,{op:'read'})
  const del=(key:string)=>store.request(key,{op:'delete'})
  const empty={history:[],board:[]}
  assert.deepEqual(await read(a),empty)
  assert.deepEqual(await store.settle(result()),new Map())
  assert.deepEqual(await store.request(a,{op:'profile',name:'L',listed:true}),empty)
  await enable(a,'小羽')
  await enable(b,'小羽',false)
  await enable(c,'Lee')
  assert.equal((await enable(a,'覆盖',false)).profile?.name,'小羽')
  assert.deepEqual(await store.settle(result(Date.now()-1000)),new Map())
  const opted=await store.request(b,{op:'wechat',listed:true})
  assert.ok(opted.profile?.wechat&&!opted.profile.listed)
  const first=result()
  const stored=await Promise.all([store.settle(first),store.settle(first),store.settle(first)])
  stored.push(await store.settle({...first,score:[0,5]}))
  for(const result of stored){
    assert.deepEqual(new Set(result.keys()),new Set([a,b]))
    assert.deepEqual(result.get(b),{wins:0,games:1})
    assert.equal(result.get(a),undefined)
  }
  const mine=await read(a)
  assert.equal(mine.history.length,1)
  assert.equal(mine.history[0].mine,5)
  assert.equal(mine.history[0].speed,162)
  assert.deepEqual(mine.history[0].opponents,[-1])
  assert.equal(mine.board.length,1)
  assert.deepEqual((await read(b)).board,[])
  assert.equal((await read(b)).history[0].mine,3)
  const mixed=result(first.started+61000)
  mixed.doubles=true;mixed.bots=8
  mixed.score=[2,5];mixed.players.push({key:c,slot:2,speed:207,hits:11,smashes:3})
  assert.deepEqual((await store.settle(mixed)).get(b),{wins:1,games:2})
  assert.equal((await store.request(b,{op:'wechat',listed:false})).profile?.wechat,false)
  await store.request(b,{op:'profile',name:'小羽',listed:true})
  const ranked=await read(a)
  assert.ok(!JSON.stringify(ranked).includes(a))
  assert.deepEqual(ranked.board.map(p=>p.name),['小羽','小羽·2','Lee'])
  assert.deepEqual(ranked.history[0].opponents,[1,-2])
  assert.equal(ranked.history[0].partner,2)
  assert.equal(ranked.history[0].speed,162)
  assert.equal((await read(c)).history[0].speed,207)
  const versus=headToHead(ranked.history,1)
  assert.equal(versus.against.games,2)
  assert.equal(versus.against.wins,1)
  assert.equal(versus.against.streak,0)
  assert.equal(versus.paired.games,0)
  assert.equal(headToHead(ranked.history,2).paired.losses,1)
  assert.equal(summarize((await read(b)).history).streak,1)
  assert.equal(winRate(1,2),'50%')
  assert.equal(winRate(0,0),'—')
  await store.request(b,{op:'profile',name:'小蓝',listed:true})
  assert.equal((await read(a)).board[1].name,'小蓝')
  await store.request(b,{op:'profile',name:'小蓝',listed:false})
  assert.deepEqual((await read(a)).history[0].opponents,[-1,-2])
  assert.deepEqual(await del(c),empty)
  assert.equal((await read(a)).history[0].partner,-1)
  await del(b)
  await enable(b,'新球友')
  assert.deepEqual((await read(b)).history,[])
  assert.equal((await read(a)).history.length,2)
  assert.equal((await read(a)).board.length,1)
  // Disabled players stay out of history until the next match.
  const base=Date.now()+180000
  for(let i=0;i<=HISTORY_SIZE;i++)await store.settle(result(base+i))
  const last=await read(a)
  assert.equal(last.history.length,HISTORY_SIZE)
  assert.equal(last.history.at(-1)?.at,base+1+60000)
  assert.equal(last.board[0].wins,HISTORY_SIZE)
  assert.equal(summarize(last.history).streak,HISTORY_SIZE)
  assert.equal((await read(d)).profile,undefined)
  await Promise.all([del(a),del(b)])
  assert.deepEqual(await read(a),empty)
  assert.deepEqual(await read(b),empty)
}

test('memory records — consent, duplicate settlement, doubles, rankings, retention, deletion', async()=>{
  const store=new MemoryRecords()
  try{await contract(store)}finally{await store.close()}
})

test('four players — stable aliases, paging, opposite doubles seats and teammate history',async()=>{
  const store=new MemoryRecords()
  const keys=[a,b,c,d]
  for(const [i,key] of keys.entries())await store.request(key,{op:'enable',listed:true,name:['羽','羽','机器人','未公开'][i]})
  const started=Date.now()
  for(let i=0;i<7;i++){
    const game=result(started+i)
    game.doubles=true
    if(i)game.score=[0,5]
    game.players=keys.map((key,slot)=>({key,slot,speed:110+slot,smashes:slot,hits:slot+9}))
    await store.settle(game)
    if(!i)assert.equal((await store.request(a,{op:'read'})).board.find(p=>p.self)?.name,'羽')
  }
  const book=new PlayerBook({read(){},save(){}},()=>{})
  book.data=await store.request(a,{op:'read'})
  const byName=(name:string)=>book.board.findIndex(r=>r.name===name)
  assert.equal(book.board[0].name,'羽·2')
  assert.equal(book.board.find(p=>p.self)?.name,'羽')
  assert.ok(byName('未公开·2')>=0)
  assert.ok(byName('机器人·2')>=0)
  const last=(await store.request(d,{op:'read'})).history[0]
  assert.equal(last.mine,5)
  assert.equal(last.speed,113)
  assert.equal(last.partner,byName('羽·2'))
  assert.deepEqual(last.opponents,[byName('羽'),byName('机器人·2')])
  book.act('ranking','')
  book.act(`peer-${byName('机器人·2')}`,'')
  assert.ok(book.paired)
  assert.equal(book.duel?.paired.losses,6)
  book.act('older','')
  assert.equal(book.offset,4)
  book.act('match-6','')
  assert.equal(book.detail?.mine,5)
  book.act('detail-back','')
  assert.equal(book.offset,4)
  book.act('detail-back','')
  assert.equal(book.offset,0)
  assert.equal(book.rival,undefined)
  book.close()
  assert.equal(book.board.length,0)
  await store.close()
})

async function rankContract(store:RecordStore){
  const rankings=store.ranking!
  const keys=[a,b,c,d], id=()=>randomBytes(16).toString('hex')
  assert.equal(await rankings.rank(a),undefined)
  for(const key of keys)await store.request(key,{op:'enable',name:'私密昵称',listed:false})
  const started=Date.now(), game={keys:[a,b],id:id(),doubles:false,started,at:started+50,score:[11,4] as [number,number]}
  assert.equal((await rankings.award({...game,score:[11,10]})).size,0)
  assert.equal((await rankings.award({...game,retired:0})).size,0)
  assert.equal((await rankings.award({...game,retired:0,score:[-1,2]})).size,0)
  assert.equal((await rankings.award({...game,keys:[a,a]})).size,0)
  assert.equal((await rankings.award({...game,started:1})).size,0)
  const awards=await Promise.all([rankings.award(game),rankings.award(game)])
  assert.deepEqual(awards[0],awards[1])
  assert.deepEqual(awards[0].get(a),{reason:'win',points:1016,delta:16})
  assert.equal((await rankings.rank(b))!.singles.games,1)
  const settled=await Promise.all([1,2].map(i=>rankings.award({...game,id:id(),at:game.at+i})))
  assert.equal(settled.filter(r=>r.get(b)?.reason==='repeat').length,1)
  assert.equal((await rankings.rank(a))!.singles.wins,2)
  assert.equal((await rankings.award({...game,id:id(),at:game.at+31*60000})).get(b)?.reason,'loss')
  const doubles={...game,doubles:true,keys,id:id()}
  const first=await rankings.award(doubles)
  assert.deepEqual([...first.values()].map(r=>r.delta),[16,-16,16,-16])
  const quit=await rankings.award({...doubles,id:id(),at:game.at+10,score:[3,1],retired:2})
  assert.deepEqual([...quit.values()].map(r=>r.delta),[0,0,-16,0])
  assert.equal((await rankings.rank(c))!.doubles.games,2)
  assert.equal((await rankings.rank(a))!.doubles.games,1)
  assert.equal((await rankings.rank(a))!.doubles.recent[0].reason,'void')
  assert.doesNotMatch(JSON.stringify(await rankings.rank(a)),/私密昵称|a{64}|match_id|user_key/)
  assert.deepEqual((await store.request(a,{op:'read'})).history,[])
  for(let i=0;i<101;i++)await rankings.award({...game,id:id(),at:game.at+32*60000+i})
  assert.equal((await rankings.rank(a))!.singles.recent.length,5)
  await store.request(c,{op:'delete'})
  assert.equal((await rankings.award({...doubles,id:id()})).size,0)
  assert.equal(await rankings.rank(c),undefined)
  for(const key of keys)await store.request(key,{op:'delete'})
}
test('ranked storage — isolation, consent, Elo, repeat limit, withdrawal, retention and deletion',async()=>{
  const store=new MemoryRecords()
  try{await rankContract(store)}finally{await store.close()}
})

// Only the isolated, networking-disabled server started by scripts/test-mysql.mjs.
const dir=process.env.FEATHER_MYSQL_TEST_DIR
if(dir)test('MySQL 8 — schema, store contract, orphan cleanup and rollback',async()=>{
  const options={socketPath:join(dir,'test.sock'),user:'root'}
  const admin=await createConnection({...options,multipleStatements:true})
  try{
    const [[server]]=await admin.query<RowDataPacket[]>('SELECT @@skip_networking AS isolated, @@datadir AS datadir')
    assert.equal(server.isolated,1)
    assert.equal(realpathSync(server.datadir),realpathSync(join(dir,'data')))
    const database='test_'+randomBytes(6).toString('hex')
    await admin.query('CREATE DATABASE '+database+'; USE '+database)
    const schema=readFileSync('cloudrun/schema.sql','utf8')
    const upgrade=readFileSync('cloudrun/upgrade-0.5.0.sql','utf8')
    const previous=schema.slice(0,schema.indexOf('-- Both tables'))
    assert.equal(schema.slice(previous.length),upgrade.slice(upgrade.indexOf('\n')+1))
    await admin.query(previous)
    await admin.query('INSERT INTO game_user (user_key,nickname,enabled_ms) VALUES (?,?,1)',[a,'老玩家'])
    for(let i=0;i<2;i++)await admin.query(upgrade)
    await admin.query(schema)
    assert.equal((await admin.query<RowDataPacket[]>('SELECT nickname FROM game_user'))[0][0].nickname,'老玩家')
    await admin.query('DELETE FROM game_user')
    const user='player_'+randomBytes(6).toString('hex'), password=randomBytes(18).toString('hex')
    await admin.query("CREATE USER ?@'localhost' IDENTIFIED BY ?",[user,password])
    await admin.query("GRANT SELECT,INSERT,UPDATE,DELETE ON ??.* TO ?@'localhost'",[database,user])
    const app={...options,database,user,password}
    const store=new MysqlRecords(app)
    try{
      await contract(store)
      await rankContract(store)
      const count=async(table:string)=>(await admin.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM '+table))[0][0].n
      for(const table of ['game_match','game_user','game_match_player','game_rank','game_rank_event']) assert.equal(await count(table),0)
      for(const key of [a,b])await store.request(key,{op:'enable',listed:true,name:'回滚'})
      const broken=result()
      broken.players[1].slot=0
      await assert.rejects(store.settle(broken),/Duplicate/)
      assert.equal(await count('game_match'),0)
      assert.equal(await count('game_match_player'),0)
      await store.settle(result())
      const game={id:randomBytes(16).toString('hex'),keys:[a,b],started:Date.now(),at:Date.now(),doubles:false,score:[11,8] as [number,number]}
      // Force the second event to fail after its teammate's insert. No partial
      // points, history, or failed write should survive the transaction.
      await admin.query(`CREATE TRIGGER reject_second BEFORE INSERT ON game_rank_event FOR EACH ROW
        BEGIN IF NEW.user_key='${b}' THEN SIGNAL SQLSTATE '23000' SET MYSQL_ERRNO=1062; END IF; END`)
      await assert.rejects(store.award(game))
      assert.equal(await count('game_rank'),0)
      assert.equal(await count('game_rank_event'),0)
      await admin.query('DROP TRIGGER reject_second')
      await store.award(game)
      const reopened=new MysqlRecords(app)
      try{
        assert.equal((await reopened.request(a,{op:'read'})).history.length,1)
        assert.equal((await reopened.rank(a))!.singles.points,1016)
        assert.equal((await reopened.rank(b))!.singles.points,984)
        await reopened.award(game)
        assert.equal((await reopened.rank(b))!.singles.games,1)
      }finally{await reopened.close()}
    }finally{await store.close()}
  }finally{await admin.end()}
})
