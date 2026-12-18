import type { Connector, RecoveryStore } from '../online/client'
import type { WinTotals } from '../game/records'

// Coordinates are logical pixels. Only the adapter knows how its host
// allocates canvases, dispatches contacts or persists an object.
export type Contact = { id: number; x: number; y: number }
export type TouchPhase = 'start' | 'move' | 'end' | 'cancel'
export type FrameRate = 30 | 45 | 60
export type Bounds = { left: number; top: number; right: number; bottom: number }
export type ShareCard = {title:string;query:string}
export type LaunchQuery = Record<string,unknown>
export type Surface=HTMLCanvasElement & { pollContext?:(gl:WebGLRenderingContext|WebGL2RenderingContext)=>void }
export type Screen = {
  width: number; height: number; pixelRatio: number
  safeArea?: Bounds; menu?: Bounds
}
export type GameEvents = {
  touch: (phase: TouchPhase, contacts: Contact[]) => void
  resize: () => void
  visibility: (visible: boolean, keepSocket?: boolean) => void
  interrupt: () => void
  audioResume:()=>void
  memoryWarning:()=>void
  deviceLevel:(level:number)=>void
  network:(connected:boolean,type:string)=>void
  invite:(query?:LaunchQuery)=>void
  card:()=>ShareCard
}
// The host owns the social graph. Only a renderable surface crosses this boundary.
export interface SocialBoard {
  authorize(settings:boolean):Promise<boolean>
  sync(totals?:WinTotals):Promise<void>
  show():HTMLCanvasElement
  page(delta:number):void
  hide():void
}
export interface TouchHost {
  rooms?: Connector
  social?: SocialBoard
  // undefined cancels the edit. An empty value restores an automatic alias.
  editNickname?:(current:string,title?:string)=>Promise<string|undefined>
  recovery?:RecoveryStore
  share?:(card:ShareCard)=>void
  launch?:()=>LaunchQuery|undefined
  screen(): Screen
  // First request is the visible WebGL canvas, others are 2D scratch surfaces.
  createCanvas(visible: boolean): Surface
  read(key: string): unknown
  save(key: string, value: unknown): void
  audio(): AudioContext | undefined
  listen(events: GameEvents): () => void
  // Return true when the host controls the animation callback frequency.
  setFrameRate?(fps: FrameRate): boolean
  frame(callback: () => void): number
  cancelFrame(id: number): void
  report(message: string): void
}
