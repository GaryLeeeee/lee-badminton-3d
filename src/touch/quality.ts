import type { Preferences } from './preferences'

export type Detail=0|1|2

// Hardware hints select a baseline. Only sustained slow in-game frames
// downgrade auto mode; home, menus, background and countdown don't count.
export class MobileQuality {
  private constrained=false
  private lowDevice=false
  private slow=false
  private elapsed=0
  private frames=0
  constructor(private prefs:Pick<Preferences,'graphics'>) {}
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
      if(this.frames/this.elapsed<28)this.slow=true
      this.reset()
    }
  }
}
