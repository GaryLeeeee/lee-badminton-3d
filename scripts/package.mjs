import {Resvg} from '@resvg/resvg-js'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,rmSync,cpSync,readFileSync,writeFileSync,copyFileSync,chmodSync} from 'node:fs'
import {resolve,join} from 'node:path'
const run=(cmd,args,options={})=>execFileSync(cmd,args,{stdio:'inherit',...options})
const root=resolve(process.env.RUNTIME_DIR||'test-results/runtime')
const target=resolve(process.env.PACKAGE_DIR||'test-results/packages')
const mac=join(target,'飞羽对决.app'),win=join(target,'FeatherRush')
const packageFile=join(target,'飞羽对决-Windows-x64.zip')
const macDir=join(root,'macarm/node-v22.24.0-darwin-arm64')
const mk=dir=>mkdirSync(dir,{recursive:true})
function copyGame(out){
  mk(out)
  cpSync('dist/public',join(out,'public'),{recursive:true})
  copyFileSync('dist/server.cjs',join(out,'server.cjs'))
  copyFileSync(join(macDir,'LICENSE'),join(out,'Node-LICENSE.txt'))
}
if(process.argv[2]!=='win'){
  rmSync(mac,{recursive:true,force:true})
  const app=join(mac,'Contents'),bin=join(app,'MacOS'),res=join(app,'Resources')
  mk(bin);mk(res)
  const iconset=resolve('test-results/FeatherRush.iconset')
  mk(iconset)
  const svg=readFileSync('native/Icon.svg','utf8')
  for(const n of [16,32,128,256,512])for(const s of [1,2]){
    const image=new Resvg(svg,{fitTo:{mode:'width',value:s*n}})
    writeFileSync(join(iconset,`icon_${n}x${n}${s===2?'@2x':''}.png`),image.render().asPng())
  }
  run('/usr/bin/iconutil',['-c','icns',iconset,'-o',join(res,'FeatherRush.icns')])
  copyFileSync('native/Info.plist',join(app,'Info.plist'))
  copyGame(res)
  copyFileSync(join(macDir,'bin/node'),join(res,'node'))
  chmodSync(join(res,'node'),0o755)
  run('/usr/bin/swiftc',['-parse-as-library','-swift-version','5','-O','-target','arm64-apple-macosx13.0','-framework','Cocoa','-framework','WebKit','native/App.swift','-o',join(bin,'FeatherRush')])
  run('/usr/bin/codesign',['--force','--sign','-',mac])
  run('/usr/bin/codesign',['--verify','--deep','--strict','--verbose=2',mac])
  console.log(mac)
}
if(process.argv[2]!=='mac'){
  rmSync(win,{recursive:true,force:true})
  const winNode=join(root,'win32/package/bin/node.exe')
  if(createHash('sha256').update(readFileSync(winNode)).digest('hex')!=='f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825')throw Error('Invalid Node for Windows')
  const res=join(win,'game')
  copyGame(res)
  copyFileSync(winNode,join(res,'node.exe'))
  const cmd=['@echo off','chcp 65001 >nul','title Feather Rush','pushd "%~dp0game"','".\\node.exe" server.cjs --open','if errorlevel 1 pause','popd','']
  writeFileSync(join(win,'启动飞羽对决.cmd'),cmd.join('\r\n'))
  writeFileSync(join(win,'玩法.txt'),'\ufeff'+[
    '飞羽对决 · Windows 64 位','',
    '先完整解压，再双击“启动飞羽对决.cmd”。游戏会在默认桌面浏览器中打开。请保留命令窗口，结束游戏时关闭它。',
    '单机按空格发球，每次来球再按一次空格。WASD 移动，J 高远，K 吊球，L 杀球，Shift 冲刺。',
    '联机选“局域网联机”创建房间，复制链接给同一局域网内的朋友，用浏览器打开加入。房主可补齐机器人。','',
    '遇到网络提示时，在可信任的专用网络上允许局域网访问。'
  ].join('\r\n'))
  rmSync(packageFile,{force:true})
  run('python3',['-c',[
    'from sys import argv',
    'from pathlib import Path',
    'from zipfile import ZipFile,ZIP_DEFLATED',
    'with ZipFile(argv[1],"w",compression=ZIP_DEFLATED,compresslevel=8) as z:',
    '    for f in sorted(Path("FeatherRush").rglob("*")):',
    '        if f.is_file(): z.write(f)',
  ].join('\n'),packageFile],{cwd:target})
  console.log(packageFile)
}
