# 微信小游戏 · 单机版

[首页](../README.md) · [开发计划](ROADMAP.md) · [技术架构](ARCHITECTURE.md)

第一阶段支持一名真人横屏游玩。单打配一名机器人，双打配一名队友和两名对手。当前微信版全部在本机运行，好友邀请与在线房间见开发计划。

## 导入开发者工具

使用 Node.js 22，在仓库根目录执行以下命令。

```sh
npm ci
npm run build:wechat
```

1. 在微信开发者工具中导入 **`wechat/` 目录**，项目类型选「小游戏」。该目录包含项目配置，`game/` 是程序根目录。
2. 使用有开发权限的**小游戏 AppID**。若导入页提供小游戏测试号，也可选用。首次构建默认留空，后续构建保留本机配置。
3. 编译后选择「单打」或「双打」→「开始比赛」。修改源码后重新执行 `npm run build:wechat`，再在开发者工具中编译。

如果出现「更改 AppID 失败 touristappid」，关闭旧项目，重新构建并导入 `wechat/`，在导入页选择有效的小游戏 AppID。

也可在构建时通过 `WECHAT_APPID` 写入本地配置。无需 AppSecret。本地 `wechat/project.config.json`、开发者工具私有设置和生成的 `wechat/game/game.js` 已被 Git 忽略。工程配置参考[微信官方小游戏示例](https://github.com/wechat-miniprogram/minigame-demo)。

## 没有 AppID 时先试玩

运行 `npm run build:touch`，用支持 WebGL 2 的浏览器打开 `dist/touch.html`。可用触屏或鼠标操作。预览和微信版使用同一个比赛引擎、3D 场景和触控界面。预览仅用于本地体验，微信适配仍需在开发者工具和手机上验收。

| 控件 | 用法 |
| --- | --- |
| 左侧摇杆 | 拖动跑位，击球时控制方向与深浅。默认松手追球。 |
| 冲刺 | 移动时点按加速，圆环显示冷却时间。 |
| 发球 / 击球 | 点按发长球，来球时每拍点一次。脚下圆环变白时可击球。 |
| 高远 / 吊球 / 杀球 | 分别回击到底线、放网前和高点下压。发球时点「短发」可发短球。 |
| 暂停 | 调整辅助跑位、落点提示、镜头或音效。切到后台会自动暂停。 |

## 工程位置

- [微信入口](../wechat/src/main.ts) 负责画布、触摸事件、安全区、音频、存储和前后台切换。构建时仅对小游戏注入 [Three.js 初始化兼容处理](../wechat/src/compat.ts)。
- [触屏应用](../src/touch/app.ts) 用 Three.js 合成球场与操作层。[控制器](../src/touch/game.ts) 将多指操作转换为比赛输入。设置保存在本机的 `badminton.touch.v1`。
- [构建脚本](../scripts/build-wechat.mjs) 生成独立入口，游戏运行时无需 Node.js 服务。修改 [配置模板](../wechat/project.config.example.json) 后，已有本地配置需按需同步。

## 验证

`npm run typecheck` 和 `npm test` 检查类型、比赛与触控逻辑。安装 Google Chrome 后，`npm run test:wechat` 会构建两种触屏入口，用模拟的 `wx` 接口加载实际游戏包，再验证浏览器触屏预览。截图位于 `test-results/touch/`。

真机应重点检查首屏、双指边跑边打、切后台松手、三种机器人难度、完整结算与重赛。当前渲染需要 WebGL 2。
