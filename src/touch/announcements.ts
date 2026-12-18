import { FRIEND_VERSION } from '../game/protocol'
import type { TouchHost } from './host'
import type { Icon } from './paint'

// 每次发版只维护当前公告。改文案时保留版本号，已看过的玩家不会再收到弹窗。
export const announcement = {
  version: FRIEND_VERSION,
  title: '训练场与闯关挑战',
  icon: 'target',
  highlights: [
    ['多球训练', '自由练习不限球数，还可单练高远、吊球、跳杀、假吊和扑救。'],
    ['落点挑战', '瞄准四角靶区得分，挑战六个关卡，收集 18 颗星。'],
    ['训练记录', '查看命中率、完美击球率和最长连击，成绩仅保存在本机。']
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
