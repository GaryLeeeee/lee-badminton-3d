import * as T from 'three'
import { Sound } from '../client/audio'
import { withTouchSurfaces } from '../visuals/art'
import { Stage, type VideoPrefs, type Viewport } from '../visuals/stage'
import type { TouchHost } from './host'
import { Layout, type Target } from './layout'
import { TouchGame } from './game'
import { FramePacer, MobileQuality } from './quality'
import { Paint, ink, lime } from './paint'
import { home, announcementPanel, settings, controls, tutorial, pauseMenu, confirmExit, results } from './menus'
import { arena } from './arena'
import { wardrobe, previewArea } from './wardrobe'
import { records } from './records'
import { playing } from './hud'
import { trainingLog, trainingMenu, trainingResults } from './training'
import { friends, lobby, waiting, confirmInvite } from './rooms'

// A single display canvas is shared by the 3D scene and the orthographic
// overlay. Only upload the 2D texture when the menus or HUD change.
class Overlay {
  private texture: T.CanvasTexture
  private camera = new T.OrthographicCamera(-1,1,1,-1,0,2)
  private scene = new T.Scene()
  private quad: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>
  private social?:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>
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
  resize(l: Layout,low=false) {
    const {width, height, pixelRatio} = l.screen
    const ratio = Math.min(low?1.5:2, pixelRatio, Math.sqrt((low?800000:1350000) / (width * height)))
    this.surface.width = Math.round(width * ratio)
    this.surface.height = Math.round(height * ratio)
    this.texture.dispose()
    this.revision = -1
    this.targets = []
  }
  private socialSurface(surface:Paint['social'],l:Layout){
    if(!surface){
      if(this.social){
        this.scene.remove(this.social)
        this.social.material.map?.dispose()
        this.social.material.dispose()
        this.social=undefined
      }
      return
    }
    const {canvas,x,y,w,h}=surface
    if(!this.social||this.social.material.map?.image!==canvas){
      this.socialSurface(undefined,l)
      const map=new T.CanvasTexture(canvas)
      map.generateMipmaps=false;map.minFilter=T.LinearFilter;map.colorSpace=T.SRGBColorSpace
      this.social=new T.Mesh(this.quad.geometry,new T.MeshBasicMaterial({map,transparent:true,
        depthTest:false,depthWrite:false,toneMapped:false}))
      this.social.renderOrder=1
      this.scene.add(this.social)
    }
    const f=l.full
    this.social.scale.set(w/f.w,h/f.h,1)
    this.social.position.set((x+w/2-f.x)*2/f.w-1,1-(y+h/2-f.y)*2/f.h,0)
  }
  draw(stage: Stage, g: TouchGame, layout: Layout, now: number) {
    let drewAnnouncement = false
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
      } else if (g.invitation&&!g.net.busy) confirmInvite(p)
      else if (g.waiting) waiting(p)
      else switch (g.page) {
        case 'home': home(p); break
        case 'wardrobe': wardrobe(p); break
        case 'training': trainingMenu(p); break
        case 'training-log': trainingLog(p); break
        case 'training-result': trainingResults(p); break
        case 'announcements': announcementPanel(p); drewAnnouncement = true; break
        case 'arena': arena(p); break
        case 'records': records(p); break
        case 'friends': friends(p); break
        case 'lobby': lobby(p); break
        case 'settings': settings(p); break
        case 'controls': controls(p); break
        case 'help': tutorial(p); break
        case 'playing': playing(p,stage); break
        case 'paused': pauseMenu(p); break
        case 'quit': confirmExit(p); break
        case 'result': results(p,g.state!); break
      }
      c.restore()
      this.socialSurface(p.social,layout)
      this.targets = p.targets
      this.texture.needsUpdate = true
    }
    const renderer=stage.renderer
    if(this.social)this.social.material.map!.needsUpdate=true
    renderer.autoClear = false
    renderer.render(this.scene,this.camera)
    renderer.autoClear = true
    if (drewAnnouncement) g.announcementShown()
  }
  dispose() {
    this.social?.material.map?.dispose();this.social?.material.dispose()
    this.quad.material.dispose(); this.quad.geometry.dispose(); this.texture.dispose()
  }
}

