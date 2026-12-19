import { originals } from '../game/outfit'
import { badge as drawBadge } from '../visuals/badges'
import { skills, teamOf, venues } from '../game/model'
import { canStart, STAND_IN_MS, type Room } from '../game/protocol'
import { clientVersion } from './announcements'
import type { Action } from './layout'
import { ice, ink, lime, white, type Paint } from './paint'

const blue='#77d9ff', orange='#ffb179'
function inactive(p:Paint,label:string,x:number,y:number,w:number) {
  p.rect(x,y,w,43,12,'#102b49','#355572')
  p.text(label,x+w/2,y+22,16,'#84a6c4')
}

function selector(p:Paint, x:number, y:number, options:[Action,string][], selected:number) {
  const width=260/options.length
  p.rect(x,y,260,43,10,'#061e40','#345a7f')
  options.forEach(([act,label],i)=>{
    const left=x+i*width
    p.target(act,left,y,width,43)
    if (i===selected || p.g.isDown(act)) {
      p.rect(left+3,y+3,width-6,37,8,i===selected?'#186abe':'#224f82','#64c9ff')
    }
    p.text(label,left+width/2,y+22,16,selected===i?white:ice)
  })
}

export function friends(p:Paint) {
  const {g}=p, {rules}=g.prefs, net=g.net
  const {x,y}=p.panel(608,364,'好友对战','V'+clientVersion,'back')
  const left=x+23, right=x+325
  if(g.canRename){
    const name=g.prefs.nickname
    const width=name?202:136, xx=Math.min(x+544,p.l.panelCloseX-34)-width
    p.target('nickname',xx,y+7,width,44)
    p.rect(xx,y+11,width,37,11,g.isDown('nickname')?'#246090':'#143e66','#548cba')
    p.icon('single',xx+19,y+29,18,ice)
    if(name)p.text('昵称',xx+35,y+30,12,ice,'left')
    p.text(name||'设置昵称',xx+(name?66:35),y+30,15,white,'left',true,width-(name?102:70))
    p.icon('edit',xx+width-19,y+29,18,lime)
  }
  p.rect(x+303,y+60,1,278,0,'#315276')
  p.icon('double',left+10,y+70,21,blue)
  p.text('我来开房',left+29,y+70,17,white,'left')
  p.text('选择赛制',left+260,y+70,13,ice,'right',false)
  selector(p,left,y+94,[['singles','单打  1V1'],['doubles','双打  2V2']],+rules.doubles)
  selector(p,left,y+149,[['target-5','5 分'],['target-11','11 分'],['target-21','21 分']],[5,11,21].indexOf(rules.target))
  p.rect(left,y+204,260,43,10,'#0c284b','#345a7f')
  for (const [i,action] of (['prev','next'] as const).entries()) {
    p.target(action,left+i*130,y+204,130,43)
    p.icon(i?'next':'back',left+23+i*214,y+225,23,g.isDown(action)?lime:white)
  }
  p.icon((['sun','sunset','moon'] as const)[rules.venue],left+85,y+226,20,lime)
  p.text(venues[rules.venue],left+144,y+226,16)
  const info=net.notice || (!g.available?'云端未配置，当前可玩单机':'')
  p.text(info||'把六位房间码告诉球友即可加入',left+130,y+272,14,info?'#ffd29e':ice,'center',false,266)
  p.button('create','创建房间',left,y+296,260,46,true,'play',18)

  p.text('输入房间码',right,y+70,17,white,'left')
  p.text(g.code.length+' / 6',right+260,y+70,13,ice,'right')
  for(let i=0;i<6;i++){
    const xx=right+i*44
    p.rect(xx,y+90,40,40,8,'#061e40',i===g.code.length?lime:'#42688e',1.3)
    if(g.code[i])p.text(g.code[i],xx+20,y+111,23,lime)
    else p.rect(xx+14,y+115,12,2,1,'#567492')
  }
  // Use an in-canvas keypad so the OS keyboard never covers the game in landscape.
  const keys=['1','2','3','4','5','6','7','8','9','清空','0','删除']
  keys.forEach((key,i)=>{
    const action:Action=i===9?'clear-code':i===11?'erase':`digit-${Number(key)}`
    const xx=right+i%3*88, yy=y+139+Math.floor(i/3)*38
    p.target(action,xx-1,yy-1,86,38)
    p.rect(xx,yy,84,34,8,g.isDown(action)?'#2580cc':'#1d416a','#325b82')
    p.text(key,xx+42,yy+18,key.length===1?18:14,key.length===1?white:ice)
  })
  if (g.code.length===6) p.button('join','加入房间',right,y+296,260,46,true,'next',18)
  else inactive(p,'加入房间',right,y+297,260)
  if (net.busy) {
    p.targets=[]
    const b=p.panel(340,158,'连接球场','CONNECTING')
    p.text(net.status==='reconnecting'?'正在恢复原来的座位…':'正在连接对战服务…',b.x+170,b.y+74,16,ice)
    p.button('leave','取消',b.x+90,b.y+98,160,42)
  }
}

