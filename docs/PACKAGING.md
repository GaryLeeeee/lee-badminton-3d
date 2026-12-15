# 电脑端打包与分发

[返回首页](../README.md) · [微信小游戏构建](WECHAT.md) · [桌面开发](DEVELOPMENT.md) · [玩家指南](PLAY.md)

## 选择产物

| 目标 | 生成位置 | 交付内容 |
| --- | --- | --- |
| 离线单机、同屏双人 | `dist/offline.html` | 一个 HTML 文件，浏览器直接打开 |
| 局域网服务 | `dist/server.cjs`、`dist/public/` | 保持二者同级，在 `dist` 的上级目录执行 `node dist/server.cjs --open` |
| Apple 芯片 Mac，macOS 13+ | `test-results/packages/飞羽对决.app` | 用访达压缩整个应用后分享 ZIP |
| Windows x64 | `test-results/packages/飞羽对决-Windows-x64.zip` | 分享完整 ZIP，解压后运行「启动飞羽对决.cmd」 |

## 构建命令

按[开发接入](DEVELOPMENT.md)安装依赖。浏览器版和局域网服务只需运行 `npm run build`。

同时打包 Mac 和 Windows 时，使用已安装 Xcode 命令行工具、Python 3 的 macOS，执行以下命令。

```sh
npm run package
```

[打包脚本](../scripts/package.mjs)会先使用[运行时脚本](../scripts/runtimes.sh)下载并校验平台运行时，随后编译 Mac 启动器、组装应用和 Windows 压缩包。若已完成构建和运行时准备，可用 `node scripts/package.mjs mac` 或 `node scripts/package.mjs win` 单独组装。

## 分发注意事项

- 仅邀请朋友联机时，分享房间内的邀请链接即可。朋友无需下载桌面包。
- Mac 构建使用本地临时签名，未做 Developer ID 签名或 Apple 公证。面向其他用户正式分发时，请参考 [Apple 分发与公证说明](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)。
- 保留打包生成的第三方许可文件。更新依赖后，核对 [THIRD_PARTY_NOTICES.txt](../THIRD_PARTY_NOTICES.txt) 与 `dist/public/licenses.txt`。
