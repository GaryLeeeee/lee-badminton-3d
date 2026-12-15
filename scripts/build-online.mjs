import { build } from 'esbuild'
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const preview = process.argv.includes('--preview')
const out = 'dist/cloudrun'
const files = ['Dockerfile','server.cjs','LICENSE-ws.txt']
if (!preview) mkdirSync(out, {recursive:true})
await build({
  entryPoints:[preview ? 'src/server/preview.ts' : 'src/server/cloud.ts'],
  platform:'node', format:'cjs', target:'node22', bundle:true,
  outfile:preview ? 'dist/preview.cjs' : out + '/server.cjs',
  external:['bufferutil','utf-8-validate'], legalComments:'none'
})
if (!preview) {
  copyFileSync('cloudrun/Dockerfile',out+'/Dockerfile')
  copyFileSync('node_modules/ws/LICENSE',out+'/LICENSE-ws.txt')
  const archive='badminton-cloudrun.zip'
  rmSync('dist/'+archive,{force:true})
  // Only include the runtime and its license. Do not archive a workspace or local settings.
  if (process.platform === 'win32') {
    execFileSync('powershell.exe', ['-NoProfile','-Command',
      'Compress-Archive -Path '+files.join(',')+' -DestinationPath ../'+archive], {cwd:out})
  } else {
    execFileSync('zip', ['-q','-X','../'+archive,...files], {cwd:out})
  }
  console.log('微信云托管部署包已生成 dist/'+archive)
}