export function mountTouch(host: TouchHost) {
  const display = host.createCanvas(true)
  const game = new TouchGame(host)
  const prefs = game.prefs
  let layout = new Layout(host.screen(),prefs)
  const viewport: Viewport = {
    innerWidth: layout.screen.width, innerHeight: layout.screen.height,
    devicePixelRatio: layout.screen.pixelRatio, compact: true, surface:()=>host.createCanvas(false)
  }
  game.launch(host.launch?.())
  const quality=new MobileQuality(prefs)
  const pacer=new FramePacer()
  let nativeRate=false
  const applyFrameRate=()=>{
    pacer.reset()
    quality.reset()
    // Avoid applying two independent limits to the same animation callback.
    try { nativeRate=host.setFrameRate?.(prefs.frameRate)===true }
    catch { nativeRate=false }
  }
  applyFrameRate()
  const video: VideoPrefs = {quality: quality.level, cues: prefs.cues, camera: prefs.camera, fx: quality.level!==0}
  const stage = withTouchSurfaces(() => host.createCanvas(false), () => new Stage(display,video,viewport,prefs.outfit))
  const overlay = new Overlay(host.createCanvas(false))
  overlay.resize(layout,quality.level===0)
  const sound = new Sound(prefs.sound, prefs.realHits, () => host.audio())
  let audioOK = true, interrupted=false
  const audio = (fn: () => void) => {
    if (!audioOK||interrupted) return
    try { fn() } catch { audioOK = false; sound.dispose() }
  }
  let running = true, frame = 0, last = 0, previousRevision = -1, round = -1
  let lost=false
  const restoreAudio=()=>{
    if(!running||interrupted||lost)return
    audioOK=true
    if(game.state)sound.align(game.state,game.training)
    audio(()=>sound.unlock())
  }
  const resize = () => {
    if(lost)return
    layout = new Layout(host.screen(),prefs)
    if (layout.portrait) game.pause()
    else game.release()
    viewport.innerWidth = layout.screen.width; viewport.innerHeight = layout.screen.height
    viewport.devicePixelRatio = layout.screen.pixelRatio
    stage.resize(); overlay.resize(layout,quality.level===0); last = 0
    quality.reset()
  }
  const contextLost=(event:Event)=>{
    event.preventDefault()
    if(lost)return
    lost=true
    game.hide()
    sound.suspend()
    overlay.targets=[]
  }
  const contextRestored=()=>{
    lost=false
    if(!running)return
    quality.pressure()
    game.net.show(); resize(); restoreAudio()
    previousRevision=-1
  }
  display.addEventListener('webglcontextlost',contextLost)
  display.addEventListener('webglcontextrestored',contextRestored)
  const update = () => {
    if (!running) return
    display.pollContext?.(stage.renderer.getContext())
    if(lost)return
    const now = Date.now()
    game.net.tick(now)
    game.book.tick(now)
    game.arena.tick(now)
    if(video.quality!==quality.level){
      video.quality=quality.level;video.fx=quality.level!==0
      stage.resize();overlay.resize(layout,quality.level===0);previousRevision=-1
    }
    const playing=game.page==='playing' && !game.waiting && !game.invitation && !layout.portrait
    // Touch handlers and room timers stay live even on skipped draws. The
    // next rendered frame advances the simulation by the full elapsed time.
    if(!playing||!last)pacer.reset()
    if(playing&&!nativeRate&&!pacer.due(now,prefs.frameRate))return
    // The open-data domain draws asynchronously and cannot notify the game.
    const showingBoard=game.page==='records'&&game.book.social.canvas&&game.book.social.state==='showing'
    const showcase=game.page==='home'||game.page==='wardrobe'
    const moving = showcase || playing || showingBoard&&now-last>=120
    const dirty = game.revision !== previousRevision
    if (!dirty && (!moving || (showcase && now-last<32))) return
    const dt = last ? Math.min(.12,Math.max(0,(now-last)/1000)) : 0
    if(playing&&last)quality.sample((now-last)/1000)
    last = now
    game.advance(dt)
    video.cues=prefs.cues; video.camera=prefs.camera
    const state=game.state
    if(!game.fitting)stage.lineup(prefs.outfit,game.me,game.net.room?.seats)
    if (state) {
      if (game.net.room && round!==game.net.room.round) {
        round=game.net.room.round
        if(state.hits||game.waiting)sound.align(state)
        else audio(() => sound.start())
      }
      stage.game(state,game.rules,game.me,playing ? dt : 0,-1,game.training)
      const room=game.net.room
      if(game.net.busy||room?.countdown||room?.waiting.length||game.returned)sound.align(state)
      else audio(() => sound.observe(state,game.team,game.training))
    } else {
      round=-1
      stage.home(dt,game.rules,game.fitting?previewArea(layout,game.fitting):undefined)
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
      if (!running||lost) return
      const before=game.page, match=game.match, oldSize=prefs.controlSize, oldRate=prefs.frameRate
      if (phase==='start') audio(() => sound.unlock())
      game.touch(phase,contacts,layout,overlay.targets)
      if(oldRate!==prefs.frameRate)applyFrameRate()
      if(oldSize!==prefs.controlSize||prefs.leftHanded!==layout.mirrored){
        layout=new Layout(layout.screen,prefs)
        game.release()
      }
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
    memoryWarning(){quality.pressure()},
    deviceLevel:level=>quality.device(level),
    audioResume(){interrupted=false;restoreAudio()},
    network(connected,type){game.net.network(connected,type)},
    card:()=>game.card(),
    invite:query=>game.openInvite(query),
    visibility(visible,keepSocket) {
      if (!visible) {
        game.hide(keepSocket); sound.suspend(); running=false
        host.cancelFrame(frame)
      } else if (!running) {
        running=true
        applyFrameRate()
        if(!lost){game.net.show(); resize();restoreAudio()}
        frame=host.frame(tick)
      }
    },
    interrupt() {
      interrupted=true
      if (game.net.room) game.release()
      else game.pause()
      sound.suspend(); last=0
    }
  })
  tick()
  return () => {
    display.removeEventListener('webglcontextlost',contextLost)
    display.removeEventListener('webglcontextrestored',contextRestored)
    running=false; game.net.leave(); game.book.close(); game.arena.close(); host.cancelFrame(frame); unlisten(); overlay.dispose(); stage.renderer.dispose(); sound.dispose()
  }
}
