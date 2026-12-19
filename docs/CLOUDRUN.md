# 微信云托管接入 · V0.8.0

当前交付包含微信小游戏代码和 Node.js 房间服务。未配置环境时可玩单机，也可在同一台电脑模拟联机。部署包只包含服务端。

**从 V0.5.0～V0.7.0 升级**

1. 等现有房间结束，用新版 `dist/badminton-cloudrun.zip` 更新原服务。保留端口 8080、环境变量和实例设置，无需执行 SQL 或新增 Redis。
2. 确认新版本接收流量。`GET /healthz` 应返回 `ok`，响应头 `X-Badminton-Version` 为 `0.8.0`、`X-Badminton-Features` 含 `outfits`、`X-Badminton-Records` 保持原存储模式。
3. 再上传 V0.8.0 小游戏。旧客户端仍能使用好友房和匹配。新客户端连旧服务时只能本机显示个人装扮。

从 V0.4.x 升级需先在原库执行 [upgrade-0.5.0.sql](../cloudrun/upgrade-0.5.0.sql)。首次建库见[战绩接入](RECORDS.md)。

## 先在本机试玩

安装 Node.js 22，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev:online
```

在两个新窗口分别粘贴终端给出的本机地址，避免复制同一标签页的临时身份。两边点「战绩」开启记录，再从「好友对战」建房、输入六位码加入、准备和开赛。双打可点空位添加机器人。按 Ctrl+C 关闭并清空本机服务的临时战绩。

## 部署服务

1. 用小游戏管理员账号进入[微信云托管](https://cloud.weixin.qq.com/cloudrun)，创建或选择同一 AppID 下的环境，记下环境 ID。云托管按量计费。
2. 新建服务 `badminton`，**关闭公网访问**。在服务运行配置中添加环境变量 `WECHAT_APPID`，值为该小游戏的 AppID。无需 AppSecret。
3. 在「部署发布」手动上传随附的云托管 ZIP，或运行 `npm run build:cloud` 后上传 `dist/badminton-cloudrun.zip`。构建目录选压缩包根目录，使用根目录的 `Dockerfile`，监听端口 `8080`。可用 `GET /healthz` 检查，正常返回 `ok`。
4. **默认最大副本数设为 1**，同一时间只让一个服务版本接收流量。内测期间建议最小副本数也设为 1，常驻会产生费用。每个实例最多 8 个房间，房间和比分保存在内存中。开启多实例前先配置[Redis 路由和发布排空](ARENA.md)。实例退出后无法恢复其内存中的比赛。

[官方部署发布](https://developers.weixin.qq.com/minigame/dev/wxcloudrun/src/guide/service/online.html) · [服务设置](https://developers.weixin.qq.com/minigame/dev/wxcloudrun/src/guide/service/pipeline.html) · [计费](https://developers.weixin.qq.com/minigame/dev/wxcloudrun/src/Billing/)

## 绑定微信客户端

复制 `wechat/cloud.example.json` 为 `wechat/cloud.local.json`，填入实际环境 ID 和服务名。也可用 `WECHAT_CLOUD_ENV`、`WECHAT_CLOUD_SERVICE` 覆盖本地配置。只填写这两项公开路由信息，切勿放入密钥。

```json
{
  "env": "替换为环境ID",
  "service": "badminton"
}
```

运行 `npm run build:wechat`，在微信开发者工具导入或重新编译 `wechat/`，选择该环境所属的小游戏 AppID。构建日志应显示「已配置微信云托管好友房」。本地配置、AppID 和构建产物均已被 Git 忽略。

## 真机验收与排查

- 两台设备保存不同装扮，在好友房换装、换位并开赛，核对头像、球拍、头饰和队色。重连后检查原造型，再试快速匹配。
- 两个体验账号分别使用 Wi-Fi 和移动网络，用邀请卡片和房间码各入房一次。试试同名、改名和换队，核对双方看到的名字。对战时分别断网约 20 秒和 55 秒，检查双方倒数、代打提示、原昵称和击球控制是否恢复。再测超过 2 分钟和主动退出。
- 微信使用 [connectContainer](https://developers.weixin.qq.com/minigame/dev/wxcloudrun/src/development/websocket/miniprogram.html) 连接 `/play`，该接口要求基础库 2.21.1 或以上。服务校验微信网关提供的 AppID、OpenID。身份缺失或不匹配时拒绝连接。核对环境、服务名、运行变量及基础库。iOS「高性能+」下如缺少身份，请改用普通模式验证。
- 建房、入房、排队和恢复对局时连接。战绩查询、修改和排位积分读取另用短连接。服务用身份摘要校验会话和限流。重连令牌只驻留内存。微信本机 `feather-room-v1` 仅记录房间码、临时座位 ID 和时间，离房时清除，过期记录在下次启动时丢弃。分享卡片仅带房间码和房间随机标识。不要记录网关请求头。
- `npm run test:online` 使用 Chrome 模拟微信网关，连接本地部署程序。云端发布和跨网真机效果需独立验证。正式公开前按[联机游戏备案要求](https://developers.weixin.qq.com/minigame/introduction/guide/nrjs.html)和实际数据处理情况申报。
