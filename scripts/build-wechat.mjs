import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { touchBundle } from './touch-bundle.mjs'
import { Resvg } from '@resvg/resvg-js'
import { build } from 'esbuild'

const config = 'wechat/project.config.json'
const appid = process.env.WECHAT_APPID?.trim()
if (appid && !/^wx[a-z0-9]{16}$/i.test(appid)) {
  throw Error('WECHAT_APPID 格式不正确，请填写小游戏 AppID，或留空使用本地配置。')
}
const settings = existsSync('wechat/cloud.local.json') ? 'wechat/cloud.local.json' : 'wechat/cloud.example.json'
const local = JSON.parse(readFileSync(settings,'utf8'))
const env = (process.env.WECHAT_CLOUD_ENV ?? local.env ?? '').trim()
const service = (process.env.WECHAT_CLOUD_SERVICE ?? local.service ?? 'badminton').trim()
if ((env && !/^[a-zA-Z0-9_-]{1,100}$/.test(env)) || !/^[a-z][a-z0-9-]{0,19}$/.test(service)) {
  throw Error('微信云托管环境 ID 或服务名无效')
}
const js = await touchBundle('wechat/src/main.ts', ['wechat/src/compat.ts'], {
  __WX_CLOUD__:JSON.stringify({env,service})
})
const existing = existsSync(config)
const project = JSON.parse(readFileSync(existing ? config : 'wechat/project.config.example.json', 'utf8'))
if (!existing || appid || project.appid === 'touristappid') {
  project.appid = appid || ''
  writeFileSync(config, JSON.stringify(project, null, 2) + '\n')
}
writeFileSync('wechat/game/game.js', js)
await build({entryPoints:['wechat/src/open-data.ts'],outfile:'wechat/game/open-data/index.js',
  bundle:true,format:'iife',platform:'browser',target:'es2019',charset:'utf8',minify:!process.env.DEBUG_BUILD})
const share=new Resvg(readFileSync('wechat/share.svg'),{font:{loadSystemFonts:false}})
writeFileSync('wechat/game/share.png',share.render().asPng())
console.log('微信小游戏已构建，使用微信开发者工具导入 wechat/。入口文件 ' + Math.round(Buffer.byteLength(js) / 1024) + ' KiB')
if (!project.appid) console.log('本机尚未绑定 AppID。导入时请选择有开发权限的小游戏 AppID。')
console.log(env ? '已配置微信云托管好友房。' : '未配置云托管，单机可玩。本机联机预览请用 npm run dev:online。')
