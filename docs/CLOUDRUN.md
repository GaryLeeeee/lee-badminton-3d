# 微信云托管接入 · V0.2.0

当前交付包含微信小游戏代码和 Node.js 房间服务。未配置环境时可玩单机，也可在同一台电脑模拟联机。部署包只包含服务端。

## 先在本机试玩

安装 Node.js 22，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev:online
```

用两个浏览器窗口打开终端显示的同一个本机地址。选择「好友对战」，一个窗口建房，另一个输入六位码加入。客人点「准备」，房主点「开始比赛」。双打可点空位添加机器人。按 Ctrl+C 关闭。

## 部署服务

1. 用小游戏管理员账号进入[微信云托管](https://cloud.weixin.qq.com/cloudrun)，创建或选择同一 AppID 下的环境，记下环境 ID。云托管按量计费。
2. 新建服务 `badminton`，**关闭公网访问**。在服务运行配置中添加环境变量 `WECHAT_APPID`，值为该小游戏的 AppID。无需 AppSecret。
3. 在「部署发布」手动上传随附的云托管 ZIP，或运行 `npm run build:cloud` 后上传 `dist/badminton-cloudrun.zip`。构建目录选压缩包根目录，使用根目录的 `Dockerfile`，监听端口 `8080`。可用 `GET /healthz` 检查，正常返回 `ok`。
4. **最大副本数设为 1**，同一时间只让一个服务版本接收流量。内测期间建议最小副本数也设为 1，常驻会产生费用。每个实例最多 8 个房间，房间和比分保存在内存中。重启、缩容到零或切换版本会结束当前比赛。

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

- 用两个不同的微信体验账号，一台连 Wi-Fi，一台用移动网络。双方都要使用新构建的体验版。验证建房、加入、同队双打、得分、暂停、短暂切后台恢复和重赛。
- 微信使用 [connectContainer](https://developers.weixin.qq.com/minigame/dev/wxcloudrun/src/development/websocket/miniprogram.html) 连接 `/play`，该接口要求基础库 2.21.1 或以上。服务校验微信网关提供的 AppID、OpenID。身份缺失或不匹配时拒绝连接。核对环境、服务名、运行变量及基础库。iOS「高性能+」下如缺少身份，请改用普通模式验证。
- 游戏仅在用户建房或加入时连接。服务用 OpenID 摘要做会话校验和限流，房间内显示临时球员名。重连凭证只保存在内存中。不要直接公开容器端口或记录网关请求头。
- `npm run test:online` 使用 Chrome 模拟微信网关，连接本地部署程序。云端发布和跨网真机效果需独立验证。正式公开前按[联机游戏备案要求](https://developers.weixin.qq.com/minigame/introduction/guide/nrjs.html)和实际数据处理情况申报。
