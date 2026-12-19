# 飞羽对决 V0.8.0 · 战绩接入

从 V0.5.0～V0.7.0 升级只需[更新服务](CLOUDRUN.md)和小游戏，无需改库。装扮保存在本机，联机时随房间座位同步。装扮和训练统计均不写入比赛表。

在原 `badminton` 云托管服务升级，保留 `WECHAT_APPID`、端口 `8080` 和最大副本数 1。单实例无需 Redis。

从 V0.5.0 升级沿用原表。跳杀计入杀球，假吊和扑救按普通回球统计，挥空不计入击球。体力和动作状态只保留在当局内存中。

**从 V0.4.x 升级**时，在原库执行 [upgrade-0.5.0.sql](../cloudrun/upgrade-0.5.0.sql)。只新增 `game_rank` 和 `game_rank_event`，保留旧表和数据。若运行账号按表授权，为新表补齐读写权限。

| 服务环境变量 | 用途 |
| --- | --- |
| 不设置 `RECORDS_DRIVER` 或设为 `off` | 支持好友房和快速匹配，关闭云端战绩及排位 |
| `RECORDS_DRIVER=memory` | 临时试用，服务重启或缩容后记录消失，不会迁移到 MySQL |
| `RECORDS_DRIVER=mysql` | 使用下方数据库持久保存玩家资料和战绩 |

## 开通 MySQL

1. 进入[微信云托管](https://cloud.weixin.qq.com/)，选现有游戏环境，在环境左侧选 **MySQL**。首次开通选 **8.0**，设置并妥善保存密码。保留内网访问，关闭公网访问。[开通说明](https://cloud.tencent.com/developer/article/1938276) · [算力与存储计费](https://cloud.tencent.com.cn/document/product/876/113602)
2. 进「数据库管理」，新建 `badminton` 库，字符集 `utf8mb4`。先选中这个库，再在 SQL 窗口执行部署包中的 `schema.sql`。确认有 `game_user`、`game_match`、`game_match_player`、`game_rank`、`game_rank_event` 五张表。
3. 建独立运行账号，只授予该库的 `SELECT`、`INSERT`、`UPDATE`、`DELETE`。在服务的运行环境变量中配置下表。密码只填在云端，不写入客户端、仓库或 ZIP。

| 变量 | 填写内容 |
| --- | --- |
| `RECORDS_DRIVER` | `mysql` |
| `MYSQL_HOST`、`MYSQL_PORT` | 控制台显示的内网主机和端口，端口默认 3306 |
| `MYSQL_DATABASE` | `badminton` |
| `MYSQL_USER`、`MYSQL_PASSWORD` | 运行账号与密码 |

优先使用实例支持的 TLS。设置 `MYSQL_SSL=1`，使用证书匹配的地址。如有专用 CA，再配置 `MYSQL_SSL_CA`。若内网实例使用 MySQL 8 的 SHA-2 认证且无法启用 TLS，在受信任的数据库管理窗口执行 `SHOW STATUS LIKE 'Caching_sha2_password_rsa_public_key';`，将返回的**公钥**填入 `MYSQL_SERVER_PUBLIC_KEY`，保留 PEM 首尾行。两种 PEM 均支持用 `\n` 表示换行。公钥只保护认证过程，无法替代传输加密。[MySQL 认证说明](https://dev.mysql.com/doc/refman/8.0/en/caching-sha2-pluggable-authentication.html)

## 更新与验收

1. 在原服务「部署发布」上传云托管 ZIP。构建目录选根目录，使用 `Dockerfile`。只让新版本接收流量。检查 `/healthz` 返回 `ok`，响应头 `X-Badminton-Version` 为 `0.8.0`，`X-Badminton-Records` 为所选存储方式。此处只能确认配置。
2. 重新编译小游戏后，首页进「战绩 → 好友对战」，选「仅自己可见」再重新进入，确认能读写资料。服务异常时检查运行日志提示、内网地址、证书、表和权限。需要先恢复对战时，可将存储设为 `off` 后重新部署，已写入的 MySQL 数据保留。
3. 两个账号开赛前都加入球友榜，打完 5 分制单打，核对胜负和交手记录。再测双打搭档、重启后查询、退出榜单和删除资料。微信好友榜需双方在微信中授权查看并各自选择上榜。

## 数据范围

- 云端按小游戏和微信网关身份的组合摘要关联玩家。默认不建档，开启后保存战绩昵称、上榜选择及每人最近 100 场。仅计双方都有人类玩家、正常完赛且全程无临时代打的好友局。短暂断线后本人回位可计入。单机只存本机。
- 球友榜只关联同场、都选择上榜且都保留该场记录的玩家。按胜场降序，同胜场时场次少者优先。删除个人资料会停止记录、移除本人数据，保留其他玩家的匿名比分。
- 排位单打、双打各保存累计积分、胜场、场次及最近 100 次变动。比赛 ID 用于去重与重复交手检查，客户端只可读自己的总计和最近 5 次变动。删除资料时一并清除。快速匹配不写库。
- 微信好友榜单独授权，主动上榜后仅将本人的场次和胜场同步到微信托管数据。好友昵称与好友列表只在开放数据域中使用。退出时移除本人榜单数据，失败可重试。正式发布前需完成小游戏后台的隐私指引配置和真机验证。
