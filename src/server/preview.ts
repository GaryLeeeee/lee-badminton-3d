import { readFileSync } from 'node:fs'
import { startOnline } from './online'
import { MemoryRecords } from './records'

// This entry is never used by the cloud image.
startOnline({port:Number(process.env.PORT || 0), preview:readFileSync('dist/touch.html','utf8'),records:new MemoryRecords()}).then(server => {
  console.log('请在两个至四个窗口打开 http://127.0.0.1:' + server.port + '/ 测试好友对战。按 Ctrl+C 退出。')
  process.once('SIGINT', () => void server.close())
  process.once('SIGTERM', () => void server.close())
}).catch(e => { console.error(e.message); process.exitCode = 1 })
