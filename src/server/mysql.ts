import { RANK_HISTORY, REPEAT_LIMIT, START_POINTS, blankRating, type RankChange } from '../game/arena'
import { changes, counted, REPEAT_WINDOW, validRanked, type Awards, type RankedGame, type RankingStore } from './rating'
import { createPool, type PoolConnection, type PoolOptions, type RowDataPacket } from 'mysql2/promise'
import { HISTORY_SIZE, type RecordCommand, type RecordData } from '../game/records'
import { emptyBook, makeBook, MemoryRecords, type Aggregate, type FinishedMatch, type RecordStore, type Settlement } from './records'

type Value=number|string
const marks=(keys:string[])=>keys.map(()=>'?').join(',')
// Driver messages can contain SQL, usernames, hostnames and player keys.
// Expose only known error categories to the service operator.
function storageFailure(error:unknown):never{
  const code=(error as {code?:string})?.code
  switch(code){
    case 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED':
      console.warn('战绩库需要校验身份，请配置 MYSQL_SSL 或 MYSQL_SERVER_PUBLIC_KEY');break
    case 'ER_ACCESS_DENIED_ERROR':case 'ER_DBACCESS_DENIED_ERROR':case 'ER_TABLEACCESS_DENIED_ERROR':
      console.warn('战绩库连接或读写权限不足，请检查运行账号');break
    case 'ER_BAD_DB_ERROR':case 'ER_NO_SUCH_TABLE':case 'ER_BAD_FIELD_ERROR':
      console.warn('战绩库表结构不匹配，请检查库名及 schema.sql');break
    case 'ER_DUP_ENTRY':break
    default:console.warn('战绩库操作失败，请检查内网连接、证书与数据库状态')
  }
  throw error
}
async function rows(db:PoolConnection,sql:string,args:Value[]){
  const [result]=await db.execute<RowDataPacket[]>({sql,timeout:5000},args)
  return result
}
async function removeOrphans(db:PoolConnection,ids:string[]){
  if(!ids.length)return
  await db.execute(`DELETE FROM game_match WHERE match_id IN (${marks(ids)})
    AND NOT EXISTS (SELECT 1 FROM game_match_player WHERE game_match_player.match_id=game_match.match_id)`,ids)
}
async function totals(db:PoolConnection,ids:string[],scope:'listed'|'wechat_listed'):Promise<Aggregate[]>{
  if(!ids.length)return []
  const result=await rows(db,`SELECT u.user_key,u.nickname,COUNT(*) AS games,
    SUM(IF(MOD(p.seat,2)=0,m.blue>m.orange,m.orange>m.blue)) AS wins
    FROM game_user u JOIN game_match_player p ON u.user_key=p.user_key
    JOIN game_match m ON p.match_id=m.match_id WHERE u.user_key IN (${marks(ids)}) AND u.${scope}=1
    GROUP BY u.user_key,u.nickname`,ids)
  return result.map(r=>({key:r.user_key,name:r.nickname,games:Number(r.games),wins:Number(r.wins)}))
}

function rankChange({points,delta,reason}:RowDataPacket):RankChange{return {points,delta,reason}}

