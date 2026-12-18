import { build } from 'esbuild'
import { copyFileSync, mkdirSync, rmSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const preview = process.argv.includes('--preview')
const out = 'dist/cloudrun'
const files = ['Dockerfile','server.cjs','LICENSES.txt','schema.sql','upgrade-0.5.0.sql']
if (!preview) mkdirSync(out, {recursive:true})
const buildResult=await build({
  entryPoints:[preview ? 'src/server/preview.ts' : 'src/server/cloud.ts'],
  platform:'node', format:'cjs', target:'node22', bundle:true,
  outfile:preview ? 'dist/preview.cjs' : out + '/server.cjs',
  external:['bufferutil','utf-8-validate'], legalComments:'none',metafile:true
})
if (!preview) {
  copyFileSync('cloudrun/Dockerfile',out+'/Dockerfile')
  for(const file of files.filter(f=>f.endsWith('.sql'))) copyFileSync('cloudrun/'+file,out+'/'+file)
  const modules=new Set(Object.keys(buildResult.metafile.inputs).map(file=>
    file.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]).filter(Boolean))
  const notices=[...modules].sort().map(name=>{
    const base='node_modules/'+name
    const license=readdirSync(base).find(file=>/^licen[cs]e(\.(md|txt))?$/i.test(file))
    // @redis/client 5.12.5 omits its upstream MIT text from the npm tarball.
    if(!license&&name==='@redis/client')return name+'\n'+readFileSync('cloudrun/node-redis.LICENSE','utf8')
    if(!license)throw Error('License missing for '+name)
    return name+'\n'+readFileSync(base+'/'+license,'utf8')
  })
  writeFileSync(out+'/LICENSES.txt',notices.join('\n\n'))
  const archive='badminton-cloudrun.zip'
  rmSync('dist/'+archive,{force:true})
  // Only ship the runtime, schema and licenses. Never include local settings.
  if (process.platform === 'win32') {
    execFileSync('powershell.exe', ['-NoProfile','-Command',
      'Compress-Archive -Path '+files.join(',')+' -DestinationPath ../'+archive], {cwd:out})
  } else {
    execFileSync('zip', ['-q','-X','../'+archive,...files], {cwd:out})
  }
  console.log('微信云托管部署包已生成 dist/'+archive)
}