function seatMenu(p:Paint,room:Room,at:number) {
  p.targets=[]
  const host=p.g.net.host, seat=room.seats[at]
  const human=seat && !seat.bot
  const title=human?'移出球友':seat?'机器人设置':'空位设置'
  const {x,y}=p.panel(392,host && !human?249:175,title,at%2?'ORANGE':'BLUE','close-seat')
  if (human) {
    p.text('确定将'+seat.name+'移出房间吗？',x+196,y+82,16,ice)
    p.button('close-seat','取消',x+24,y+111,164,44)
    p.button('kick','移出房间',x+204,y+111,164,44,true)
    return
  }
  if (host) {
    p.text(seat?'调整机器人难度':'添加机器人',x+24,y+73,15,ice,'left')
    for(const level of [1,2,3] as const) {
      p.button(`level-${level}`,skills[level],x+24+(level-1)*118,y+94,108,44,seat?.bot===level)
    }
    if (seat) p.button('level-0','移除机器人',x+202,y+179,166,46)
    p.button('move-seat',seat?'与它换位':'移到这里',x+24,y+179,seat?166:344,46,!seat,'next')
  } else {
    p.text('换位后，所有球友需要重新准备。',x+196,y+78,15,ice)
    p.button('move-seat','确认换位',x+24,y+111,344,44,true,'next')
  }
}

export function lobby(p:Paint) {
  const {g}=p, {net}=g, room=net.room!
  const {rules,seats}=room, {host}=net
  const {x,y}=p.panel(608,354,'好友房','LOBBY')
  p.text('房间码',x+215,y+30,14,ice,'right')
  p.rect(x+226,y+11,134,39,10,'#092242','#4e829c')
  p.text(room.code,x+293,y+32,26,lime)
  p.text((rules.doubles?'双打':'单打')+'  ·  '+rules.target+' 分  ·  '+venues[rules.venue],x+381,y+32,14,white,'left')
  for (const side of [0,1] as const) {
    const xx=x+20+side*298, color=side?orange:blue
    p.rect(xx,y+65,270,177,15,side?'#382f3c':'#0d345a',side?'#9c6851':'#356e9d')
    p.rect(xx+14,y+80,4,16,2,color)
    p.text(side?'橙队':'蓝队',xx+26,y+88,16,color,'left')
    p.text(side===g.team?'我方':'对方',xx+253,y+88,13,color,'right')
    if(side===g.team&&room.outfits){
      p.target('wardrobe',xx+83,y+66,104,40)
      p.rect(xx+88,y+72,94,30,14,g.isDown('wardrobe')?'#23628c':'#0a2546','#649ac6')
      p.icon('shirt',xx+114,y+87,18,lime)
      p.text('装扮',xx+146,y+88,14)
    }
    seats.forEach((seat,i)=>{
      if (teamOf(i)!==side) return
      const top=y+108+(i>1?62:0), h=rules.doubles?54:116
      const mine=seat?.id===net.id, owner=seat?.id===room.host
      const action:Action=`seat-${i}`
      const rename=mine && g.canRename
      const editable=!mine && (host || !seat || !!seat.bot)
      if (editable || rename) p.target(rename?'nickname':action,xx+12,top,246,h)
      p.rect(xx+12,top,246,h,11,g.isDown(rename?'nickname':action)?'#235884':'rgba(3,18,41,.50)',mine?lime:'rgba(209,231,255,.24)')
      const center=top+h/2
      p.dot(xx+40,center,20,side?'#975440':'#18599b',mine?lime:color)
      if(seat){
        const outfit=seat.outfit??(mine?g.prefs.outfit:originals[i])
        drawBadge(p.c,'player',i,outfit,xx+40,center,41)
        if(mine){
          p.dot(xx+25,center+13,9,lime)
          p.text('我',xx+25,center+14,11,ink)
        }
      }else p.text('+',xx+40,center,21,ice)
      const label=seat?.name||'等待球友'
      const badge=seat ? !seat.online?'断线':owner?'房主':seat.bot?skills[seat.bot]:seat.ready?'已准备':'待准备' : host?'加机器人':'换位'
      p.text(label,xx+65,center-(rename?9:0),16,mine?lime:seat?white:ice,'left',true,120)
      if(rename){
        p.icon('edit',xx+72,center+11,14,ice)
        p.text('修改昵称',xx+84,center+11,12,ice,'left')
      }
      p.text(badge,xx+232,center,13,seat?.ready&&seat.online?lime:ice,'right')
      if (editable) p.icon('next',xx+244,center,14,ice)
    })
  }
  p.dot(x+306,y+154,19,'#102346','#61799d',1.3)
  p.text('VS',x+306,y+155,15,white)
  const empty=seats.some(s=>!s), ready=seats[net.me]?.ready
  const hint=room.waiting.length?'正在等球友重连':host?
    empty?g.canShare?'分享邀请卡片或六位房间码，点空位可添加机器人':'把房间码告诉好友，或点空位添加机器人':canStart(room)?'阵容已就绪，可以开赛':'等待球友准备，调整阵容后需要重新准备':
    ready?'已准备，等待房主开赛':'点空位或机器人换位，选好队伍后点准备'
  const notice=net.notice||(!room.invite?'好友房服务待更新，暂不支持邀请卡片和重连倒数':
    !room.nicknames && g.prefs.nickname?'好友房服务待更新，本房间暂用球友编号':
    !room.outfits?'房间服务待更新，个人装扮仅自己可见':g.temporaryOutfit?'本机存储不可用，装扮仅本次有效':'')
  p.text(notice||hint,x+304,y+265,14,notice?'#ffc398':ice)
  p.button('leave','离开房间',x+20,y+287,146,46,false,'back',15)
  if (host) {
    if (empty) p.button('fill','机器人补齐',x+177,y+287,149,46,false,'double',15)
    else p.text('点击球员管理位置',x+251,y+311,13,ice)
    if (canStart(room)) p.button('begin','开始比赛',x+338,y+287,250,46,true,'play',18)
    else if (g.canShare) p.button('invite','邀请好友',x+338,y+287,250,46,true,'double',18)
    else inactive(p,empty?'等待球友加入':'等待准备',x+338,y+288,250)
  } else {
    if(g.canShare)p.button('invite','邀请好友',x+177,y+287,149,46,false,'double',15)
    p.button('ready',ready?'取消准备':'准备',x+(g.canShare?338:178),y+287,g.canShare?250:410,46,!ready,'check',18)
  }
  if (g.selected>=0 && g.selected<seats.length) seatMenu(p,room,g.selected)
}

