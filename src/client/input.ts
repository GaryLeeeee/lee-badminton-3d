import {emptyInput,sideOf,type Input, type Shot} from '../game/model'
const hot:Record<string,Shot>={Space:'auto',KeyJ:'clear',KeyK:'drop',KeyL:'smash',KeyI:'smash'}
const hot2:Record<string,Shot>={Enter:'auto',NumpadEnter:'auto',Comma:'clear',Period:'drop',Slash:'smash',Numpad1:'clear',Numpad2:'drop',Numpad3:'smash',KeyM:'smash',Numpad0:'smash'}
const dirs=['KeyA','KeyD','KeyW','KeyS']
const arrows=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown']
export class Keyboard {
  keys=new Set<string>()
  private states=[emptyInput(),emptyInput()]
  second=-1
  private assist=true
  constructor(private send:(which:number,input:Input)=>void){}
  setup(second:number,assist:boolean){
    this.second=second;this.assist=assist
    this.states=[emptyInput(),emptyInput()];this.reset()
  }
  event(e:KeyboardEvent,down:boolean){
    if(e.altKey||e.ctrlKey||e.metaKey)return
    const code=e.code,dual=this.second!==-1
    const right=arrows.includes(code)||!!hot2[code]||code==='ShiftRight'
    if(!right&&!dirs.includes(code)&&!hot[code]&&code!=='ShiftLeft')return
    e.preventDefault()
    if(e.repeat)return
    const actor=dual&&right?1:0, input=this.states[actor]
    if(down){
      this.keys.add(code)
      const hit=hot[code]||hot2[code]
      if(hit){
        input.hit=hit;input.seq++
        input.feint=code==='KeyI'||code==='KeyM'||code==='Numpad0'
      }
      if(code.startsWith('Shift'))input.dash++
    }else{
      this.keys.delete(code)
      if(input.hit===(hot[code]||hot2[code])){input.hit='';delete input.feint}
    }
    this.flush(actor)
  }
  setAssist(on:boolean){this.assist=on;this.flush(0);if(this.second!==-1)this.flush(1)}
  private flush(actor:number) {
    const input=this.states[actor]
    const pressed=(j:number)=>Number(actor===1?this.keys.has(arrows[j]):
      this.keys.has(dirs[j])||this.second===-1&&this.keys.has(arrows[j]))
    const dir=actor===1?sideOf(this.second):1
    input.x=(pressed(1)-pressed(0))*dir;input.z=(pressed(3)-pressed(2))*dir
    input.assist=this.assist
    this.send(actor,{...input})
  }
  heartbeat(){this.flush(0)}
  reset(){
    this.keys.clear()
    for(const state of this.states){state.hit='';delete state.feint}
    this.flush(0);if(this.second!==-1)this.flush(1)
  }
}
