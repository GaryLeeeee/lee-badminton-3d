# 技术架构与联机协议

[返回首页](../README.md) · [微信接入](WECHAT.md) · [后续计划](ROADMAP.md) · [桌面开发](DEVELOPMENT.md)

微信小游戏、触屏预览和电脑端共用 TypeScript 比赛引擎与 Three.js 球场。单机由当前设备推进比赛。电脑局域网由房主电脑判分，微信好友房由云托管服务判分。两端共用房间逻辑、比赛引擎和快照插值。

```mermaid
flowchart LR
    W["微信小游戏"] --> T["TouchHost → TouchGame"]
    B["浏览器触屏预览"] --> T
    T -->|好友房| F["FriendClient"]
    F -->|微信云托管或本机预览| H
    T -->|单机输入| L["本地 Match"]
    K["键盘"] --> C["电脑客户端"]
    C -->|本地输入| L["本地 Match"]
    L --> V["Three.js 场景与 HUD"]
    C -->|WebSocket 输入| H["房间 Hub"]
    H --> M["服务端 Match"]
    M -->|正常完赛| R["RecordStore · 内存或 MySQL"]
    T -->|读取个人战绩| H
    T -->|单独授权| S["微信开放数据域"]
    S -->|共享画布| V
    M -->|状态快照| N["客户端插值"]
    N --> V
    D["局域网发现"] -->|UDP 房间列表| H
```

## 接入新平台

触屏端由 [TouchHost](../src/touch/host.ts) 提供画布、屏幕安全区、事件、音频、存储及帧调度。[微信入口](../wechat/src/main.ts) 和 [浏览器入口](../src/touch/browser.ts) 分别实现接口，调用 [mountTouch](../src/touch/app.ts)。新增移动端可先复用浏览器入口，也可实现自己的适配器。平台 API 留在各自入口，比赛引擎只接收统一的 [Input](../src/game/model.ts)。

## 按需求找代码

| 修改目标 | 入口 | 职责 |
| --- | --- | --- |
| 触屏操作与菜单 | [game.ts](../src/touch/game.ts) · [layout.ts](../src/touch/layout.ts) · [menus.ts](../src/touch/menus.ts) · [hud.ts](../src/touch/hud.ts) | 多指输入、安全区、阵容设置与对局按钮 |
| 按键、菜单、比分 | [input.ts](../src/client/input.ts) · [ui.ts](../src/client/ui.ts) · [hud.ts](../src/client/hud.ts) | 玩家按键分配、房间界面、回合提示与计分板 |
| 比赛规则、机器人 | [model.ts](../src/game/model.ts) · [sim.ts](../src/game/sim.ts) | 状态类型、双打轮转、接球分工、难度与计分 |
| 球员装扮 | [选项与校验](../src/game/outfit.ts) · [触屏试穿](../src/touch/wardrobe.ts) · [电脑试穿](../src/client/wardrobe.ts) · [配色](../src/visuals/palette.ts) · [头像](../src/visuals/badges.ts) | 两端共用选项、队色和人物造型，按需替换 3D 部件 |
| 训练场 | [训练规则](../src/game/training.ts) · [记录与进度](../src/game/training-center.ts) · [触屏界面](../src/touch/training.ts) · [键盘界面](../src/client/training.ts) | 喂球、落点评分、星级和本机存档 |
| 球路与判罚 | [flight.ts](../src/game/flight.ts) | 按球种计算阻力与轨迹，判断触网、落点和发球区 |
| 画面与音效 | [stage.ts](../src/visuals/stage.ts) · [athlete.ts](../src/visuals/athlete.ts) · [audio.ts](../src/client/audio.ts) | Three.js 渲染、球员动作、画质调整与 Web Audio 音效 |
| 联机与重连 | [net.ts](../src/client/net.ts) · [protocol.ts](../src/game/protocol.ts) · [hub.ts](../src/server/hub.ts) | 消息类型、座位管理、准备、快照和断线接管 |
| 本机服务 | [main.ts](../src/server/main.ts) · [http.ts](../src/server/http.ts) · [discovery.ts](../src/server/discovery.ts) | 启动参数、HTTP 静态资源、WebSocket 升级、UDP 广播 |
| 桌面入口 | [App.swift](../native/App.swift) · [package.mjs](../scripts/package.mjs) | Mac 用 WKWebView 加载本机页面，Windows 用命令脚本拉起默认浏览器 |

