import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

export async function touchBundle(entry, inject = [], define = {}) {
  const license = readFileSync('node_modules/three/LICENSE', 'utf8') + '\n' + readFileSync('src/audio/NOTICE.txt','utf8')
  const result = await build({
    entryPoints: [entry], inject, define, loader:{'.wav':'binary'}, bundle: true, format: 'iife', platform: 'browser',
    target: 'es2019', charset: 'utf8', legalComments: 'none', minify: !process.env.DEBUG_BUILD,
    banner: {js: '/*! Three.js\n' + license + '\n*/'}, write: false, metafile: true
  })
  const source = Object.keys(result.metafile.inputs)
  const invalid = source.filter(p => p !== 'src/client/audio.ts' &&
    /^(src\/(server|client)\/|node_modules\/(ws|mysql2|playwright-core)\/)/.test(p))
  if (invalid.length) throw new Error('Unexpected desktop dependency: ' + invalid.join(', '))
  return result.outputFiles[0].text
}
