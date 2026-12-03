# 环球赛场 · GLOBE ARENA

一场比赛一个球面上：把当天全球的足球、乒乓球、羽毛球赛程和比分铺在 3D 地球上，点一下球面上的光点就能看到对阵、直播入口和赛果。

A single-page WebGL globe for global sports fixtures — football, table tennis and badminton — with today's schedule, live scores and results pinned to the map.

## 运行

纯静态页面 + 一个零依赖的本地服务器（浏览器从 `file://` 页面发跨域请求会被拦，所以要它）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1
```

或者双击 `启动.cmd`。默认在 `http://127.0.0.1:8765/` 打开；端口被占用时会自动往后找。

## 结构

```
index.html          页面骨架（Canvas + 顶部栏 + 侧栏）
assets/globe.js     3D 地球：球面投影、经纬网、国家轮廓、光点
assets/app.js       赛程/比分/直播入口的逻辑与渲染
assets/style.css    全部样式（深色玻璃质感）
data/geo.js         简化后的世界轮廓数据
data/land.js        陆地多边形
data/snapshot.js    离线快照：接口不可用时兜底
data/curated.js     人工整理的赛事条目
miniprogram/        微信小程序版本（另一套壳，复用 data/）
serve.ps1           本地静态服务器
说明.md / 反馈汇总.md  设计与试用反馈记录
```

## 数据

足球赛程与比分来自 ESPN 的公开 `site.api` 接口，乒乓球来自 WTT 官方赛事接口；"即将开始"列表每 90 秒刷新一次。两个接口都取不到数据时回落到 `data/snapshot.js` 里的快照，页面不会白屏。仓库里没有任何密钥，也没有自建后端。

## 兼容性

需要支持 WebGL 的浏览器（Edge / Chrome / Safari 15+ 都行）。移动端是单独的 `miniprogram/`，不共用这套 WebGL 代码。

## License

MIT