## 比赛如何推进

- `Match.step()` 每次推进 1/90 秒。对打每 3 步发布快照，好友房等待发球或得分时每 9 步一次。击球或阶段变化时立即同步。
- 座位从 0 开始，蓝队为 0、2，橙队为 1、3。双打根据预计接球点分配追球者，队友负责补位。机器人难度影响反应时间、移动速度、选球和击球误差。
- [动作判定](../src/game/technique.ts) 与 [机器人选球](../src/game/tactics.ts) 复用同一球场坐标和固定步长。跳杀、假吊、扑救仍分别使用杀球、吊球、挑球轨迹。只有实际触球才增加击球统计。
- 触屏按下发送一次 `seq`，滑动与松开用同一序号修改 `aim` 和 `feint`。服务端校验方向、出手窗口、体力、收拍和触球位置。旧房间缺少 `techniques` 时继续使用点按输入。紧凑快照在旧球员数组尾部追加动作字段。
- [训练场](../src/game/training.ts)复用 `Match` 的飞行、挥拍和判罚。每球按实际动作与落点评分，结束时写入本机 `feather-training-v1`，只存汇总、最佳成绩和星级。
- [快照缓冲](../src/game/snapshot.ts)最多保留 4 帧，按服务端 tick 和到包抖动调整插值。接球前逐步消除延迟，显示时间不回退，不预测命中。跨击球、阶段变化、暂停或长时间断流直接跟随新状态。

## 球员装扮

- 试穿只修改草稿。保存后写入本机偏好 `outfit`，仅包含 `character`、`tone`、`jersey`、`racket`、`skin` 五个 0～3 的整数。保留已有编号以兼容旧存档。
- `create`、`join`、`queue` 可携带 `outfit`。房间声明 `outfits: true` 时，开赛前可用 `dress` 更新本人的座位。服务端校验后通过 `welcome` 和 `room` 同步 `seats[].outfit`，不写入战绩、匹配积分或逐帧快照。
- 换位和重连保留玩家装扮，座位决定队色和号码。缺少有效装扮时，本人使用本机设置，其他玩家与机器人使用座位默认造型。装扮不参与比赛模拟。

## 微信好友房

- [传输接口与重连](../src/online/client.ts) 用 `Connector` 隔离平台。[微信适配](../wechat/src/cloud.ts) 调用 `wx.cloud.connectContainer`，本机预览走回环地址。服务端 [cloud.ts](../src/server/cloud.ts) 不提供游戏网页。
- [云端入口](../src/server/online.ts) 验证微信网关身份，禁止浏览房间和 UDP 发现。每个账号仅可占一个真人座位。邀请卡片的 `room` 和 `invite` 必须同时匹配。生产服务关闭公网访问，配置见[接入说明](CLOUDRUN.md)。
- `create` 和 `join` 携带可选显示名。支持昵称的房间带 `nicknames: true`，允许通过 `rename` 修改自己的大厅座位。服务端[校验格式](../src/game/nickname.ts)并处理重名，通过房间消息同步，比赛快照不重复传输昵称。昵称只作为显示信息，不参与身份校验和重连。
- `resume` 校验身份和内存令牌。小游戏进程重启时，`recover` 仅凭同一网关身份和本地记录定位已离线的原座位，重新发令牌。代打回位时同时恢复房间座位和模拟球员。冻结期间拒绝输入，恢复后用 `round` 和 `epoch` 丢弃旧操作。
- 新客户端入房请求带 `compact: 1`，接收[独立快照](../src/game/frames.ts) `frame`。位置和时间保留三位小数，服务端判分精度不变。旧客户端继续接收 `sync`。接球前逐步减少[插值](../src/game/snapshot.ts)延迟。
- 每场比赛由一个进程推进，所属实例重启不会恢复比赛。预览入口 [preview.ts](../src/server/preview.ts) 仅监听本机，允许多个窗口模拟不同玩家。

## 匹配与排位

