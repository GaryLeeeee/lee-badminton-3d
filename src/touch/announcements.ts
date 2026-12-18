import { FRIEND_VERSION } from '../game/protocol'
import type { TouchHost } from './host'
import type { Icon } from './paint'

// 每次发版只维护当前公告。改文案时保留版本号，已看过的玩家不会再收到弹窗。
export const announcement = {
  version: FRIEND_VERSION,
  title: '滑动瞄准与跳杀',
  icon: 'smash',
  highlights: [
    ['滑动瞄准', '在击球键上左右滑动选落点，跑位和瞄准可分开。'],
    ['跳杀与假吊', '「跳杀」亮起时，点按强攻，下滑假杀真吊。'],
    ['极限扑救', '低球差一步时按击球键扑救，起身后再出手。']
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
