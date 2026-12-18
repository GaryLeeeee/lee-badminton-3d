import { metricSettings } from './metrics'
import { configuredRouter } from './router'
import { startOnline } from './online'
import { configuredRecords } from './mysql'

async function main() {
  const port = Number(process.env.PORT || 8080)
  const loopback = process.env.HOST === '127.0.0.1'
  if (!Number.isSafeInteger(port) || port < (loopback?0:1) || port > 65535) throw Error('PORT 端口无效')
  const seconds=Number(process.env.DRAIN_SECONDS??20)
  if(!Number.isInteger(seconds)||seconds<0||seconds>1800)throw Error('DRAIN_SECONDS 应为 0 到 1800 秒')
  const metrics=metricSettings(process.env)
  const records=configuredRecords(process.env)
  if(process.env.ROOM_ROUTING==='redis'&&records?.mode==='memory')throw Error('多实例战绩请使用共享 MySQL')
  const router=await configuredRouter(process.env)
  const server = await startOnline({port, loopback, appId:process.env.WECHAT_APPID || '',records,router,metrics})
    .catch(async error=>{await router?.close();throw error})
  console.log('对战服务已启动，端口 ' + server.port)
  console.log('战绩存储 '+(records?.mode??'off'))
  console.log('房间路由 '+(router?'redis':'local'))
  const stop = () => {
    console.log('正在排空对局，最多等待 '+seconds+' 秒')
    void server.retire(seconds*1000)
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}
main().catch(e => { console.error(e.message); process.exitCode = 1 })
