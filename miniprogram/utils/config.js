// 本地代理地址：桌面端 serve.ps1 已经把所有第三方数据源代理成同源接口。
// 真机/上线时改成你自己的 https 域名（并在微信公众平台配置 request 合法域名）。
const base = 'http://127.0.0.1:8765'

module.exports = {
  base,
  // 数据源开关：某个源挂了不影响其它源
  sources: { football: true, tabletennis: true, badminton: true }
}
