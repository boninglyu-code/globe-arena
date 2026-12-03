// 环球赛场 · 数据层（小程序版）
// 说明：所有第三方请求都经过桌面端 serve.ps1 的 /proxy 转发，
// 好处是 WTT 需要的 Referer、Flashscore 需要的 x-fsign 都由服务端加，
// 小程序端不需要（也不允许）自己伪造这些请求头。
const config = require('./config')

const LEAGUES = [
  ['eng.1', '英超'], ['esp.1', '西甲'], ['ita.1', '意甲'], ['ger.1', '德甲'],
  ['fra.1', '法甲'], ['chn.1', '中超'], ['jpn.1', '日职联'], ['kor.1', 'K联赛'],
  ['usa.1', '美职联'], ['mex.1', '墨超'], ['bra.1', '巴甲'], ['arg.1', '阿甲'],
  ['fifa.world.u17', 'U17世界杯'], ['fifa.worldq.afc', '世预赛亚洲区'],
  ['afc.champions', '亚冠精英'], ['fifa.wwc', '女足世界杯']
]

const SPORT = {
  football: { key: 'football', name: '足球', color: '#4fd8ff' },
  tabletennis: { key: 'tabletennis', name: '乒乓球', color: '#ffb547' },
  badminton: { key: 'badminton', name: '羽毛球', color: '#ff6ea9' }
}

function pad(n) { return n < 10 ? '0' + n : '' + n }
function ymd(d) { return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) }

function proxyUrl(target, opts) {
  const p = ['ttl=90', 'url=' + encodeURIComponent(target)]
  if (opts && opts.ref) p.push('ref=' + encodeURIComponent(opts.ref))
  if (opts && opts.fs) p.push('fs=1')
  return config.base + '/proxy?' + p.join('&')
}

function get(url) {
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method: 'GET',
      timeout: 15000,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data)
        else reject(new Error('HTTP ' + res.statusCode))
      },
      fail(err) { reject(new Error(err.errMsg || 'network')) }
    })
  })
}

