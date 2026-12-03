# 环球赛场 · 微信小程序版

桌面端是 3D 地球看板，小程序端保留同一套数据、同一套视觉语言，但按手机习惯重新排：
**块状日历 → 项目筛选 → 赛事列表 → 赛事详情**。

## 目录

```
miniprogram/
├─ app.js / app.json / app.wxss      全局配置与深色主题
├─ project.config.json               开发者工具导入配置（appid 为 touristappid）
├─ sitemap.json
├─ utils/
│  ├─ config.js                      数据入口（代理地址 + 数据源开关）
│  └─ api.js                         ESPN / WTT / Flashscore 抓取与归一化
└─ pages/
   ├─ index/                         日历 + 筛选 + 列表
   └─ detail/                        比分 / 盘分 / 局分 / 场馆 / 转播
```

## 数据怎么来

小程序不能像网页那样随便跨域，也不能自定义 `Referer`、`x-fsign` 这类头，所以：

1. 电脑上先跑桌面端的本地服务（含反向代理）：

   ```powershell
   cd "D:\02.兴趣爱好\08.全球赛事3D地球"
   powershell -ExecutionPolicy Bypass -File .\serve.ps1
   ```

   它会把 ESPN、WTT（自动补 `Referer`）、Flashscore（自动补 `x-fsign`）转成同源接口：
   `http://127.0.0.1:8765/proxy?url=<编码后的地址>&ref=<可选>&fs=1`

2. 小程序 `utils/config.js` 里的 `base` 默认指向 `http://127.0.0.1:8765`。

3. 微信开发者工具导入本项目目录，勾选
   **详情 → 本地设置 → 不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书**，
   即可在模拟器里直接跑通。

## 上线前必须做的两件事

1. **把代理部署到 https 域名**（云函数 / 小服务器都行），`config.js` 的 `base` 换成该域名；
2. 微信公众平台 → 开发管理 → 服务器域名 → request 合法域名里加上这个域名。

## 与桌面端的差异

| 能力 | 桌面端 | 小程序端 |
|---|---|---|
| 3D 地球 | Canvas 正交投影，可拖拽旋转 | 暂未移植（小程序 Canvas 2D 可用，但要重写投影与手势，工作量约 2–3 天） |
| 视频播放 | B 站 iframe 嵌在地球弹层 | 小程序不允许任意 iframe，改为「复制链接去 B 站/浏览器看」 |
| 实时刷新 | 60–180s 轮询 | 下拉刷新 + 页面 onShow 刷新 |
| 项目覆盖 | 足球 / 乒乓 / 羽毛球 | 相同（同一套接口） |

## 后续可加

- 订阅消息：关注的球队/项目开赛前 30 分钟推送；
- 分享卡片：`onShareAppMessage` 带上「今日中国队赛程」；
- 小程序 Canvas 地球（先做 2D 圆盘 + 旋转，再上 3D 投影）。
