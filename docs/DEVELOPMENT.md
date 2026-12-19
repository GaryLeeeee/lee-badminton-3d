# 电脑端开发接入

[返回首页](../README.md) · [微信小游戏开发](WECHAT.md) · [模块与联机协议](ARCHITECTURE.md) · [桌面打包](PACKAGING.md)

## 第一次运行

使用 Node.js 22 和 npm。在包含 `package-lock.json` 的仓库根目录运行以下命令。首次安装需要访问 npm，运行游戏无需数据库、账号或云服务。

```sh
node --version
npm ci
npm run dev
```

看到 `FEATHER_READY` 和本机地址后，打开该地址，点「快速开赛」，按空格。界面显示发球速度即说明渲染、输入和比赛逻辑已连通。`Ctrl+C` 停止服务。

`npm run dev` 会构建一次并启动浏览器。服务启动时把静态文件读到内存，修改代码后需停止服务、重新运行该命令并刷新页面。

## 分开构建和启动

```sh
npm run build
npm run serve -- --port=4789 --no-discovery
```

此时可手动打开 `http://127.0.0.1:4789/`。若想自动打开浏览器，将 `serve` 换成 `start`。

| 选项 | 作用 |
| --- | --- |
| 默认端口 | HTTP 与 WebSocket 共用 TCP 3789，被占用时依次尝试到 3813。 |
| `--port=4789` | 固定端口，被占用时直接报错。`--port=0` 由系统分配空闲端口。 |
| `--no-discovery` | 关闭 UDP 43789 房间发现。局域网仍可通过完整链接访问。 |
| `--parent` | 标准输入关闭时结束服务，桌面启动器和自动化测试用它管理子进程。 |
| `DEBUG_BUILD=1` | 构建时设置该环境变量可关闭压缩，便于调试。 |

`dist/server.cjs` 和同级 `dist/public/` 一起运行。`dist/offline.html` 内嵌脚本、样式、字体与许可，可单独拷贝。`dist/`、`test-results/` 和 `node_modules/` 均已忽略。

## 按改动选择验证

| 要验证的内容 | 在仓库根目录执行 | 前提与结果 |
| --- | --- | --- |
| 类型与逻辑 | `npm run typecheck`，再执行 `npm test` | 覆盖球路、界线、计分、双打轮转、机器人、房间权限与重连。 |
| 小游戏和好友房 | `npm run test:wechat`、`npm run test:online` | Chrome 模拟微信接口，验证邀请、断网、倒数、触控、图形恢复、两张榜单与删除。 |
| 多实例路由 | `npm run test:cluster` | macOS / Linux，使用临时 Redis 及两份服务进程。可用 `REDIS_SERVER` 指定本机程序路径。 |
| 匹配压测 | `npm run test:load` | 启动独立回环服务，模拟 32 个客户端，验证队列容量、流量、费用预警和停服。 |
| 战绩存储 | `npm run test:mysql` | 需要本机 MySQL 8 的 `mysqld`，可用 `MYSQLD` 指定路径。使用独立临时目录、Unix 套接字和受限运行账号，关闭 TCP，结束时销毁。 |
| 真实保位时长 | `LONG_RECONNECT=1 npm test` | 覆盖 21 秒恢复、45 秒代打、51 秒回位、121 秒超时、装扮恢复及排位断线结算。 |
| 浏览器交互 | `npm run test:browser` | 需要本机 Google Chrome 和可用的局域网 IPv4。覆盖装扮、本地比赛、同屏键盘、训练场、两端及四端同步。 |
| 局域网发现 | `npm run test:lan` | 启动两个独立服务，验证 UDP 发现、入房、装扮与发球。输出标明局域网或本机回环，跨设备广播需另用两台电脑验证。 |
| 离线完整比赛 | `npm run build` 后执行 `node scripts/play.mjs` | Chrome 运行一局双打并重开。截图在 `test-results/match/`。 |

浏览器测试使用 `playwright-core` 的 `chrome` 通道。若某场景失败，先查看 `test-results/issue*.png`，再于构建后执行 `node scripts/browser.mjs keyboard` 单独复现。同样可传 `local`、`multi` 或 `four`。

## 联调定位

- **页面打不开**。确认实际端口。使用默认端口时，可在另一终端运行 `curl -I http://127.0.0.1:3789/`，正常应返回 `200`。
- **能进页面但进不了房间**。检查浏览器网络面板中的 `/play` 连接及 `hello` 消息。用服务实际的 IPv4 地址或本机回环地址，避免自定义域名。
- **只有自动发现失败**。用邀请链接验证 TCP 是否可达。`test:lan` 在一台电脑上运行，跨设备验收仍需另一台电脑实际加入并核对比分。
