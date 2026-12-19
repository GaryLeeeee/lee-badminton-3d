import { emptyInput, STEP, teamOf, type State, type Skill, type Shot, type Seat, type Aim, type Input } from '../game/model'
import { Fitting, sameOutfit } from '../game/outfit'
import { FriendClient } from '../online/client'
import { announcementKey, clientVersion, hasNewAnnouncement } from './announcements'
import { ArenaProfile } from './arena-profile'
import { PlayerBook } from './book'
import { canStart, friendCodePattern, invitePattern } from '../game/protocol'
import { nickname, nicknameHint } from '../game/nickname'
import { Match } from '../game/sim'
import { Training } from '../game/training'
import { TrainingCenter } from '../game/training-center'
import { preferenceKey, readPreferences, localPlayers, type Preferences } from './preferences'
import { direction, hitTarget, type Layout, type Action, type Target } from './layout'
import type { Contact, TouchHost, TouchPhase, LaunchQuery, ShareCard } from './host'

export type Page = 'home' | 'wardrobe' | 'announcements' | 'settings' | 'controls' | 'help' | 'playing' | 'paused' | 'quit' | 'result' | 'friends' | 'lobby' | 'records' | 'arena' |
  'training' | 'training-log' | 'training-result'

export class TouchGame {
  page: Page = 'home'
  readonly prefs: Preferences
  fitting?:Fitting
  private rotating?:Contact
  temporaryOutfit=false
  announcementUnread: boolean
  seats: Seat[] = []
  match?: Match
  readonly net: FriendClient
  readonly book: PlayerBook
  readonly arena:ArenaProfile
  readonly gym:TrainingCenter
  code = ''
  selected = -1
  returned=false
  invitation?:{code:string;invite:string}
  private lastInvite=''
  private invitedAt=0
  private frame?: State
  private sentAt = 0
  private blocked = false
  private epoch?:number
  pressed = new Map<number, Action>()
  private stickId?: number
  swipe?: Contact & { hit: Shot; aim: Aim; feint: boolean; hits: number }
  tapPulse?: {hit:Shot; at:number}
  aimHint?: { aim: Aim; feint: boolean; until: number; hits: number }
  stick = direction(0, 0)
  private input = emptyInput()
  private remainder = 0
  private previous: Page = 'home'
  private editingName=false
  private goingHome=false
  revision = 0

