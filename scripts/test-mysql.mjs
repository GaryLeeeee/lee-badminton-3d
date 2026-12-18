// Start a private disposable MySQL 8 server. No user options, existing
// database, credentials or TCP listener are used by these tests.
import {build} from 'esbuild'
import {existsSync, mkdtempSync, realpathSync, rmSync} from 'node:fs'
import {execFileSync, spawn} from 'node:child_process'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {once} from 'node:events'
import {createConnection} from 'mysql2/promise'

const binary=process.env.MYSQLD || (existsSync('/usr/local/mysql/bin/mysqld')?'/usr/local/mysql/bin/mysqld':'mysqld')
const dir=realpathSync(mkdtempSync(join(tmpdir(),'feather-')))
const socketPath=join(dir,'test.sock')
const args=['--no-defaults','--datadir='+join(dir,'data'),'--secure-file-priv=NULL','--skip-log-bin',
  '--skip-networking','--mysqlx=0','--socket='+socketPath,'--pid-file='+join(dir,'test.pid'),'--log-error='+join(dir,'run.log')]
let server,done
try{
  execFileSync(binary,[...args,'--initialize-insecure'],{cwd:dir,stdio:'inherit',timeout:60000})
  server=spawn(binary,args,{cwd:dir,stdio:'inherit'})
  done=once(server,'exit')
  for(let attempt=0;;attempt++){
    if(server.exitCode!==null||attempt>=200)throw Error('临时 MySQL 启动失败')
    try{
      const db=await createConnection({socketPath,user:'root',connectTimeout:500})
      await db.end()
      break
    }catch{await delay(100)}
  }
  const outfile='test-results/records.test.cjs'
  await build({entryPoints:['tests/records.test.ts'],platform:'node',bundle:true,format:'cjs',target:'node20',outfile,sourcemap:'inline'})
  const tests=spawn(process.execPath,['--enable-source-maps','--test',outfile],{
    env:{...process.env,FEATHER_MYSQL_TEST_DIR:dir},stdio:'inherit'})
  process.exitCode=(await once(tests,'exit'))[0]??1
}finally{
  if(server&&server.exitCode===null)server.kill('SIGTERM')
  await done
  rmSync(dir,{recursive:true,force:true})
}