- [队列](../src/server/queue.ts) 按模式和人数分组，排位用服务端读取的积分匹配。确认令牌只对当前提议有效，全部确认后才生成比赛。匹配房无房主、邀请、换队、机器人或暂停权限。
- [积分结算](../src/server/rating.ts) 使用固定参赛者和最终比分，MySQL 按玩家标识排序加锁，在同一个事务中更新累计分和每人积分变动。客户端通过 `rank` 查询本人数据，赛后单独收到 `rating` 回执。
- [可选 Redis 路由](../src/server/router.ts) 用房间码末两位定位实例。相同队列优先进入同一可用实例。租约防止跨实例重复占位，实时消息经发布订阅转发，Redis 不保存比赛快照。发布和告警见[运维说明](ARENA.md)。

## 玩家战绩

- [服务端](../src/server/records.ts) 在开局时固定随机比赛 ID 和真人座位。判分与个人击球计数在同一引擎中完成。终局异步结算，客户端只能通过独立短连接 `book` 操作本人的资料和历史。结果回执 `settled` 按人发送。
- [MySQL 实现](../src/server/mysql.ts) 将一场比赛和已开启记录的球员行写入同一事务。按人保留最近 100 场。球友榜与交手记录通过共享比赛关联，名字按查询时的可见性解析。响应使用本次榜单的下标，隐藏玩家和机器人分别为 -1 和 -2。
- [单机记录](../src/touch/practice.ts) 只进本机存储。[微信适配](../wechat/src/social.ts) 单独同步本人场次和胜场。[开放数据域](../wechat/src/open-data.ts) 内计算排名并绘制共享画布，微信好友数据不回传房间服务。微信榜仅用于展示。

## 电脑端局域网 WebSocket 接入

使用与游戏页面同一主机和端口的 `ws://<主机>:<端口>/play`。消息为 JSON 文本，当前协议版本为 1。可在开发环境用下面的步骤核对实现。

| 顺序 | 客户端请求 | 服务器响应与约束 |
| --- | --- | --- |
| 1. 连接 | 建立 WebSocket | `hello` 返回 `v`、`local` 和 `addresses`。只有本机客户端可建房。 |
| 2. 建房或加入 | 房主发 `create`，访客发 `browse` 查询后用 `join` 加入 | `list` 返回房间列表。成功入房后，`welcome` 返回自己的 `id`、重连 `token` 和 `room`。 |
| 3. 准备 | `dress` 更换装扮，`move` 换位，房主用 `bot` 或 `fill` 补位，访客发 `ready` | `room` 广播阵容。座位全满、在线且访客均已准备后，房主发送 `start`。 |
| 4. 对战 | `input` 携带当前 `round` 和输入状态 | `sync` 返回 `state` 与 `round`。每次新击球递增 `seq`，过期局次的输入会被忽略。 |
| 5. 暂停或恢复 | 房主发 `pause` 或 `reset`，断线客户端用 `code` 和 `token` 发 `resume` | `reset` 让所有人回到房间。失败时读取 `notice.text`，离房时处理 `left`。 |

房主可用以下消息创建一间 11 分制的双打房间。球场编号 0、1、2 对应蔚蓝海岸、落日海湾和星夜球场。

```json
{"type":"create","name":"小羽","rules":{"doubles":true,"target":11,"venue":0}}
```

可运行的四客户端接入示例见 [network.test.ts](../tests/network.test.ts)。邀请链接格式为 `http://192.168.1.20:3789/#join=ABC234`，其中地址、端口和房间码以实际房间为准。

## 电脑局域网的数据与网络范围

房间和比分保存在服务进程内，服务退出后清空。浏览器在 `localStorage` 保存个人偏好，在 `sessionStorage` 保存重连信息。房主移交只会更换操作权限，服务仍在最初开房的电脑上运行。

电脑端通过 UDP 广播发现局域网房间。同一台电脑的多个服务还可通过回环接口组播互相发现，TTL 为 0。列表按服务和房间码去重，只在入房后同步装扮。

服务默认监听 `0.0.0.0`，按 [privateHost](../src/game/protocol.ts) 检查 IPv4 来源。房间信息可被局域网内其他玩家发现，HTTP 与 WebSocket 明文传输。请在可信局域网使用，避免将端口暴露到公网或分享含重连令牌的日志。