  constructor(private host: Pick<TouchHost, 'read' | 'save' | 'rooms' | 'social' | 'recovery' | 'share' | 'editNickname'>) {
    this.prefs = readPreferences(host)
    this.gym = new TrainingCenter(host)
    this.announcementUnread = hasNewAnnouncement(host)
    this.arena=new ArenaProfile(host.rooms,()=>this.revision++)
    this.book = new PlayerBook(host,()=>this.revision++)
    this.net = new FriendClient(host.rooms, event => this.onNetwork(event),host.recovery,
      totals=>{void this.book.social.sync(totals)})
  }
  launch(query?: LaunchQuery) {
    this.recover()
    this.openInvite(query)
    if (this.announcementUnread && this.page === 'home' && this.net.status === 'idle' && !this.invitation) {
      this.act('announcements')
    }
  }
  announcementShown() {
    if (!this.announcementUnread || this.page !== 'announcements') return
    this.announcementUnread = false
    try { this.host.save(announcementKey, clientVersion) } catch { /* Remember for this session. */ }
  }
  recover() {
    const code=this.net.recover()
    if(code){this.code=code;this.pageTo('friends')}
  }
  get canShare() {
    const r=this.net.room
    return !!(this.host.share&&this.net.status==='connected'&&r?.invite&&r.status==='lobby'&&r.seats.includes(null))
  }
  card():ShareCard {
    const room=this.net.room
    if(!this.canShare||!room)return {title:'飞羽对决 · 来打一场羽毛球吧！',query:''}
    const {doubles,target}=room.rules
    return {title:'飞羽对决 · 来一场 '+target+' 分制'+(doubles?'双打':'单打')+'！',
      query:'room='+room.code+'&invite='+room.invite}
  }
  openInvite(query?:LaunchQuery) {
    if(!query || (query.room===undefined&&query.invite===undefined))return
    const {room:code,invite}=query
    if(typeof code!=='string'||!friendCodePattern.test(code)||typeof invite!=='string'||!invitePattern.test(invite)){
      if(!this.match&&this.net.status==='idle'){
        this.net.notice='邀请无效，请好友重新分享'
        this.pageTo('friends')
      }
      return
    }
    if((this.net.room?.code===code&&this.net.room.invite===invite)||
        (this.lastInvite===invite&&Date.now()-this.invitedAt<3000))return
    this.lastInvite=invite;this.invitedAt=Date.now()
    this.invitation={code,invite}
    if(this.match)this.pause()
    else this.release()
    if(!this.match&&this.net.status==='idle')this.enterInvitation()
  }
  private enterInvitation() {
    if(!this.invitation)return
    const {code,invite}=this.invitation
    this.invitation=undefined
    if(this.net.status!=='idle')this.net.leave()
    this.match=undefined;this.seats=[]
    this.code=code;this.pageTo('friends')
    this.net.join(code,invite,this.prefs.nickname,this.prefs.outfit)
  }
  get state() { return this.match?.s ?? this.frame ?? this.net.latest }
  get training(){return this.match instanceof Training ? this.match : undefined}
  get rules() { return this.match?.rules ?? this.net.room?.rules ?? this.prefs.rules }
  get me() { return Math.max(0,this.net.me) }
  get team() { return teamOf(this.me) }
  get techniques() { return !this.net.room || this.net.room.techniques===true }
  get available() { return !!this.host.rooms }
  get canRename() {
    return !!this.host.editNickname && !this.invitation && (
      this.page==='friends' && this.net.status==='idle' ||
      this.page==='lobby' && this.net.status==='connected' && this.net.room?.status==='lobby' && !!this.net.room.nicknames)
  }
  private async changeName() {
    if(!this.canRename || !this.host.editNickname || this.editingName)return
    const {net,prefs}=this, id=net.id, page=this.page
    this.editingName=true
    this.release()
    try {
      const text=await this.host.editNickname(prefs.nickname)
      // An invitation or the host starting the match can invalidate an open editor.
      if(text===undefined || !this.canRename || this.page!==page || net.id!==id)return
      const name=nickname(text)
      if(name===undefined){net.notice=nicknameHint;return}
      prefs.nickname=name
      this.save()
      net.notice=''
      if(net.room)net.send({type:'rename',name})
    } catch {
      if(this.canRename && net.id===id)net.notice='无法打开昵称输入框，请稍后重试'
    } finally {
      this.editingName=false
      this.revision++
    }
  }
  get waiting() {
    const {room,status} = this.net
    if (!room) return ''
    if (status==='reconnecting') return '正在重新连接'
    if (room.status==='playing' && room.waiting.length) return '等待球友重连'
    if (room.countdown) return room.intro?'即将开赛':'即将继续比赛'
    if (room.paused && !this.net.host) return '房主已暂停比赛'
    return ''
  }

  private onNetwork(event:'room'|'frame'|'status'|'exit'|'welcome') {
    const {room,latest} = this.net
    if (event==='frame') {
      if (!latest) return
      if(this.frame&&this.net.frozen){this.frame=latest;this.revision++}
      if (!this.frame) {
        this.frame=latest
        this.input={...emptyInput(),assist:this.prefs.assist}
        this.pageTo(room?.paused&&this.net.host?'paused':'playing')
        if(this.net.room?.status==='playing')this.send()
      }
      if (latest.phase==='end' && this.page!=='result' && this.page!=='records') {
        this.frame=latest
        this.pageTo('result')
      }
      return
    }
    this.revision++
    if (event==='exit') {
      this.frame=undefined; this.seats=[]; this.selected=-1; this.blocked=false;this.returned=false
      if(this.goingHome)return
      const arena=this.net.fromArena||this.page==='arena'
      const refresh=arena&&this.page!=='arena'&&!this.invitation
      this.pageTo(arena?'arena':'friends')
      if(refresh)this.arena.load()
      if(this.invitation)this.enterInvitation()
      return
    }
    if (!room) return
    if (event==='room'||event==='welcome') {
      if(room.code===this.invitation?.code&&room.invite===this.invitation.invite)this.invitation=undefined
      if(room.arena){
        this.arena.mode=room.arena
        this.arena.doubles=room.rules.doubles
      }
      if((room.arena||room.invite)&&(event==='welcome'||this.epoch!==room.epoch))this.input={...emptyInput(),assist:this.prefs.assist}
      this.epoch=room.epoch
      if(event==='welcome'&&room.status==='playing')this.returned=true
      if(!this.net.frozen||room.status!=='playing')this.returned=false
      this.selected=-1
      if (room.status==='lobby') {
        this.frame=undefined; this.seats=[]
        // A peer editing their nickname or ready status must not close my preview.
        const fittingHere=room.outfits&&this.fitting?.at===this.me
        if(this.page!=='lobby'&&!fittingHere)this.pageTo('lobby')
      } else {
        // The first frame opens the match. A room update can precede it.
        if(this.fitting)this.pageTo('lobby')
        this.seats=room.seats as Seat[]
        if(room.countdown && this.frame && this.page!=='playing')this.pageTo('playing')
      }
    }
    const blocked=this.net.frozen
    if (blocked!==this.blocked) {
      this.blocked=blocked
      this.release()
    }
  }

