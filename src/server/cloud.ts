import { startOnline } from './online'

async function main() {
  const port = Number(process.env.PORT || 8080)
  const loopback = process.env.HOST === '127.0.0.1'
  if (!Number.isSafeInteger(port) || port < (loopback?0:1) || port > 65535) throw Error('PORT 端口无效')
  const server = await startOnline({port, loopback, appId:process.env.WECHAT_APPID || ''})
  console.log('对战服务已启动，端口 ' + server.port)
  const stop = () => { void server.close() }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}
main().catch(e => { console.error(e.message); process.exitCode = 1 })
