import { FRIEND_VERSION } from '../game/protocol'
import type { TouchHost } from './host'
import type { Icon } from './paint'

// 每次发版只维护当前公告。改文案时保留版本号，已看过的玩家不会再收到弹窗。
export const announcement = {
  version: FRIEND_VERSION,
  title: '我的球员与个性装扮',
  icon: 'shirt',
  highlights: [
    ['自由搭配', '在首页点「装扮」，挑选形象、肤色、球衣、球拍和皮肤。'],
    ['试穿预览', '左右滑动查看全身，切换蓝橙队色，满意后保存到本机。'],
    ['联机亮相', '好友房和在线匹配可见彼此装扮，外观不影响比赛属性。']
  ]
} as const satisfies {
  version: `${number}.${number}.${number}`
  title: string
  icon: Icon
  highlights: readonly [Highlight, Highlight, Highlight]
}

type Highlight = readonly [title: string, detail: string]
export const clientVersion = announcement.version
export const announcementKey = 'feather-announcement-v1'

// Only the highest version shown matters, even after skipping releases or rolling back.
export function hasNewAnnouncement(host: Pick<TouchHost, 'read'>) {
  let seen: unknown
  try { seen = host.read(announcementKey) } catch { return true }
  if (typeof seen !== 'string' || !/^\d+\.\d+\.\d+$/.test(seen)) return true
  const previous = seen.split('.').map(Number)
  const current = clientVersion.split('.').map(Number)
  for (let i = 0; i < current.length; i++) {
    if (current[i] !== previous[i]) return current[i] > previous[i]
  }
  return false
}