export class MysqlRecords implements RecordStore {
  readonly mode='mysql'
  private readonly pool
  constructor(options:PoolOptions){
    this.pool=createPool({charset:'utf8mb4',connectionLimit:4,queueLimit:12,connectTimeout:3500,...options})
  }
  private async transaction<T>(work:(db:PoolConnection)=>Promise<T>):Promise<T>{
    const db=await this.pool.getConnection().catch(storageFailure)
    try{
      await db.query('SET SESSION innodb_lock_wait_timeout=4')
      for(let attempt=0;;attempt++){
        await db.beginTransaction()
        try{
          const value=await work(db)
          await db.commit()
          return value
        }catch(error){
          try{await db.rollback()}catch{db.destroy();throw error}
          // Concurrent pruning/deletion of shared matches can deadlock. Only
          // retry a transaction that InnoDB has explicitly rolled back.
          if(attempt>=2 || (error as {code?:string}).code!=='ER_LOCK_DEADLOCK')throw error
        }
      }
    }catch(error){return storageFailure(error)}finally{db.release()}
  }
  async request(key:string,cmd:RecordCommand):Promise<RecordData>{
    return this.transaction(async db=>{
      if(cmd.op==='enable'){
        await db.execute(`INSERT INTO game_user (user_key,nickname,listed,enabled_ms) VALUES (?,?,?,?)
          ON DUPLICATE KEY UPDATE user_key=user_key`,[key,cmd.name,+cmd.listed,Date.now()])
      }else if(cmd.op==='profile'){
        await db.execute('UPDATE game_user SET nickname=?,listed=? WHERE user_key=?',[cmd.name,+cmd.listed,key])
      }else if(cmd.op==='wechat'){
        await db.execute('UPDATE game_user SET wechat_listed=? WHERE user_key=?',[+cmd.listed,key])
      }else if(cmd.op==='delete'){
        await rows(db,'SELECT user_key FROM game_user WHERE user_key=? FOR UPDATE',[key])
        const mine=await rows(db,'SELECT match_id FROM game_match_player WHERE user_key=?',[key])
        const ids=mine.map(r=>r.match_id as string)
        if(ids.length)await rows(db,`SELECT match_id FROM game_match
          WHERE match_id IN (${marks(ids)}) ORDER BY match_id FOR UPDATE`,ids)
        await db.execute('DELETE FROM game_user WHERE user_key=?',[key])
        await removeOrphans(db,ids)
        return emptyBook()
      }
      const [self]=await rows(db,'SELECT nickname,listed,wechat_listed FROM game_user WHERE user_key=?',[key])
      if(!self)return emptyBook()
      const profile={name:self.nickname,listed:!!self.listed,wechat:!!self.wechat_listed}
      const data=await rows(db,`SELECT m.*,p.user_key,p.seat,p.shots,p.smashes,p.fastest
        FROM game_match_player mine JOIN game_match m ON mine.match_id=m.match_id
        JOIN game_match_player p ON p.match_id=m.match_id JOIN game_user u ON u.user_key=p.user_key
        WHERE mine.user_key=? AND (p.user_key=? OR (u.listed=1 AND ?=1))
        ORDER BY m.finished_ms DESC,m.match_id DESC,p.seat`,[key,key,+profile.listed])
      const games=new Map<string,FinishedMatch>(), keys=new Set<string>()
      for(const r of data){
        let game=games.get(r.match_id)
        if(!game){
          game={id:r.match_id,started:0,at:r.finished_ms,doubles:!!r.doubles,target:r.target,venue:r.venue,
            score:[r.blue,r.orange],seconds:r.duration_sec,best:r.best_rally,bots:r.bots,players:[]}
          games.set(game.id,game)
        }
        game.players.push({key:r.user_key,slot:r.seat,hits:r.shots,smashes:r.smashes,speed:r.fastest})
        keys.add(r.user_key)
      }
      const stats=profile.listed?await totals(db,[...keys],'listed'):[]
      return makeBook(key,profile,[...games.values()],stats)
    })
  }
  settle(game:FinishedMatch){
    return this.transaction(async db=>{
      // Lock in a consistent order with profile deletion and simultaneous rematches.
      const keys=game.players.map(p=>p.key).sort()
      const users=await rows(db,`SELECT user_key,wechat_listed FROM game_user WHERE user_key IN (${marks(keys)})
        AND enabled_ms<=? ORDER BY user_key FOR UPDATE`,[...keys,game.started])
      const eligible:Settlement=new Map(users.map(r=>[r.user_key,undefined]))
      const saved=async()=>{
        const ids=users.filter(r=>r.wechat_listed&&eligible.has(r.user_key)).map(r=>r.user_key)
        for(const {key,wins,games} of await totals(db,ids,'wechat_listed'))eligible.set(key,{wins,games})
        return eligible
      }
      if(!eligible.size)return eligible
      const prior=await rows(db,'SELECT user_key FROM game_match_player WHERE match_id=?',[game.id])
      if(prior.length){
        for(const key of eligible.keys())if(!prior.some(r=>r.user_key===key))eligible.delete(key)
        return saved()
      }
      await db.execute(`INSERT INTO game_match
        (match_id,finished_ms,doubles,target,venue,blue,orange,duration_sec,best_rally,bots)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [game.id,game.at,+game.doubles,game.target,game.venue,...game.score,game.seconds,game.best,game.bots])
      const stale=new Set<string>()
      for(const player of game.players){
        if(!eligible.has(player.key))continue
        await db.execute(`INSERT INTO game_match_player
          (user_key,match_id,finished_ms,seat,shots,smashes,fastest) VALUES (?,?,?,?,?,?,?)`,
          [player.key,game.id,game.at,player.slot,player.hits,player.smashes,player.speed])
        const expired=await rows(db,`SELECT match_id FROM game_match_player WHERE user_key=?
          ORDER BY finished_ms DESC,match_id DESC LIMIT 1000 OFFSET ${HISTORY_SIZE}`,[player.key])
        if(expired.length){
          const ids=expired.map(r=>r.match_id as string)
          await db.execute(`DELETE FROM game_match_player WHERE user_key=? AND match_id IN (${marks(ids)})`,[player.key,...ids])
          for(const id of ids)stale.add(id)
        }
      }
      await removeOrphans(db,[...stale])
      return saved()
    })
  }
  get ranking():RankingStore{return this}
  rank(key:string){
    return this.transaction(async db=>{
      if(!(await rows(db,'SELECT user_key FROM game_user WHERE user_key=?',[key])).length)return
      const card={singles:blankRating(),doubles:blankRating()}
      const stats=await rows(db,'SELECT doubles,points,wins,games FROM game_rank WHERE user_key=?',[key])
      for(const {doubles,points,wins,games} of stats){
        const recent=await rows(db,`SELECT points,delta,reason FROM game_rank_event
          WHERE user_key=? AND doubles=? ORDER BY finished_ms DESC,match_id DESC LIMIT 5`,[key,doubles])
        card[doubles?'doubles':'singles']={points,games,wins,recent:recent.map(rankChange)}
      }
      return card
    })
  }
  award(game:RankedGame):Promise<Awards>{
    if(!validRanked(game))return Promise.resolve(new Map())
    return this.transaction(async db=>{
      // Serialize overlapping teams in the same order as deletion. A rematch
      // always uses the latest committed points, never the matchmaking copy.
      const keys=[...game.keys].sort(), mode=+game.doubles
      const players=await rows(db,`SELECT user_key FROM game_user WHERE user_key IN (${marks(keys)})
        AND enabled_ms<=? ORDER BY user_key FOR UPDATE`,[...keys,game.started])
      if(players.length!==keys.length)return new Map()
      const prior=await rows(db,'SELECT user_key,points,reason,delta FROM game_rank_event WHERE match_id=?',[game.id])
      if(prior.length)return new Map(prior.map(row=>[row.user_key,rankChange(row)]))
      const stats=await rows(db,`SELECT user_key,points FROM game_rank WHERE user_key IN (${marks(keys)}) AND doubles=?`,[...keys,mode])
      const points=game.keys.map(k=>stats.find(s=>s.user_key===k)?.points??START_POINTS)
      const meetings=await rows(db,`SELECT match_id FROM game_rank_event WHERE user_key IN (${marks(keys)})
        AND doubles=? AND finished_ms>=? AND reason IN ('win','loss') GROUP BY match_id
        HAVING COUNT(*)=? LIMIT ${REPEAT_LIMIT}`,[...keys,mode,game.at-REPEAT_WINDOW,keys.length])
      const awards=changes(game,points,meetings.length>=REPEAT_LIMIT)
      for(const key of keys){
        const c=awards.get(key)!, games=+counted(c), wins=+(c.reason==='win')
        await db.execute(`INSERT INTO game_rank (user_key,doubles,points,games,wins) VALUES (?,?,?,?,?)
          ON DUPLICATE KEY UPDATE points=?, games=games+?, wins=wins+?`,[key,mode,c.points,games,wins,c.points,games,wins])
        await db.execute(`INSERT INTO game_rank_event (match_id,user_key,doubles,finished_ms,points,delta,reason)
          VALUES (?,?,?,?,?,?,?)`,[game.id,key,mode,game.at,c.points,c.delta,c.reason])
        const stale=await rows(db,`SELECT match_id FROM game_rank_event WHERE user_key=? AND doubles=?
          ORDER BY finished_ms DESC,match_id DESC LIMIT 1000 OFFSET ${RANK_HISTORY}`,[key,mode])
        if(stale.length){
          const ids=stale.map(r=>r.match_id as string)
          await db.execute(`DELETE FROM game_rank_event WHERE user_key=? AND match_id IN (${marks(ids)})`,[key,...ids])
        }
      }
      return awards
    })
  }
  close(){return this.pool.end()}
}

export function configuredRecords(env:NodeJS.ProcessEnv):RecordStore|undefined {
  const mode=env.RECORDS_DRIVER||'off'
  if(mode==='off')return
  if(mode==='memory')return new MemoryRecords()
  if(mode!=='mysql')throw Error('RECORDS_DRIVER 仅支持 off、memory、mysql')
  const {MYSQL_HOST:host,MYSQL_USER:user,MYSQL_PASSWORD:password,MYSQL_DATABASE:database}=env
  const port=Number(env.MYSQL_PORT||3306)
  if(!host||!user||!password||!database||!Number.isInteger(port)||port<1||port>65535)
    throw Error('MySQL 环境变量不完整或端口无效，请核对云托管配置')
  const ca=env.MYSQL_SSL_CA?.replace(/\\n/g,'\n')
  const ssl=ca||env.MYSQL_SSL==='1'?{rejectUnauthorized:true,verifyIdentity:true,ca}:undefined
  const serverPublicKey=env.MYSQL_SERVER_PUBLIC_KEY?.trim().replace(/\\n/g,'\n')
  return new MysqlRecords({host,user,password,database,port,ssl,serverPublicKey})
}
