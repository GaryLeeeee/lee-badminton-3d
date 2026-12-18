import { arenaTarget } from '../game/arena'
import type { TouchHost } from './host'
import type { Icon } from './paint'

// 每次发版只维护当前公告。改文案时保留版本号，已看过的玩家不会再收到弹窗。
export const announcement = {
  version: '0.5.0',
  title: '在线匹配与排位赛',
  icon: 'trophy',
  highlights: [
    ['快速匹配', `单打、双打均改为 ${arenaTarget('quick')} 分制，不计战绩和积分。`],
    ['排位赛', `开启战绩即可参加。${arenaTarget('ranked')} 分制，单双打独立计分。`],
    ['断线保位', '断线保位 45 秒，排位退赛或掉线超时扣 16 分。']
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
