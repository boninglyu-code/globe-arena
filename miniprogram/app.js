// 环球赛场 · 小程序入口
// 数据来源：桌面端同一套聚合接口（ESPN / WTT / Flashscore / 网易体育），
// 由 serve.ps1 的 /proxy 转发（小程序端直接请求需要 https 合法域名，
// 开发阶段请在开发者工具里勾选「不校验合法域名」，或把 BASE 换成为你部署的代理地址）。
const config = require('./utils/config')

App({
  globalData: {
    base: config.base,
    events: [],
    badm: [],
    updatedAt: 0,
    sport: 'all',
    tab: 'upcoming',
    dayOffset: 0
  },

  onLaunch() {
    // 记录冷启动时间，用于首屏性能埋点
    this.globalData.launchAt = Date.now()
  }
})
