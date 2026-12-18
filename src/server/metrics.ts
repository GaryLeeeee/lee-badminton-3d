import { monitorEventLoopDelay } from 'node:perf_hooks'
import type { Hub } from './hub'

export type CostSettings={interval:number;instance:number;egress:number;warn:number}
export function metricSettings(env:NodeJS.ProcessEnv):CostSettings{
  const interval=Number(env.METRICS_SECONDS??60)
  const instance=Number(env.INSTANCE_CNY_PER_HOUR??0)
  const egress=Number(env.EGRESS_CNY_PER_GIB??0)
  const warn=Number(env.WARN_CNY_PER_HOUR??0)
  if(!Number.isInteger(interval)||interval<1||interval>3600)throw Error('METRICS_SECONDS 应为 1 到 3600 秒')
  if(![instance,egress,warn].every(n=>Number.isFinite(n)&&n>=0)||warn&&!(instance||egress))
    throw Error('请检查每小时成本、出网单价和费用预警阈值')
  return {interval,instance,egress,warn}
}
export function estimate(settings:CostSettings,bytes:number,seconds:number){
  if(!(settings.instance||settings.egress))return {}
  const rate=settings.instance+settings.egress*bytes/1024**3*3600/seconds
  return {estimatedCnyHour:Number(rate.toFixed(4)),aboveBudget:settings.warn>0&&rate>=settings.warn}
}

// Sample actual edge traffic once, even when a room runs on another worker.
// No addresses, room codes, request contents or per-player labels are logged.
export class ServiceMetrics {
  private sockets=new Map<{bytesWritten:number},number>()
  private departed=0
  private lag=monitorEventLoopDelay({resolution:10})
  private last=performance.now()
  private timer:ReturnType<typeof setInterval>
  constructor(private hub:Hub,private settings:CostSettings){
    this.lag.enable()
    this.timer=setInterval(()=>this.report(),settings.interval*1000)
    this.timer.unref()
  }
  watch(socket:{bytesWritten:number;once(event:'close',fn:()=>void):unknown}){
    this.sockets.set(socket,0)
    socket.once('close',()=>{
      this.departed+=socket.bytesWritten-(this.sockets.get(socket)??0)
      this.sockets.delete(socket)
    })
  }
  private report(){
    const now=performance.now(), seconds=(now-this.last)/1000
    let bytes=this.departed
    this.departed=0
    for(const [socket,prev] of this.sockets){
      bytes+=socket.bytesWritten-prev
      this.sockets.set(socket,socket.bytesWritten)
    }
    const {hub}=this
    const bill=estimate(this.settings,bytes,seconds)
    const sample={event:'game_metrics',seconds:Number(seconds.toFixed(1)),edgeConnections:this.sockets.size,
      rooms:hub.tables.size,playing:hub.playing,queued:hub.queue.size,draining:!hub.accepting,
      ...hub.counters,egressBytes:bytes,loopP99Ms:Number((this.lag.percentile(99)/1e6).toFixed(2)),
      rssMiB:Math.round(process.memoryUsage().rss/1024**2),...bill}
    console.log(JSON.stringify(sample))
    if(bill.aboveBudget)console.warn(JSON.stringify({event:'game_cost_warning',estimatedCnyHour:bill.estimatedCnyHour,
      thresholdCnyHour:this.settings.warn}))
    this.lag.reset()
    this.last=now
  }
  close(){
    clearInterval(this.timer)
    this.lag.disable()
    this.sockets.clear()
  }
}
