import type { Preferences } from './preferences'
import type { FrameRate } from './host'

export type Detail=0|1|2

// For hosts without a native rate limit, keep fractional frame deadlines
// so 45 FPS on a 60 Hz display doesn't round down to 30. Allow for a coarse
// clock and discard missed frames after a stall instead of drawing a burst.
export class FramePacer {
  private next?:number
  reset(){this.next=undefined}
  due(now:number,fps:FrameRate){
    const period=1000/fps
    const remaining=(this.next??now)-now
    if(remaining>2 && remaining<=period+2)return false
    // Keep a little timing slack on late callbacks instead of repeatedly
    // resetting the clock when a 59.94 Hz display falls behind 60 FPS.
    const carry=remaining<=2 && remaining>=-2*period?Math.max(remaining,-.75*period):0
    this.next=now+period+carry
    return true
  }
}

// Hardware hints select a baseline. Only sustained slow in-game frames
// downgrade auto mode; home, menus, background and countdown don't count.
export class MobileQuality {
  private constrained=false
  private lowDevice=false
  private slow=false
  private elapsed=0
  private frames=0
  constructor(private prefs:Pick<Preferences,'graphics'|'frameRate'>) {}
  get level():Detail {
    if(this.constrained||this.prefs.graphics==='low')return 0
    if(this.prefs.graphics==='high')return 2
    return this.lowDevice||this.slow?0:1
  }
  device(level:number){this.lowDevice=level===3}
  pressure(){this.constrained=true}
  reset(){this.elapsed=this.frames=0}
  sample(dt:number) {
    if(this.level!==1||dt<=0||dt>.2)return
    this.elapsed+=dt;this.frames++
    if(this.frames>=90){
      if(this.frames/this.elapsed<this.prefs.frameRate*.8)this.slow=true
      this.reset()
    }
  }
}