  private roomAction(action:Action):boolean {
    const net=this.net, room=net.room
    if (action==='decline') { this.invitation=undefined;this.release();return true }
    if (action==='accept') { this.enterInvitation();return true }
    if (action==='leave') { this.invitation=undefined;net.leave(); return true }
    if(this.page==='arena'){
      const a=this.arena
      if(action==='arena-rules')a.rules=!a.rules
      else if(action==='back'){
        if(net.status!=='idle')net.leave()
        this.pageTo('home')
      }else if(action==='cancel-match')net.leave()
      else if(net.queue&&action==='confirm-match')net.confirm()
      else if(net.status==='idle'){
        net.notice=''
        if(action==='quick'||action==='ranked'){
          if(action!==a.mode){a.mode=action;a.load()}
        }else if(action==='singles'||action==='doubles')a.doubles=action==='doubles'
        else if(action==='refresh-rank')a.load()
        else if(action==='seek'&&(a.mode==='quick'||a.rating))net.seek(a.mode,a.doubles,this.prefs.outfit)
        else if(action==='records')return false
      }
      this.revision++
      return true
    }
    if (net.busy && action!=='back') return true
    if (action==='nickname') { void this.changeName(); return true }
    if (this.page==='friends') {
      if (action==='back') { net.leave(); this.pageTo('home'); return true }
      net.notice=''
      if (action.startsWith('digit-') && this.code.length<6) this.code+=action.slice(6)
      else if (action==='erase') this.code=this.code.slice(0,-1)
      else if (action==='clear-code') this.code=''
      else if (action==='create') net.create(this.prefs.rules,this.prefs.nickname,this.prefs.outfit)
      else if (action==='join') net.join(this.code,undefined,this.prefs.nickname,this.prefs.outfit)
      else return false
    } else if (room && this.page==='lobby') {
      const at=this.selected, seat=room.seats[at]
      if (action.startsWith('seat-')) this.selected=Number(action.slice(5))
      else if (action==='move-seat' && (!seat||seat.bot)) net.send({type:'move',at})
      else if (action==='kick' && net.host) net.send({type:'kick',at})
      else if (action.startsWith('level-') && net.host) net.send({type:'bot',at,level:Number(action.slice(6)) as Skill|0})
      else if (action==='fill' && net.host) net.send({type:'fill',level:2})
      else if (action==='invite'&&this.canShare) {
        try {this.host.share!(this.card())} catch {net.notice='分享未成功，可发送六位房间码'}
      }
      else if (action==='ready' && !net.host) net.send({type:'ready',ready:!room.seats[net.me]?.ready})
      else if (action==='begin' && net.host && canStart(room)) net.send({type:'start'})
      if (!action.startsWith('seat-')) this.selected=-1
    } else if (room && action==='again' && net.host) {
      net.send({type:'reset'})
    } else return false
    this.revision++
    return true
  }

