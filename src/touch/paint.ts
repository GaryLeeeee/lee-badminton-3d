import type { TouchGame } from './game'
import type { Action, Layout, Target, Rect } from './layout'

export const ink = '#0a213e', lime = '#d3ff42', white = '#ffffff', ice = '#b5d7f2'
export const glass = 'rgba(7,29,57,.84)'
export const tau = Math.PI * 2
type Color = string | CanvasGradient
type Align = 'center' | 'left' | 'right'
export type Icon = 'back' | 'next' | 'close' | 'sound' | 'muted' | 'play' | 'pause' | 'settings' | 'edit' |
  'help' | 'single' | 'double' | 'sun' | 'sunset' | 'moon' | 'home' | 'restart' | 'check' |
  'auto' | 'smash' | 'drop' | 'clear' | 'dash' | 'feather' | 'trophy' | 'megaphone' |
  'target' | 'star' | 'lock' | 'chart' | 'shirt'

export class Paint {
  targets: Target[] = []
  social?:Rect & {canvas:HTMLCanvasElement}
  constructor(readonly c: CanvasRenderingContext2D, readonly g: TouchGame, readonly l: Layout) {}
  target(action: Action, x: number, y: number, w: number, h: number, circle = false) {
    this.targets.push({action, x, y, w, h, circle})
  }
  rect(x: number, y: number, w: number, h: number, r: number, fill: Color, border?: Color, line = 1) {
    const c = this.c
    r = Math.min(w / 2, h / 2, r)
    c.beginPath()
    c.moveTo(x + r, y)
    c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r)
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r)
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y)
    c.closePath()
    c.fillStyle = fill; c.fill()
    if (border) { c.strokeStyle = border; c.lineWidth = line; c.stroke() }
  }
  dot(x: number, y: number, radius: number, fill?: Color, stroke?: Color, line = 1, a = 0, b = tau) {
    const c = this.c
    c.beginPath(); c.arc(x, y, radius, a, b)
    if (fill) { c.fillStyle = fill; c.fill() }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke() }
  }
  poly(points: number[], fill?: Color, stroke?: Color, line = 2) {
    const c = this.c
    c.beginPath(); c.moveTo(points[0], points[1])
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
    if (fill) { c.closePath(); c.fillStyle = fill; c.fill() }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke() }
  }
  text(str: string | number, x: number, y: number, size: number, color = white, align: Align = 'center', heavy = true, maxWidth?: number) {
    const c = this.c
    c.font = (heavy ? 'bold ' : '') + size + 'px sans-serif'
    c.fillStyle = color
    c.textAlign = align; c.textBaseline = 'middle'
    // Leave suffixes visible even when native canvases ignore fillText's maxWidth.
    const width = maxWidth && c.measureText(String(str)).width
    if (maxWidth && width && width>maxWidth) {
      c.save(); c.translate(x,y); c.scale(maxWidth/width,1)
      c.fillText(String(str),0,0); c.restore()
    } else c.fillText(String(str), x, y)
  }
  icon(which: Icon, x: number, y: number, size: number, col = white) {
    const c = this.c
    c.save(); c.translate(x, y); c.scale(size / 24, size / 24)
    c.lineJoin = 'round'; c.lineCap = 'round'
    const stroke = (pts: number[], line = 2.15) => this.poly(pts, undefined, col, line)
    const fill = (pts: number[]) => this.poly(pts, col)
    const arc = (x: number, y: number, r: number, start = 0, end = tau) =>
      this.dot(x, y, r, undefined, col, 2.1, start, end)
    switch (which) {
      case 'shirt':
        stroke([-4,-9,-10,-6,-8,-1,-6,-2,-6,9,6,9,6,-2,8,-1,10,-6,4,-9,0,-5,-4,-9],2.1)
        stroke([-5,6,5,6],1.4);break
      case 'target':
        arc(0,0,9.2,.05,4.93);arc(0,0,5,.08,4.98)
        stroke([0,0,8.5,-8.5]);fill([4,-4,4,-8,8,-12,8,-8,12,-8,8,-4]);break
      case 'star':
        fill([0,-11,3.3,-3.7,11,-3,5,2.2,6.7,10,0,6,-6.7,10,-5,2.2,-11,-3,-3.3,-3.7]);break
      case 'lock':
        arc(0,-3,5,Math.PI,tau);this.rect(-8,-3,16,13,3,col);break
      case 'chart':
        for(let i=0;i<3;i++)this.rect(-9+i*7,1-i*5,4.3,8+i*5,1.4,col)
        break
      case 'back': case 'next':
        if (which === 'back') c.scale(-1, 1)
        stroke([-3, -6, 3, 0, -3, 6], 2.6); break
      case 'close': stroke([-6,-6,6,6]); stroke([6,-6,-6,6]); break
      case 'edit':
        stroke([-8,8,-7,3,4,-8,8,-4,-3,7,-8,8],1.9)
        stroke([1,-5,5,-1],1.9); stroke([1,8,8,8],1.9); break
      case 'pause':
        this.rect(-6.6,-7.5,4.5,15,1.3,col); this.rect(2.1,-7.5,4.5,15,1.3,col); break
      case 'play': fill([-6,-9,9,0,-6,9]); break
      case 'check': stroke([-8,0,-2,6,9,-7], 3); break
      case 'megaphone':
        fill([-10,-4,-5,-4,5,-9,5,7,-5,3,-10,3])
        stroke([-7,3,-5,9,-2,9,-3.5,3],1.9)
        stroke([8,-1,11,-1],1.8); stroke([8,-5,10,-7],1.8); stroke([8,3,10,5],1.8)
        break
      case 'sound': case 'muted':
        fill([-10,-4,-6,-4,0,-9,0,9,-6,4,-10,4])
        if (which === 'muted') { stroke([4,-3,10,3]); stroke([4,3,10,-3]) }
        else { arc(0,0,5.5,-.69,.69); arc(0,0,10,-.76,.76) }
        break
      case 'settings':
        for (const [a,b] of [[-3,-6],[4,0],[-1,6]]) {
          stroke([-9,b,a-2,b]); stroke([a+2,b,9,b]); this.dot(a,b,2.35,col)
        }
        break
      case 'help': arc(0,0,9.4); this.text('?',0,.6,16,col); break
      case 'single': case 'double':
        if (which === 'double') {
          c.translate(-3.7,0)
          arc(8,-4,3.1,-1.27,1.2)
          arc(8,8,6,-1.31,-.08)
        }
        arc(0,-4.4,3.7); arc(0,8.8,6.9,-3.06,-.08)
        break
      case 'sun': case 'sunset':
        if (which === 'sunset') { arc(0,3,5,Math.PI,tau); stroke([-10,4,10,4]); stroke([-5,8,5,8]) }
        else arc(0,0,4.25)
        for (let j = 0; j < 8; j++) {
          c.rotate(tau / 8)
          if (which === 'sun' || j < 2 || j > 4) stroke([0,-7.5,0,-10])
        }
        break
      case 'moon':
        c.beginPath(); c.moveTo(0,-10); c.bezierCurveTo(-14,-7,-10,14,5,9)
        c.lineTo(10,4); c.bezierCurveTo(-1,5,-3,-4,0,-10); c.fillStyle=col; c.fill()
        this.dot(6,-6,1.8,col); break
      case 'dash': stroke([-8,6,-1,-1,-8,-8],3);stroke([0,6,7,-1,0,-8],3);break
      case 'clear': case 'drop': case 'smash': {
        c.lineWidth=2.2; c.strokeStyle=col; c.beginPath()
        if (which === 'smash') {
          c.moveTo(-8,-7); c.lineTo(9,7); c.stroke()
          stroke([-8,-1,-1,5]); stroke([2,7,9,7,9,0])
        } else if (which === 'drop') {
          c.moveTo(-10,-3); c.quadraticCurveTo(5,-9,6,8); c.stroke()
          stroke([1,4,6,9,11,4])
        } else {
          c.moveTo(-10,7); c.quadraticCurveTo(-7,-7,9,-6); c.stroke()
          stroke([4,-10,10,-6,5,-1])
        }
        break
      }
      case 'feather': case 'auto':
        c.rotate(.76)
        fill([-9,-10,-3,-9,-1,4,-5,4]); fill([-2,-10,2,-10,1,4,-.2,4]); fill([3,-9,9,-10,5,4,2,4])
        this.dot(0,6.3,4.3,col,undefined,1,0,Math.PI); break
      case 'home': stroke([-10,0,0,-9,10,0]); stroke([-7,-2,-7,8,-2,8,-2,2,2,2,2,8,7,8,7,-2]);break
      case 'restart': arc(0,0,8.3,-2.52,2.91); stroke([-7,-10,-7,-4,-1,-4]); break
      case 'trophy':
        fill([-6,-9,6,-9,5,0,0,5,-5,0]);stroke([-6,-7,-10,-7,-9,-2,-4,1])
        stroke([6,-7,10,-7,9,-2,4,1]);stroke([0,3,0,9]);stroke([-5,9,5,9]);break
    }
    c.restore()
  }
  round(action: Action, icon: Icon, x: number, y: number, r = 20, bg = glass, color = white) {
    this.target(action, x-r-4, y-r-4, r*2+8, r*2+8, true)
    this.dot(x, y, r, this.g.isDown(action) ? '#2e6da9' : bg, 'rgba(204,240,255,.30)')
    this.icon(icon, x, y, r*1.02, color)
  }
  button(action: Action, label: string, x: number, y: number, w: number, h: number,
         bright = false, icon?: Icon, size = 17) {
    this.target(action,x,y,w,h)
    const down = this.g.isDown(action)
    const fg = bright ? ink : white
    const offset = down ? 2 : 0
    if (bright) this.rect(x,y+3,w,h,14,'#71ad27')
    this.rect(x,y+offset,w,h,bright?14:11,
      bright ? down ? '#b6ec35' : lime : down ? '#2a5d96' : '#193c64',
      bright ? '#eaff9b' : '#42678c')
    const mid = y+h/2+offset
    if (icon) this.icon(icon,x+w/2-label.length*size/2-6,mid,size+3,fg)
    this.text(label,x+w/2+(icon?13:0),mid+.5,size,fg)
  }
  panel(w: number, h: number, title: string, subtitle: string, close?: Action) {
    const {full} = this.l
    const x = (this.l.w-w)/2, y = (this.l.h-h)/2
    this.rect(full.x,full.y,full.w,full.h,0,'rgba(1,14,39,.60)')
    const grad = this.c.createLinearGradient(x,y,x+w*.25,y+h)
    grad.addColorStop(0,'#103867'); grad.addColorStop(1,'#081e3d')
    this.rect(x,y+6,w,h,21,'rgba(3,12,34,.28)')
    this.rect(x,y,w,h,21,grad,'#4978a0',1.3)
    this.rect(x+22,y+20,4,19,2,lime)
    this.text(title,x+36,y+30,21,white,'left')
    this.text(subtitle,x+36+title.length*21+12,y+32,11,'#8bc0ed','left')
    if (close) this.round(close,'close',Math.min(x+w-30,this.l.panelCloseX),y+29,16,'#21496e')
    return {x,y,w,h}
  }
}
