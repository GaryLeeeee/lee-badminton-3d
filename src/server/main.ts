import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { startServer } from './http'
import { adapters } from './discovery'
import { PORT } from '../game/protocol'

async function main(){
  const arg=process.argv.find(s=>s.startsWith('--port='))?.split('=')[1]
  const preferred=Number(arg||PORT)
  let instance:Awaited<ReturnType<typeof startServer>>|undefined
  for(let i=0;i<25;i++) {
    try{
      instance=await startServer(preferred+i,join(__dirname,'public'),!process.argv.includes('--no-discovery'))
      break
    }catch(e:any){
      if(e.code!=='EADDRINUSE'||arg)throw e
    }
  }
  if(!instance)throw Error('未找到可用端口')
  const local='http://127.0.0.1:'+instance.port+'/'
  console.log('FEATHER_READY '+local)
  console.log('飞羽对决 · 电脑端')
  console.log('本机游戏   '+local)
  for(const a of adapters())console.log('局域网     http://'+a.ip+':'+instance.port+'/')
  console.log('联机时请保持此窗口打开。按 Ctrl+C 结束。')
  const stop=()=>{instance!.close().finally(()=>process.exit(0))}
  process.once('SIGTERM',stop);process.once('SIGINT',stop)
  if(process.argv.includes('--parent')){process.stdin.on('end',stop);process.stdin.resume()}
  if(process.argv.includes('--open')){
    const cmd=process.platform==='darwin'?'open':process.platform==='win32'?'cmd.exe':'xdg-open'
    const proc=spawn(cmd,process.platform==='win32'?['/d','/s','/c','start','',local]:[local],{detached:true,stdio:'ignore'})
    proc.on('error',()=>console.log('请用浏览器打开 '+local));proc.unref()
  }
}
main().catch(e=>{console.error(e?.message||e);process.exit(1)})
