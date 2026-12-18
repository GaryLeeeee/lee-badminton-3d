# lee-badminton-3d

**飞羽对决 · Feather Rush** 是一款 3D 羽毛球游戏，优先开发微信小游戏。微信版支持单机、好友房、单打、双打和自选难度的机器人，电脑端还支持同屏双人和局域网对战。

[微信接入与操作](docs/WECHAT.md) · [微信云托管](docs/CLOUDRUN.md) · [开发计划](docs/ROADMAP.md) · [技术架构](docs/ARCHITECTURE.md) · [电脑端玩法](docs/PLAY.md) · [桌面开发](docs/DEVELOPMENT.md) · [打包与分发](docs/PACKAGING.md)

![微信接口模拟环境下的触屏双打，左侧摇杆，右侧四种击球按钮](docs/images/touch-doubles.png)

## 微信小游戏 · V0.4.1 触控与帧率

点左上角比分牌旁的暂停键，进入「操作设置」可选 30、45 或 60 帧，默认 60 帧。单机和好友房共用本机设置。触屏版已移除冲刺键和击球振动。

点首页「战绩」可看近 100 场的胜率、连胜、球速、杀球和最长回合。单机练习保存在本机。好友房需自己开启记录，球友榜能查交手和搭档表现，微信好友榜单独授权、单独上榜。[战绩与 MySQL 接入](docs/RECORDS.md)

好友房可分享微信卡片。在「好友对战」页设置昵称，也可以在开赛前点自己的座位改名。对战断线后全场暂停保位 45 秒，重连后一起倒数 3、2、1。超过 45 秒可由机器人临时代打，原玩家在断线后 2 分钟内可回到仍在进行的原局。

使用 Node.js 22，在仓库根目录执行以下命令。

```sh
npm ci
npm run build:wechat
```

在微信开发者工具导入 `wechat/`，选择「小游戏」，使用有权限的小游戏 AppID。首页「对战设置 → 操作设置」可调整左右手、按键大小、画质、帧率和新手提示。

运行 `npm run dev:online`，用多个窗口打开同一个本机地址，点「好友对战」建房或输入六位码。V0.4.1 可沿用 [V0.4.0 云托管服务](docs/CLOUDRUN.md)和数据库。

**暂时没有 AppID** 也能体验。执行 `npm run build:touch`，用支持 WebGL 2 的浏览器打开 `dist/touch.html`，横屏使用触屏或鼠标操作。

## 电脑端 · 键盘与局域网

安装依赖后运行 `npm run dev`。浏览器会自动打开，若未弹出，打开终端打印的「本机游戏」地址，默认是 `http://127.0.0.1:3789/`。按 `Ctrl+C` 停止服务。[查看电脑端双打画面](docs/images/doubles.png)

| 想怎么玩 | 操作 |
| --- | --- |
| 单人练习 | 选「单打」或「双打」→「快速开赛」。空格发球，每次来球再按一次空格。 |
| 两人共用键盘 | 「对战设置」→「双人对抗」，双打还可选「双人组队」。 |
| 多台电脑联机 | 房主点「局域网联机」→「创建房间」→「复制邀请链接」。朋友用同一局域网内的电脑浏览器打开即可加入。 |
| 离线游玩 | 运行 `npm run build`，双击 `dist/offline.html`。单文件版可以加入邀请，建房需启动本机服务。 |

## 开发与维护

- `npm run typecheck` 和 `npm test` 检查类型、比赛规则、触控与联机逻辑。
- 安装 MySQL 8 后可运行 `npm run test:mysql`，在独立临时实例验证建表、结算、保留与删除。
- `npm run test:wechat` 在 Chrome 中模拟微信接口并验证触屏预览。`npm run test:online` 验证好友房和本地部署程序。`npm run test:browser` 验证电脑端操作与多人同步。
- `npm run build` 生成浏览器资源、本机服务和离线单文件。桌面版支持 Apple 芯片 Mac（macOS 13+）和 Windows x64。
- 游戏采用 TypeScript、Three.js 和 Node.js。场景、角色与动作由程序生成。击球声采用真实录音和合成音效。客户端依赖许可见 [第三方声明](THIRD_PARTY_NOTICES.txt)，云托管依赖许可随部署包的 `LICENSES.txt` 分发。