  private save() {
    try { this.host.save(preferenceKey, this.prefs);this.temporaryOutfit=false;return true }
    catch { return false }
  }
  private outfitAction(action:Action){
    const {net,prefs}=this, room=net.room
    const inLobby=room?.status==='lobby'&&room.outfits&&net.status==='connected'
    if(action==='wardrobe'){
      if(!(this.page==='home'&&net.status==='idle'||this.page==='lobby'&&inLobby))return
      this.fitting=new Fitting(room?.seats[this.me]?.outfit??prefs.outfit,this.me)
      this.pageTo('wardrobe')
    }else if(this.fitting){
      if(action==='wear-save'||action==='back'){
        if(action==='wear-save'){
          if(room&&!inLobby)return
          const outfit=prefs.outfit=this.fitting.draft
          this.temporaryOutfit=!this.save()
          const current=room?.seats[this.me]?.outfit
          if(inLobby&&(!current||!sameOutfit(outfit,current)))net.send({type:'dress',outfit})
        }
        this.pageTo(room?'lobby':'home')
      }else{
        this.fitting.select(action)
        this.revision++
      }
    }
  }
  private pageTo(next: Page) {
    if(this.page==='arena'&&next!=='arena')this.arena.close()
    if(this.page==='records'&&next!=='records')this.book.close()
    if(this.page==='training-log'&&next!=='training-log')this.gym.clearing=false
    this.release()
    if(next!=='wardrobe')this.fitting=undefined
    this.page = next
    this.revision++
  }
  private start() {
    this.seats = localPlayers(this.prefs)
    this.match = new Match({...this.prefs.rules}, this.seats)
    this.beginLocal()
  }
  private beginLocal(){
    this.input = {...emptyInput(), assist: this.prefs.assist}
    this.remainder = 0
    this.pageTo('playing')
  }
  private trainingAction(action:Action){
    if(this.net.status!=='idle'||this.invitation)return
    const t=this.training, gym=this.gym
    if(action==='training' && (this.page==='home'||this.page==='training-result')){
      this.match=undefined;this.seats=[]
      this.pageTo('training')
    }else if(this.page==='training-log'){
      if(action==='back'&&!gym.clearing)this.pageTo('training')
      else gym.select(action==='back'?'train-cancel':action)
    }else if(action==='train-log'&&this.page==='training'){
      this.pageTo('training-log')
    }else if(action==='train-finish'&&t&&this.page==='paused'){
      t.finish()
      gym.record(t)
      this.pageTo('training-result')
    }else if((action==='train-start'&&this.page==='training')||
      (action==='train-retry'&&t&&(this.page==='paused'||this.page==='training-result'))||
      (action==='train-next'&&this.page==='training-result'&&t?.stars&&gym.level<gym.unlocked)){
      if(action==='train-next')gym.level++
      const session=gym.start(this.prefs.rules.venue)
      this.match=session
      this.seats=session.seats
      this.beginLocal()
    }else if(this.page==='training'){
      if(action==='back')this.pageTo('home')
      else gym.select(action)
    }
    this.revision++
  }
  pause() {
    if (this.page === 'playing' && !this.waiting) {
      if (this.net.host) this.net.send({type:'pause',paused:true})
      this.pageTo('paused')
    }
    else this.release()
  }
  hide(keepSocket=false) {
    if (this.match) this.pause()
    else { this.release(); this.net.hide(keepSocket) }
  }
  act(action: Action) {
    const p = this.prefs
    if (this.page === 'announcements' && !this.invitation) {
      if (action === 'back') this.pageTo('home')
      return
    }
    if(this.page==='records' && !this.invitation && action!=='leave'){
      if(this.book.writing)return
      if(action==='back'){
        this.pageTo(this.previous)
        if(this.previous==='arena')this.arena.load()
      }
      else{this.book.act(action,p.nickname);this.revision++}
      return
    }
    if(!this.invitation&&action!=='leave'&&(this.page==='wardrobe'||action==='wardrobe')){
      this.outfitAction(action)
      return
    }
    if (this.roomAction(action)) return
    if(action==='training'||action.startsWith('train-')||this.page==='training'||this.page==='training-log'){
      this.trainingAction(action)
      return
    }
    switch (action) {
      case 'announcements':
        if (this.page !== 'home' || this.net.status !== 'idle' || this.invitation) return
        this.pageTo('announcements')
        return
      case 'arena':
        if(this.page==='result'&&this.net.room?.arena){this.net.leave();return}
        if(this.page!=='home')return
        this.net.notice=''
        this.arena.rules=false
        this.arena.doubles=p.rules.doubles
        this.pageTo('arena')
        this.arena.load()
        return
      case 'records':
        if(this.page!=='home'&&this.page!=='result'&&this.page!=='arena')return
        this.previous=this.page
        this.pageTo('records')
        this.book.open(!!this.match||!this.available,p.nickname)
        return
      case 'friends':
        this.code=''; this.net.notice=''; this.pageTo('friends'); return
      case 'play': if (!this.net.room) this.start(); return
      case 'home':
        this.goingHome=true
        if (this.net.room) this.net.leave()
        this.goingHome=false
        this.match = undefined
        this.seats = []
        this.pageTo('home')
        return
      case 'pause': this.pause(); return
      case 'resume':
        if (this.net.host) this.net.send({type:'pause',paused:false})
        if (this.match || this.frame) this.pageTo('playing')
        return
      case 'quit': this.pageTo('quit'); return
      case 'controls': case 'help': this.previous = this.page; this.pageTo(action); return
      case 'settings': this.pageTo('settings'); return
      case 'back': this.pageTo(this.page === 'help'||this.page==='controls' ? this.previous : this.page === 'quit' ? 'paused' : 'home'); return
      case 'right-hand': case 'left-hand': p.leftHanded=action==='left-hand';break
      case 'size-0': case 'size-1': case 'size-2': p.controlSize=action==='size-0'?0:action==='size-1'?1:2;break
      case 'graphics-auto': case 'graphics-low': case 'graphics-high':
        p.graphics=action==='graphics-low'?'low':action==='graphics-high'?'high':'auto';break
      case 'fps-30': case 'fps-45': case 'fps-60':
        p.frameRate=action==='fps-30'?30:action==='fps-45'?45:60;break
      case 'guide-done': case 'guide-again': p.guided=action==='guide-done';break
      case 'assist': p.assist = !p.assist; this.input.assist = p.assist; break
      case 'sound': p.sound = !p.sound; break
      case 'realHits': p.realHits = !p.realHits; break
      case 'cues': p.cues = !p.cues; break
      case 'camera': p.camera = p.camera ? 0 : 1; break
      case 'singles': case 'doubles': p.rules.doubles = action === 'doubles'; break
      case 'prev': case 'next':
        p.rules.venue = ((p.rules.venue + (action === 'prev' ? 2 : 1)) % 3) as 0 | 1 | 2
        break
      default:
        if (action.startsWith('target-')) p.rules.target = Number(action.split('-')[1]) as 5 | 11 | 21
        else if (action.startsWith('bot-')) {
          const [, index, level] = action.split('-')
          p.bots[+index] = +level as Skill
        } else return
    }
    this.save()
    this.revision++
  }
  private send(action?: Partial<Input>) {
    if (this.page !== 'playing') return
    const input = action ? {...this.input,...action} : this.input
    if (this.match) this.match.setInput(0, input)
    else if (this.frame) { this.sentAt=Date.now(); this.net.input(input) }
  }
  private move(layout: Layout, p?: Contact) {
    const pad = layout.pads[0]
    this.stick = p ? direction((p.x - pad.x) / pad.r, (p.y - pad.y) / pad.r) : direction(0, 0)
    if (this.input.x===this.stick.dx && this.input.z===this.stick.dz) return
    this.input.x = this.stick.dx; this.input.z = this.stick.dz
    this.send()
  }
  private stroke(hit: Shot, start: Contact) {
    const state=this.state
    if (!state || (state.phase!=='serve' && state.phase!=='rally')) return
    const player=state.players[this.me]
    if (player.recovery || player.dive || this.swipe || (this.training && state.phase==='serve')) return
    // A short tap can begin and end between two rendered frames. Acknowledge
    // the touch locally. Impact sound and scoring still follow actual contact.
    this.tapPulse={hit,at:Date.now()}
    this.aimHint=undefined
    this.input.seq++
    if (!this.techniques) { this.send({hit}); return }
    this.swipe = {...start,hit,aim:0,feint:false,hits:state.hits}
    this.send({hit,gesture:'hold'})
  }
  private drag(phase: TouchPhase, p: Contact, layout: Layout) {
    const start=this.swipe!
    if (phase!=='move') this.swipe=undefined
    if (phase==='cancel') { this.tapPulse=undefined;this.aimHint=undefined;this.send({gesture:'cancel'}); return }
    if (this.state?.hits!==start.hits) return
    // Measure from the touch itself (not the button centre). Use a dead zone
    // and hysteresis. Only transitions and release travel over the socket.
    const dx=(p.x-start.x)/layout.factor, dy=(p.y-start.y)/layout.factor
    const aim:Aim=dx<=-14?-1:dx>=14?1:Math.abs(dx)<7?0:start.aim
    const feint=start.hit==='smash' && (start.feint?dy>10:dy>=21 && dy>Math.abs(dx)*.7)
    if (phase==='move' && aim===start.aim && feint===start.feint) return
    start.aim=aim; start.feint=feint
    this.aimHint=aim||feint?{aim,feint,until:this.state.tick+28,hits:start.hits}:undefined
    this.send({gesture:phase==='move'?'hold':'release',aim,feint})
  }
  release() {
    if (this.swipe) this.send({gesture:'cancel'})
    this.swipe=undefined; this.aimHint=undefined; this.tapPulse=undefined
    this.stickId = undefined
    this.rotating=undefined
    this.pressed.clear()
    this.stick = direction(0, 0)
    this.input = {...emptyInput(), assist: this.prefs.assist, seq:this.frame?this.input.seq:0}
    this.match?.release(0)
    this.match?.setInput(0, this.input)
    if (this.frame) this.send()
    this.revision++
  }
  isDown(action: Action) {
    for (const pressed of this.pressed.values()) if (pressed === action) return true
    return false
  }
  private finishGuide(state:State) {
    if(!this.prefs.guided && state.phase==='point' && this.page==='playing' && !this.waiting)this.act('guide-done')
  }
  touch(phase: TouchPhase, contacts: Contact[], layout: Layout, targets: Target[]) {
    if (layout.portrait) return
    if (phase === 'cancel' && !contacts.length) { this.release(); return }
    const points = contacts.map(p => layout.local(p))
    if(phase==='move'&&this.fitting){
      const point=points.find(p=>p.id===this.rotating?.id)
      if(point&&this.rotating){
        const wasTurned=this.fitting.turned
        this.fitting.turn((point.x-this.rotating.x)*.021)
        this.rotating=point
        // The preview renders continuously. Repaint the 2D menu only when the hint changes.
        if(wasTurned!==this.fitting.turned)this.revision++
      }
      return
    }
    // A single multi-touch event may contain both an aim and a hit.
    if (phase === 'start' && this.page === 'playing' && !this.waiting && !this.invitation && this.stickId === undefined) {
      const stick = points.find(p => layout.controlAt(p)?.action === 'stick')
      if (stick) {
        this.stickId = stick.id
        this.pressed.set(stick.id, 'stick')
        this.move(layout, stick)
      }
    }
    for (const p of points) {
      if (phase === 'start') {
        if (this.pressed.has(p.id)) continue
        const action = hitTarget(targets, p)
        if(action==='wear-turn'&&this.fitting&&!this.rotating)this.rotating=p
        if (action) this.pressed.set(p.id, action)
        else if (this.page === 'playing' && !this.waiting && !this.invitation) {
          const pad = layout.controlAt(p)
          if (pad && pad.action !== 'stick') {
            this.pressed.set(p.id, pad.action)
            this.stroke(pad.action,p)
          }
        }
      } else if (phase === 'move') {
        if (p.id === this.stickId) this.move(layout, p)
        else if (p.id === this.swipe?.id) this.drag(phase,p,layout)
      } else {
        const action = this.pressed.get(p.id)
        this.pressed.delete(p.id)
        if(p.id===this.rotating?.id)this.rotating=undefined
        else if (p.id === this.stickId) {
          this.stickId = undefined
          this.move(layout)
        } else if (p.id === this.swipe?.id) {
          this.drag(phase,p,layout)
        } else if (phase === 'end' && action && action === hitTarget(targets, p)) {
          this.act(action)
          break
        }
      }
    }
    this.revision++
  }
  advance(dt: number) {
    if (this.net.room) {
      if (this.frame) this.frame=this.net.sample()
      if(this.frame)this.finishGuide(this.frame)
      if (this.page==='playing' && !this.net.frozen && Date.now()-this.sentAt>=400) this.send()
      return
    }
    if (!this.match || this.page !== 'playing') return
    this.remainder += Math.max(0, Math.min(.12, dt))
    while (this.remainder >= STEP) {
      this.remainder -= STEP
      this.match.step()
      if (this.match.s.phase === 'end') {
        if(this.training){
          this.gym.record(this.training)
          this.pageTo('training-result')
        }else{
          this.book.practice.finish(this.match)
          this.pageTo('result')
        }
        break
      }
    }
    if(!this.training)this.finishGuide(this.match.s)
  }
}
