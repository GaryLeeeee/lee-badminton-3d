import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { join, extname } from 'node:path'
import { networkInterfaces } from 'node:os'
import { WebSocketServer } from 'ws'
import { Hub } from './hub'
import { cleanIP } from './discovery'
import { privateHost } from '../game/protocol'
const types:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'}
export function startServer(port:number,assets:string,udp=true,grace=18000,bind='0.0.0.0'){
  const files=new Map<string,{mime:string;body:Buffer}>()
  function index(dir:string,base:string) {
    for(const entry of readdirSync(dir,{withFileTypes:true})){
      const path=join(dir,entry.name), url=base+'/'+entry.name
      const mime=types[extname(path)]
      if(entry.isDirectory())index(path,url)
      if(entry.isFile()&&mime)files.set(url,{mime,body:readFileSync(path)})
    }
  }
  index(assets,'')
  function allowed(host:string|undefined,ip?:string){
    if(!host||!privateHost(cleanIP(ip)))return false
    try{
      const h=new URL('http://'+host).hostname
      return h==='localhost'||h==='127.0.0.1'||Object.values(networkInterfaces()).flat().some(a=>a?.address===h)
    }catch{return false}
  }
  const http=createServer((req,res)=>{
    if(!allowed(req.headers.host,req.socket.remoteAddress)){res.writeHead(403);res.end();return}
    const path=req.url?.split('?')[0]
    const file=files.get(path==='/'?'/index.html':path||'')
    if(!file||!['HEAD','GET'].includes(req.method||'')){res.writeHead(404);res.end();return}
    res.writeHead(200,{
      'Content-Type':file.mime,'Cache-Control':'no-cache','Content-Length':file.body.length,
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws:; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    })
    res.end(req.method==='HEAD'?undefined:file.body)
  })
  const sockets=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:8192,clientTracking:false})
  return new Promise<{port:number;hub:Hub;close:()=>Promise<void>}>((resolve,reject)=>{
    http.on('error',reject)
    http.listen(port,bind,()=>{
      const addr=http.address()
      if(!addr||typeof addr==='string')return reject(Error('无法监听局域网端口'))
      const hub=new Hub({mode:'lan',port:addr.port,discovery:udp,grace})
      http.on('upgrade',(req,socket,head)=>{
        const ip=cleanIP(req.socket.remoteAddress),local=ip==='127.0.0.1'||ip===cleanIP(req.socket.localAddress)
        if(req.url!=='/play'||!allowed(req.headers.host,ip)||hub.clients.size>=48){socket.destroy();return}
        if(req.headers.origin) {
          try{
            const origin=new URL(req.headers.origin)
            if(origin.protocol!=='http:'||!(origin.host===req.headers.host||['localhost','127.0.0.1'].includes(origin.hostname))) {socket.destroy();return}
          }catch{socket.destroy();return}
        }
        sockets.handleUpgrade(req,socket,head,ws=>hub.connect(ws,local))
      })
      resolve({port:addr.port,hub,close:()=>new Promise<void>(finish=>{
        hub.close();sockets.close();http.close(()=>finish());http.closeAllConnections()
      })})
    })
  })
}
