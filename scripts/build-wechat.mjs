import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { touchBundle } from './touch-bundle.mjs'

const config = 'wechat/project.config.json'
const appid = process.env.WECHAT_APPID?.trim()
if (appid && !/^wx[a-z0-9]{16}$/i.test(appid)) {
  throw Error('WECHAT_APPID 格式不正确，请填写小游戏 AppID，或留空使用本地配置。')
}
const js = await touchBundle('wechat/src/main.ts', ['wechat/src/compat.ts'])
const existing = existsSync(config)
const project = JSON.parse(readFileSync(existing ? config : 'wechat/project.config.example.json', 'utf8'))
if (!existing || appid || project.appid === 'touristappid') {
  project.appid = appid || ''
  writeFileSync(config, JSON.stringify(project, null, 2) + '\n')
}
writeFileSync('wechat/game/game.js', js)
console.log('微信小游戏已构建，使用微信开发者工具导入 wechat/。入口文件 ' + Math.round(Buffer.byteLength(js) / 1024) + ' KiB')
if (!project.appid) console.log('本机尚未绑定 AppID。导入时请选择有开发权限的小游戏 AppID。')
