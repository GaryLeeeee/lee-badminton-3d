import { mkdirSync, writeFileSync } from 'node:fs'
import { touchBundle } from './touch-bundle.mjs'

const js = await touchBundle('src/touch/browser.ts')
const page = `<!doctype html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no,viewport-fit=cover">
<title>飞羽对决 · 触屏版</title>
<style>
*{box-sizing:border-box;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
body{background:#092243;color:white;margin:0;overflow:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
canvas{position:fixed;inset:0;width:100%;height:100%}
output{position:fixed;left:15%;right:15%;top:45%;text-align:center;pointer-events:none;font:bold 16px system-ui}
</style></head>
<body><canvas aria-label="3D 羽毛球场"></canvas><output></output><script>${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
mkdirSync('dist', {recursive:true})
writeFileSync('dist/touch.html',page)
console.log('触屏预览已生成 dist/touch.html')
