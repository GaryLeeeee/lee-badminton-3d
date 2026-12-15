import {build} from 'esbuild'
import {mkdirSync,rmSync,readFileSync,writeFileSync,cpSync,existsSync} from 'node:fs'
const out='dist/public'
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true})
cpSync('public',out,{recursive:true})
const shared={bundle:true,minify:!process.env.DEBUG_BUILD,legalComments:'none',logLevel:'warning'}
await build({...shared,platform:'node',format:'cjs',target:'node20',entryPoints:['src/server/main.ts'],outfile:'dist/server.cjs',external:['bufferutil','utf-8-validate']})
await build({...shared,entryPoints:['src/client/main.ts'],outfile:out+'/game.js',target:'es2021',loader:{'.woff2':'dataurl','.wav':'binary'},define:{'process.env.NODE_ENV':'"production"'}})
const notices=['three','ws','lucide','@fontsource/barlow','@fontsource/barlow-condensed','@fontsource/rajdhani','@fontsource-variable/noto-sans-sc'].map(dep=>{
  const path='node_modules/'+dep+'/'
  const license=['LICENSE','LICENSE.txt','LICENSE.md','OFL.txt'].find(f=>existsSync(path+f))
  if(!license)throw Error('License missing for '+dep)
  return dep+'\n'+readFileSync(path+license,'utf8')
}).join('\n\n')+'\n\n'+readFileSync('src/audio/NOTICE.txt','utf8')
writeFileSync(out+'/licenses.txt',notices)
const read=f=>readFileSync(out+'/'+f,'utf8')
const html=read('index.html').replace('<link rel="stylesheet" href="game.css">',()=>'<style>'+read('game.css')+'</style>').replace('<script src="game.js" defer></script>',()=>'<script>'+read('game.js').replace(/<\/script/gi,'<\\/script')+'</script>')
writeFileSync('dist/offline.html',html+'\n<!--\n'+notices.replace(/-->/g,'--&gt;')+'\n-->')
console.log('Built server, browser game and offline file.')
