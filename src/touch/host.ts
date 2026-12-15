import type { Connector } from '../online/client'

// Coordinates are logical pixels. Only the adapter knows how its host
// allocates canvases, dispatches contacts or persists an object.
export type Contact = { id: number; x: number; y: number }
export type TouchPhase = 'start' | 'move' | 'end' | 'cancel'
export type Bounds = { left: number; top: number; right: number; bottom: number }
export type Screen = {
  width: number; height: number; pixelRatio: number
  safeArea?: Bounds; menu?: Bounds
}
export type GameEvents = {
  touch: (phase: TouchPhase, contacts: Contact[]) => void
  resize: () => void
  visibility: (visible: boolean, keepSocket?: boolean) => void
  interrupt: () => void
}
export interface TouchHost {
  rooms?: Connector
  screen(): Screen
  // First request is the visible WebGL canvas, others are 2D scratch surfaces.
  createCanvas(visible: boolean): HTMLCanvasElement
  read(key: string): unknown
  save(key: string, value: unknown): void
  audio(): AudioContext | undefined
  listen(events: GameEvents): () => void
  frame(callback: () => void): number
  cancelFrame(id: number): void
  report(message: string): void
}
