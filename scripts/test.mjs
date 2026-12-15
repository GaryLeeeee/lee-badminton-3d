import {build} from 'esbuild'
import {mkdirSync,readdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
mkdirSync('test-results',{recursive:true})
const files = readdirSync('tests').filter(n=>n.endsWith('.test.ts')).map(f=>'tests/'+f)
await build({entryPoints:files,loader:{'.wav':'binary'},platform:'node',bundle:true,outdir:'test-results',format:'cjs',outExtension:{'.js':'.cjs'},sourcemap:'inline',target:'node20'})
const run = spawnSync(process.execPath,['--enable-source-maps','--test',...files.map(f=>f.replace('tests/','test-results/').replace('.ts','.cjs'))],{stdio:'inherit'})
process.exitCode = run.status ?? 1
