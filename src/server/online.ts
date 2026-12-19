import { setTimeout as delay } from 'node:timers/promises'
import { ServiceMetrics, type CostSettings } from './metrics'
import type { RoomRouter } from './router'
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import { WebSocketServer } from 'ws'
import { Hub } from './hub'
import { FRIEND_VERSION } from '../game/protocol'
import type { RecordStore } from './records'

type Common = { port: number; grace?: number; standInMs?: number; records?:RecordStore; router?:RoomRouter; metrics?:CostSettings }
type Options = Common & (
  | { appId: string; preview?: never; loopback?: boolean }
  | { preview: string; appId?: never }
)

// Only trust these headers behind the WeChat gateway, with public ingress disabled.
// Keep OpenIDs out of player names, room messages, reconnect tokens and logs.
function identify(req: IncomingMessage, appId: string) {
  const id = req.headers['x-wx-openid']
  if (req.headers['x-wx-appid'] !== appId || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{6,128}$/.test(id)) return
  return createHash('sha256').update(appId+'\0'+id).digest('hex')
}

export async function startOnline(options: Options) {
  const { port, preview, appId,router } = options
  const demo = preview !== undefined
  if (!demo && !/^wx[0-9a-z]{16}$/.test(appId)) throw Error('请为云托管服务配置 WECHAT_APPID')
  const bind = demo || options.loopback ? '127.0.0.1' : '0.0.0.0'
  const hub = new Hub({mode:'friends',grace:options.grace,standInMs:options.standInMs,records:options.records,slot:router?.slot})
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'GET' && req.url === '/healthz') {
      res.writeHead(200, {'Content-Type':'text/plain','X-Badminton-Version':FRIEND_VERSION,
        'X-Badminton-Features':options.records?'nicknames,records,arena,outfits':'nicknames,arena,outfits',
        'X-Badminton-Routing':router?'redis':'local',
        'X-Badminton-Records':options.records?.mode??'off'}).end('ok')
    } else if (req.method==='GET'&&req.url==='/readyz') {
      res.writeHead(hub.accepting?200:503).end(hub.accepting?'ok':'draining')
    } else if (demo && req.url === '/' && req.method === 'GET') {
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(preview)
    } else {
      res.writeHead(404).end()
    }
  })
  const sockets = new WebSocketServer({noServer:true, perMessageDeflate:false, maxPayload:2048, clientTracking:false})
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, bind, () => { server.off('error', reject); resolve() })
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('无法监听对战端口')
  const metrics=options.metrics&&new ServiceMetrics(hub,options.metrics)
  server.on('upgrade', (req, socket, head) => {
    const deny = (status: string) => socket.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\n\r\n')
    const previewId=demo && req.url?.match(/^\/play\?preview=([a-f0-9]{32})$/)?.[1]
    if (req.method !== 'GET' || (req.url !== '/play' && !previewId)) return deny('404 Not Found')
    const principal = demo ? previewId||undefined : identify(req, appId)
    if (demo) {
      const expected = '127.0.0.1:' + address.port
      if (req.headers.host !== expected || req.headers.origin !== 'http://' + expected) return deny('403 Forbidden')
    } else if (!principal) return deny('403 Forbidden')
    if ((router?.size??hub.clients.size)>=48||(router&&!router.active)) return deny('503 Service Unavailable')
    if (principal && (router?.connections(principal)??[...hub.clients].filter(c => c.principal === principal).length)>=3)
      return deny('429 Too Many Requests')
    sockets.handleUpgrade(req,socket,head,ws=>{
      if(metrics&&'bytesWritten' in socket&&typeof socket.bytesWritten==='number')metrics.watch(socket as import('node:net').Socket)
      if(router&&principal)router.connect(ws,principal)
      else hub.connect(ws,false,principal)
    })
  })
  let closing:Promise<void>|undefined
  const close=()=>closing??=(async()=>{
    metrics?.close()
    hub.close()
    sockets.close()
    await Promise.all([hub.drain(),new Promise<void>(resolve=>{
      server.close(()=>resolve())
      server.closeAllConnections()
    })])
    await router?.close()
    await options.records?.close()
  })()
  await router?.attach(hub,()=>{
    console.error('实例路由连接已中断，停止接收对局')
    void close()
  })
  return {
    port:address.port,hub,close,
    async retire(ms:number){
      hub.beginDrain()
      const until=Date.now()+ms
      await router?.drain()
      while(!closing&&(hub.playing||router?.forwarding)&&Date.now()<until)await delay(150)
      await close()
    }
  }
}
