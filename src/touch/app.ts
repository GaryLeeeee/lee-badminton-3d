import * as T from 'three'
import { Sound } from '../client/audio'
import { withTouchSurfaces } from '../visuals/art'
import { Stage, type VideoPrefs, type Viewport } from '../visuals/stage'
import type { TouchHost } from './host'
import { Layout, type Target } from './layout'
import { TouchGame } from './game'
import { Paint, ink, lime } from './paint'
import { home, settings, tutorial, pauseMenu, confirmExit, results } from './menus'
import { playing } from './hud'
import { friends, lobby, waiting } from './rooms'

// A single display canvas is shared by the 3D scene and the orthographic
// overlay. Only upload the 2D texture when the menus or HUD change.
class Overlay {
  private texture: T.CanvasTexture
  private camera = new T.OrthographicCamera(-1,1,1,-1,0,2)
  private scene = new T.Scene()
  private quad: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>
  private revision = -1
  private last = 0
  targets: Target[] = []
  constructor(private surface: HTMLCanvasElement) {
    this.texture = new T.CanvasTexture(surface)
    this.texture.colorSpace = T.SRGBColorSpace
    this.texture.generateMipmaps = false
    this.texture.minFilter = this.texture.magFilter = T.LinearFilter
    this.camera.position.z = 1
    this.quad = new T.Mesh(new T.PlaneGeometry(2,2), new T.MeshBasicMaterial({
      map: this.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false
    }))
    this.scene.add(this.quad)
  }
  resize(l: Layout) {
    const {width, height, pixelRatio} = l.screen
    const ratio = Math.min(2, pixelRatio, Math.sqrt(1350000 / (width * height)))
    this.surface.width = Math.round(width * ratio)
    this.surface.height = Math.round(height * ratio)
    this.texture.dispose()
    this.revision = -1
    this.targets = []
  }
  draw(stage: Stage, g: TouchGame, layout: Layout, now: number) {
    if (this.revision !== g.revision || (g.page === 'playing' && now - this.last >= 30)) {
      this.last = now; this.revision = g.revision
      const canvas = this.surface, c = canvas.getContext('2d')!
      c.clearRect(0,0,canvas.width,canvas.height)
      c.save()
      c.scale(canvas.width/layout.screen.width,canvas.height/layout.screen.height)
      c.translate(layout.left,layout.top); c.scale(layout.scale,layout.scale)
      const p = new Paint(c,g,layout)
      if (layout.portrait) {
        const b=layout.full
        p.rect(b.x,b.y,b.w,b.h,0,ink)
        p.icon('feather',layout.w/2,layout.h/2-86,98,lime)
        p.text('请横屏游玩',layout.w/2,layout.h/2+24,41)
      } else if (g.waiting) waiting(p)
      else switch (g.page) {
        case 'home': home(p); break
        case 'friends': friends(p); break
        case 'lobby': lobby(p); break
        case 'settings': settings(p); break
        case 'help': tutorial(p); break
        case 'playing': playing(p,stage); break
        case 'paused': pauseMenu(p); break
        case 'quit': confirmExit(p); break
        case 'result': results(p,g.state!); break
      }
      c.restore()
      this.targets = p.targets
      this.texture.needsUpdate = true
    }
    const renderer=stage.renderer
    renderer.autoClear = false
    renderer.render(this.scene,this.camera)
    renderer.autoClear = true
  }
  dispose() {
    this.quad.material.dispose(); this.quad.geometry.dispose(); this.texture.dispose()
  }
}

export function mountTouch(host: TouchHost) {
  const display = host.createCanvas(true)
  let layout = new Layout(host.screen())
  const viewport: Viewport = {
    innerWidth: layout.screen.width, innerHeight: layout.screen.height,
    devicePixelRatio: layout.screen.pixelRatio, compact: true
  }
  const game = new TouchGame(host)
  const prefs = game.prefs
  const video: VideoPrefs = {quality: 0, cues: prefs.cues, camera: prefs.camera, fx: true}
  const stage = withTouchSurfaces(() => host.createCanvas(false), () => new Stage(display,video,viewport))
  const overlay = new Overlay(host.createCanvas(false))
  overlay.resize(layout)
  const sound = new Sound(prefs.sound, prefs.realHits, () => host.audio())
  let audioOK = true
  const audio = (fn: () => void) => {
    if (!audioOK) return
    try { fn() } catch { audioOK = false; sound.dispose() }
  }
  let running = true, frame = 0, last = 0, previousRevision = -1, round = -1
  const resize = () => {
    layout = new Layout(host.screen())
    if (layout.portrait) game.pause()
    else game.release()
    viewport.innerWidth = layout.screen.width; viewport.innerHeight = layout.screen.height
    viewport.devicePixelRatio = layout.screen.pixelRatio
    stage.resize(); overlay.resize(layout); last = 0
  }
  const update = () => {
    if (!running) return
    const now = Date.now()
    game.net.tick(now)
    const moving = game.page === 'home' || game.page === 'playing'
    const dirty = game.revision !== previousRevision
    if (!dirty && (!moving || (game.page === 'home' && now-last<32))) return
    const dt = last ? Math.min(.12,Math.max(0,(now-last)/1000)) : 0
    last = now
    game.advance(dt)
    video.cues=prefs.cues; video.camera=prefs.camera
    const state=game.state
    if (state) {
      if (game.net.room && round!==game.net.room.round) {
        round=game.net.room.round
        audio(() => sound.start())
      }
      stage.game(state,game.rules,game.me,game.page==='playing' && !game.waiting ? dt : 0)
      audio(() => sound.observe(state,game.team))
    } else {
      round=-1
      stage.home(dt,game.rules.venue)
    }
    overlay.draw(stage,game,layout,now)
    previousRevision = game.revision
  }
  const tick = () => {
    if (!running) return
    try { update() } catch (e) {
      running = false
      console.error(e); host.report('画面加载失败，请检查设备的图形支持后重新进入。')
      return
    }
    frame = host.frame(tick)
  }
  const unlisten = host.listen({
    touch(phase, contacts) {
      if (!running) return
      const before=game.page, match=game.match
      if (phase==='start') audio(() => sound.unlock())
      game.touch(phase,contacts,layout,overlay.targets)
      if (before!==game.page || match!==game.match) {
        last=0
        overlay.targets=[]
      }
      audio(() => {
        if (sound.enabled!==prefs.sound) sound.mute(!prefs.sound)
        if (sound.realHits!==prefs.realHits) sound.setHitSound(prefs.realHits)
        else if (match!==game.match && game.match) sound.start()
        else if (phase==='end' && before!=='playing') sound.click()
      })
    },
    resize,
    visibility(visible,keepSocket) {
      if (!visible) {
        game.hide(keepSocket); sound.suspend(); running=false
        host.cancelFrame(frame)
      } else if (!running) {
        game.net.show(); resize(); running=true; frame=host.frame(tick)
        audio(() => sound.unlock())
      }
    },
    interrupt() {
      if (game.net.room) game.release()
      else game.pause()
      sound.suspend(); last=0
    }
  })
  tick()
  return () => {
    running=false; game.net.leave(); host.cancelFrame(frame); unlisten(); overlay.dispose(); stage.renderer.dispose(); sound.dispose()
  }
}