/* ---------------- 足球：ESPN ---------------- */
async function fetchFootball(dayOffset) {
  const t = new Date(Date.now() + dayOffset * 86400000)
  const key = ymd(t)
  const jobs = LEAGUES.map(([slug, cn]) =>
    get(proxyUrl(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${key}`))
      .then((data) => (data.events || []).map((ev) => normalizeEspn(ev, slug, cn)))
      .catch(() => [])
  )
  const groups = await Promise.all(jobs)
  return [].concat.apply([], groups)
}

function normalizeEspn(ev, slug, leagueCn) {
  const c = ev.competitions && ev.competitions[0] || {}
  const st = c.status && (c.status.type || c.status) || {}
  const state = st.state || 'pre'
  let detail = (st.shortDetail || st.detail || st.description || '').replace(/\s*-\s*/g, ' · ')
  const name = String(st.name || '').toUpperCase()
  let finalState = state
  if (/CANCEL|POSTPON|SUSPEND|ABANDON/.test(name) || /cancel|postpon|susp|abandon/i.test(detail)) finalState = 'canc'
  const comps = c.competitors || []
  const home = comps.filter((x) => x.homeAway === 'home')[0] || comps[0] || {}
  const away = comps.filter((x) => x.homeAway === 'away')[0] || comps[1] || {}
  const venue = c.venue || {}
  return {
    id: String(ev.id),
    sport: 'football',
    league: leagueCn,
    leagueSlug: slug,
    home: (home.team && (home.team.shortDisplayName || home.team.displayName)) || '',
    away: (away.team && (away.team.shortDisplayName || away.team.displayName)) || '',
    hs: home.score == null ? '' : String(home.score),
    as: away.score == null ? '' : String(away.score),
    state: finalState,
    detail: finalState === 'canc' ? '已取消/延期' : detail,
    start: ev.date,
    venue: venue.fullName || '',
    city: (venue.address && venue.address.city) || '',
    country: (venue.address && venue.address.country) || '',
    china: /china|中国|shanghai|beijing|shandong|chengdu/i.test(
      [(venue.address && venue.address.country) || '', home.team && home.team.displayName, away.team && away.team.displayName].join(' ')
    )
  }
}

/* ---------------- 乒乓球：WTT ---------------- */
const TT_EVENT = { id: 3378, name: '混团世界杯', city: '成都', venue: '四川省体育馆' }
const TT_REF = 'https://www.worldtabletennis.com/'

async function fetchTT() {
  const api = 'https://wtt-website-api-vm-frontdoor-hhaec5epbhdyfugz.a01.azurefd.net/liveeventsapi/api/cms/' +
    `GetOfficialResult_Minimal?EventId=${TT_EVENT.id}&include_match_card=true&site_name=wtt&take=80`
  const rows = await get(proxyUrl(api, { ref: TT_REF })).catch(() => [])
  const list = Array.isArray(rows) ? rows : (rows && rows.value) || []
  return list.map((m, i) => normalizeTT(m, i))
}

const TT_ORG = {
  CHN: '中国', TPE: '中国台北', HKG: '中国香港', MAC: '中国澳门',
  JPN: '日本', KOR: '韩国', PRK: '朝鲜', FRA: '法国', GER: '德国', SWE: '瑞典',
  ROU: '罗马尼亚', BRA: '巴西', USA: '美国', IND: '印度', EGY: '埃及', CHI: '智利',
  CRO: '克罗地亚', SGP: '新加坡', AUS: '澳大利亚', PUR: '波多黎各', POR: '葡萄牙',
  POL: '波兰', RUS: '俄罗斯奥委会', CAN: '加拿大', NED: '荷兰', ESP: '西班牙',
  ITA: '意大利', ENG: '英格兰', AUT: '奥地利', BEL: '比利时', HUN: '匈牙利',
  SVK: '斯洛伐克', CZE: '捷克', UKR: '乌克兰', NGR: '尼日利亚', ALG: '阿尔及利亚'
}

function ttTeam(comp) {
  if (!comp) return '待定'
  const code = String(comp.competitiorOrg || '').toUpperCase()
  if (TT_ORG[code]) return TT_ORG[code]
  let name = String(comp.competitiorName || '')
    .replace(/\s+\d+$/, '')
    .replace(/\s*(table tennis|ltd\.?|association|federation)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name || code || '待定'
}

function normalizeTT(m, i) {
  const card = m.match_card || {}
  const comps = card.competitiors || []
  const h = comps.filter((x) => x.competitorType === 'H')[0] || comps[0] || {}
  const a = comps.filter((x) => x.competitorType === 'A')[0] || comps[1] || {}
  const summary = String(card.teamMatchScoresSummary || '')
  const score = summary.replace('-', ':')
  const boards = String(card.teamMatchScores || '')
    .split(',')
    .map((s) => s.replace('-', ':'))
    .filter(Boolean)
  const start = m.startDateLocal || card.matchDateTime
  const home = ttTeam(h)
  const away = ttTeam(a)
  return {
    id: 'tt-' + (m.documentCode || i),
    sport: 'tabletennis',
    league: '混团世界杯',
    home,
    away,
    hs: score.split(':')[0] || '',
    as: score.split(':')[1] || '',
    boards,
    state: summary ? 'post' : 'pre',
    detail: summary ? '完场' : '未开始',
    start,
    venue: TT_EVENT.venue + (card.tableName ? ' · ' + card.tableName : ''),
    city: TT_EVENT.city,
    country: 'China',
    china: /中国/.test(home + away)
  }
}

/* ---------------- 羽毛球：Flashscore ---------------- */
const BADM_CITY = {
  'guwahati': [26.14, 91.74], 'kuala lumpur': [3.14, 101.69], 'jakarta': [-6.2, 106.85],
  'bangkok': [13.75, 100.5], 'tokyo': [35.68, 139.69], 'osaka': [34.69, 135.5],
  'paris': [48.86, 2.35], 'birmingham': [52.48, -1.9], 'london': [51.51, -0.13],
  'hangzhou': [30.27, 120.15], 'chengdu': [30.66, 104.06], 'shenzhen': [22.54, 114.06],
  'shanghai': [31.23, 121.47], 'hanoi': [21.03, 105.85], 'singapore': [1.35, 103.82],
  'sydney': [-33.87, 151.21], 'melbourne': [-37.81, 144.96], 'mumbai': [19.08, 72.88],
  'new delhi': [28.61, 77.21], 'seoul': [37.57, 126.98], 'taipei': [25.03, 121.56],
  'macau': [22.19, 113.54], 'hong kong': [22.32, 114.17], 'dubai': [25.2, 55.27],
  'madrid': [40.42, -3.7], 'milan': [45.46, 9.19]
}

async function fetchBadminton(dayOffset) {
  const url = `https://www.flashscore.com/x/feed/f_21_${dayOffset}_4_en_1`
  const txt = await get(proxyUrl(url, { fs: true })).catch(() => '')
  const raw = typeof txt === 'string' ? txt : JSON.stringify(txt)
  return parseFlash(raw)
}

function parseFlash(raw) {
  const out = []
  let league = '羽毛球'
  let cur = null
  raw.split('~').forEach((rec) => {
    const f = {}
    rec.split('\u00ac').forEach((kv) => {
      const i = kv.indexOf('\u00f7')
      if (i > 0) f[kv.slice(0, i)] = kv.slice(i + 1)
    })
    if (f.ZA) {
      let n = String(f.ZA)
      n = n.split(':').pop()
      n = n.replace(/\([^)]*\)/g, '').replace(/\b(WORLD TOUR|DOUBLES|MEN|WOMEN|MIXED)\b/gi, '').trim()
      if (n.length > 22) n = n.slice(0, 22)
      league = 'BWF · ' + n
      return
    }
    if (f.AA) {
      if (cur) out.push(cur)
      cur = { id: 'bd-' + f.AA, sport: 'badminton', league, raw: f, state: 'pre' }
      return
    }
    if (!cur) return
    Object.keys(f).forEach((k) => { cur.raw[k] = f[k] })
  })
  if (cur) out.push(cur)
  return out.map((x, i) => normalizeBadm(x, i)).filter(Boolean)
}

function normalizeBadm(x, i) {
  const f = x.raw || {}
  if (!f.AE) return null
  const st = f.AB === '3' ? 'post' : f.AB === '2' ? 'in' : 'pre'
  const sets = []
  ;[['BA', 'BB'], ['BC', 'BD'], ['BE', 'BF']].forEach(([a, b]) => {
    if (f[a] && f[b]) sets.push(f[a] + '-' + f[b])
  })
  return {
    id: x.id,
    sport: 'badminton',
    league: x.league,
    home: f.AE,
    away: f.AF,
    hs: f.AG || '',
    as: f.AH || '',
    sets,
    state: st,
    detail: st === 'post' ? '完场' : st === 'in' ? '进行中' : '未开始',
    start: f.AD ? new Date(Number(f.AD) * 1000).toISOString() : '',
    venue: '',
    city: '',
    country: '',
    china: false
  }
}

/* ---------------- 汇总 ---------------- */
function mergeLists(lists) {
  const map = {}
  lists.forEach((list) => list.forEach((e) => { if (e && e.id) map[e.id] = e }))
  const arr = Object.keys(map).map((k) => map[k])
  arr.sort((a, b) => new Date(a.start || 0) - new Date(b.start || 0))
  return arr
}

async function loadAll(dayOffset) {
  const tasks = []
  if (config.sources.football) tasks.push(fetchFootball(dayOffset))
  if (config.sources.tabletennis && dayOffset === 0) tasks.push(fetchTT())
  if (config.sources.badminton) tasks.push(fetchBadminton(dayOffset))
  const res = await Promise.all(tasks.map((p) => p.catch(() => [])))
  return mergeLists(res)
}

function dayKey(offset) {
  const t = new Date(Date.now() + offset * 86400000)
  return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate())
}

function beijingTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d)) return ''
  const t = new Date(d.getTime() + 8 * 3600000)
  return pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes())
}

function relDay(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d)) return ''
  const bj = new Date(d.getTime() + 8 * 3600000)
  const now = new Date(Date.now() + 8 * 3600000)
  const a = Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate())
  const b = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const diff = Math.round((a - b) / 86400000)
  if (diff === 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === 2) return '后天'
  if (diff === -1) return '昨天'
  return (bj.getUTCMonth() + 1) + '/' + bj.getUTCDate()
}

module.exports = {
  SPORT, LEAGUES, loadAll, fetchFootball, fetchTT, fetchBadminton,
  beijingTime, relDay, dayKey, mergeLists
}
