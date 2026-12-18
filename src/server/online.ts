import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import { WebSocketServer } from 'ws'
import { Hub } from './hub'
import { FRIEND_VERSION } from '../game/protocol'
import type { RecordStore } from './records'

type Common = { port: number; grace?: number; standInMs?: number; records?:RecordStore }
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
  const { port, preview, appId } = options
  const demo = preview !== undefined
  if (!demo && !/^wx[0-9a-z]{16}$/.test(appId)) throw Error('请为云托管服务配置 WECHAT_APPID')
  const bind = demo || options.loopback ? '127.0.0.1' : '0.0.0.0'
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'GET' && req.url === '/healthz') {
      res.writeHead(200, {'Content-Type':'text/plain','X-Badminton-Version':FRIEND_VERSION,
        'X-Badminton-Features':options.records?'nicknames,records':'nicknames',
        'X-Badminton-Records':options.records?.mode??'off'}).end('ok')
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
  const hub = new Hub({mode:'friends', grace:options.grace, standInMs:options.standInMs,records:options.records})
  server.on('upgrade', (req, socket, head) => {
    const deny = (status: string) => socket.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\n\r\n')
    const previewId=demo && req.url?.match(/^\/play\?preview=([a-f0-9]{32})$/)?.[1]
    if (req.method !== 'GET' || (req.url !== '/play' && !previewId)) return deny('404 Not Found')
    const principal = demo ? previewId||undefined : identify(req, appId)
    if (demo) {
      const expected = '127.0.0.1:' + address.port
      if (req.headers.host !== expected || req.headers.origin !== 'http://' + expected) return deny('403 Forbidden')
    } else if (!principal) return deny('403 Forbidden')
    if (hub.clients.size >= 48) return deny('503 Service Unavailable')
    if (principal && [...hub.clients].filter(c => c.principal === principal).length >= 3) return deny('429 Too Many Requests')
    sockets.handleUpgrade(req, socket, head, ws => hub.connect(ws, false, principal))
  })
  return {
    port:address.port, hub,
    close:async() => {
      hub.close()
      sockets.close()
      await Promise.all([hub.drain(),new Promise<void>(resolve=>{
        server.close(() => resolve())
        server.closeAllConnections()
      })])
      await options.records?.close()
    }
  }
}
