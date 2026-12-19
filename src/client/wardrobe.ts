import { catalog, choices, originals, parts, type Fitting, type Outfit, type Part } from '../game/outfit'
import type { Seat } from '../game/model'
import { badge } from '../visuals/badges'
import { button, icon, square } from './ui'

export function portraits(root:HTMLElement,local:Outfit,me:number,seats?:readonly (Seat|null)[]){
  for(const canvas of root.querySelectorAll<HTMLCanvasElement>('canvas[data-portrait]')){
    const i=Number(canvas.dataset.portrait)
    const o=seats?.[i]?.outfit??(i===me?local:originals[i])
    const title=parts.map(key=>catalog[key][o[key]+1]).join(' · ')
    canvas.setAttribute('aria-label',title)
    canvas.title=title
    const c=canvas.getContext('2d')!
    c.clearRect(0,0,144,144)
    badge(c,'player',i,o,72,72,138)
  }
}

export function wardrobe(){
  const rows=parts.map(key=>`<div class="wear-row" role="group" aria-label="${catalog[key][0]}">
    <strong>${catalog[key][0]}</strong>${choices.map(i=>`
    <button data-act="wear-${key}-${i}" data-part="${key}" data-id="${i}">
      <canvas width="120" height="120" aria-hidden="true"></canvas>${catalog[key][i+1]}${icon('Check',14,3)}
    </button>`).join('')}</div>`).join('')
  return `<div class="closet" role="dialog" aria-modal="true" aria-label="球员装扮">
    <div class="turn-area" id="turn-model" aria-hidden="true"></div>
    <div class="wear-tools">
      <div>${square('wear-left','向左转','ChevronLeft')}<button data-act="wear-front">回到正面</button>${square('wear-right','向右转','ChevronRight')}</div>
      <div><button data-act="wear-blue">蓝队预览</button><button data-act="wear-orange">橙队预览</button></div>
    </div>
    <section class="panel closet-panel">
      <div class="panel-title"><div><small>PLAYER STYLE</small><h2>球员装扮</h2></div>${square('dismiss','取消装扮','X')}</div>
      ${rows}
      <p class="wear-note">拖动球员查看全身。装扮保存在本机，不影响比赛属性。</p>
      <div class="actions">${button('wear-reset','恢复默认','RotateCcw','neutral')}${button('wear-save','保存装扮','Check')}</div>
    </section></div>`
}

export function syncPicker(root:HTMLElement,model:Fitting){
  const {seat,draft}=model
  for(const btn of root.querySelectorAll<HTMLButtonElement>('[data-part]')){
    const key=btn.dataset.part as Part,id=Number(btn.dataset.id)
    const c=btn.querySelector('canvas')!.getContext('2d')!
    c.clearRect(0,0,120,120)
    badge(c,key,seat,{...draft,[key]:id},60,60,114)
    btn.setAttribute('aria-pressed',String(draft[key]===id))
  }
  for(const [i,team] of ['blue','orange'].entries())
    root.querySelector('[data-act="wear-'+team+'"]')?.setAttribute('aria-pressed',String(i===seat%2))
}
export function enableFitting(root:HTMLElement,model:Fitting){
  syncPicker(root,model)
  const turn=root.querySelector<HTMLElement>('#turn-model')!
  let start=0
  turn.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return
    turn.setPointerCapture(e.pointerId)
    start=e.clientX
  }
  turn.onpointermove=e=>{
    if(!turn.hasPointerCapture(e.pointerId))return
    model.turn((e.clientX-start)*Math.PI*2/turn.clientWidth)
    start=e.clientX
  }
}