export function confirmInvite(p:Paint) {
  const {x,y}=p.panel(408,190,'收到好友邀请','INVITATION')
  p.text('加入房间 '+p.g.invitation!.code+' ？',x+204,y+73,19,lime)
  p.text(p.g.net.room?.arena==='ranked'&&p.g.net.room.status==='playing'?'退出当前排位将判负并扣 16 分':p.g.match?'将结束当前单机进度，再尝试加入':p.g.net.queue?'将取消本次匹配，再尝试加入':'将退出当前房间，再尝试加入',x+204,y+102,15,ice)
  p.button('decline','留在这里',x+22,y+126,171,43)
  p.button('accept','加入房间',x+211,y+126,175,43,true,'next')
}

export function waiting(p:Paint) {
  const {room,busy,secondsLeft}=p.g.net
  if (room?.countdown&&!busy) {
    const x=p.l.w/2,y=p.l.h/2-6,b=p.l.full
    p.rect(b.x,b.y,b.w,b.h,0,'rgba(2,16,37,.46)')
    p.dot(x,y,65,'rgba(5,27,54,.89)','#64849e',2)
    const start=-Math.PI/2
    p.dot(x,y,65,undefined,lime,5,start,start+2*Math.PI*room.countdown/3)
    p.text(room.countdown,x,y+2,78,lime)
    p.rect(x-119,y+85,238,39,20,'rgba(6,29,54,.93)')
    p.icon(room.countdownBot?'double':'check',x-96,y+104,18,lime)
    const text=room.intro?(room.arena==='ranked'?'排位赛':'快速匹配')+' · 即将开赛':room.countdownBot?'机器人代打 · 即将继续':p.g.returned?'已回原位 · 由你操作':'球友已重连 · 即将继续'
    p.text(text,x+12,y+105,16)
    return
  }
  const {x,y}=p.panel(366,176,p.g.waiting,'')
  let hint='连接恢复后将自动回到房间'
  if(room?.arena&&room.status==='playing'){
    const who=busy?'自己':room.waiting.join('、')
    hint=who+'掉线，剩余 '+(busy?secondsLeft:room.waitSeconds??0)+' 秒，超时判负'
  }else if(room?.status==='playing'&&!room.invite)hint='旧版服务保位时间较短，请尽快恢复连接'
  else if(busy&&room?.status==='playing'){
    const grace=secondsLeft-STAND_IN_MS/1000
    hint=grace>0?'保位剩余约 '+grace+' 秒，重连后倒数 3 秒':'可能已由机器人代打，还可尝试回位 '+secondsLeft+' 秒'
  }else if(!busy&&room?.waiting.length&&room.waitSeconds!==undefined){
    const name=room.waiting.length===1?room.waiting[0]:'球友'
    hint='为'+name+'保位 '+room.waitSeconds+' 秒，超时后由机器人代打'
  }else if(room?.paused&&!busy)hint='房主继续后即可回到球场'
  p.text(hint,x+183,y+81,15,ice,'center',true,336)
  if(room?.arena==='ranked')p.text('请保持连接，退赛将扣 16 分',x+183,y+131,15,lime)
  else p.button('leave',busy?'放弃重连并退出':'离开房间',x+78,y+111,210,44,false,'back')
}
