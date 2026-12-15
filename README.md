# lee-badminton-3d

**飞羽对决 · Feather Rush** 是一款用键盘操作的桌面 3D 羽毛球游戏。支持单打、双打、同屏双人和局域网对战。缺人时，可为每个空位添加新手、进阶或高手机器人。

[玩法与联机](docs/PLAY.md) · [开发接入](docs/DEVELOPMENT.md) · [技术架构与协议](docs/ARCHITECTURE.md) · [打包与分发](docs/PACKAGING.md)

![蔚蓝海岸球场双打实机画面，蓝队和橙队正在进行第 13 拍对攻](docs/images/doubles.png)

## 从源码启动

准备 Node.js 22、npm 和支持 WebGL 2 的桌面浏览器。在仓库根目录运行以下命令。

```sh
npm ci
npm run dev
```

浏览器会自动打开。若未弹出，打开终端打印的「本机游戏」地址，默认是 `http://127.0.0.1:3789/`。按 `Ctrl+C` 停止服务。

## 开始比赛

| 想怎么玩 | 操作 |
| --- | --- |
| 单人练习 | 选「单打」或「双打」→「快速开赛」。空格发球，每次来球再按一次空格。 |
| 两人共用键盘 | 「对战设置」→「双人对抗」，双打还可选「双人组队」。 |
| 多台电脑联机 | 房主点「局域网联机」→「创建房间」→「复制邀请链接」。朋友用同一局域网内的电脑浏览器打开即可加入。 |
| 离线游玩 | 运行 `npm run build`，双击 `dist/offline.html`。单文件版可以加入邀请，建房需启动本机服务。 |

## 开发与维护

- `npm run typecheck` 和 `npm test` 检查类型、比赛规则与联机逻辑。
- `npm run build` 生成浏览器资源、本机服务和离线单文件。桌面版支持 Apple 芯片 Mac（macOS 13+）和 Windows x64。
- 游戏采用 TypeScript、Three.js 和 Node.js。场景、角色、动作及音效由程序生成。依赖许可见 [第三方声明](THIRD_PARTY_NOTICES.txt)。
