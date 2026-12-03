const api = require('../../utils/api')

Page({
  data: {
    days: [],
    dayIndex: 0,
    sport: 'all',
    sports: [
      { key: 'all', name: '全部' },
      { key: 'football', name: '足球' },
      { key: 'tabletennis', name: '乒乓球' },
      { key: 'badminton', name: '羽毛球' }
    ],
    list: [],
    loading: true,
    updated: '',
    err: ''
  },

  onLoad() {
    this.buildDays()
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  buildDays() {
    const days = []
    const names = ['日', '一', '二', '三', '四', '五', '六']
    for (let i = -2; i <= 4; i++) {
      const t = new Date(Date.now() + i * 86400000)
      days.push({
        offset: i,
        w: names[t.getDay()],
        d: t.getDate(),
        label: i === 0 ? '今天' : i === 1 ? '明天' : i + '天'
      })
    }
    this.setData({ days, dayIndex: 2 })
  },

  async load() {
    const d = this.data.days[this.data.dayIndex] || { offset: 0 }
    this.setData({ loading: true, err: '' })
    try {
      const all = await api.loadAll(d.offset)
      const app = getApp()
      app.globalData.events = all
      this.setData({
        list: this.decorate(all),
        loading: false,
        updated: new Date().toTimeString().slice(0, 5)
      })
    } catch (e) {
      this.setData({ loading: false, err: '数据加载失败：' + e.message + '（检查代理地址与网络）' })
    }
  },

  decorate(list) {
    const sport = this.data.sport
    return list
      .filter((e) => sport === 'all' || e.sport === sport)
      .map((e) => Object.assign({}, e, {
        time: api.beijingTime(e.start),
        rel: api.relDay(e.start),
        color: (api.SPORT[e.sport] || {}).color || '#4fd8ff',
        score: e.hs !== '' && e.as !== '' ? e.hs + ' : ' + e.as : '',
        stateText: e.state === 'in' ? (e.detail || '进行中') : e.state === 'post' ? (e.detail || '完场') : (e.detail || '未开始')
      }))
  },

  onTapDay(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    this.setData({ dayIndex: idx })
    this.load()
  },

  onTapSport(e) {
    const sport = e.currentTarget.dataset.key
    this.setData({ sport, list: this.decorate(getApp().globalData.events) })
  },

  onTapItem(e) {
    const id = e.currentTarget.dataset.id
    const ev = (getApp().globalData.events || []).filter((x) => x.id === id)[0]
    if (!ev) return
    wx.setStorageSync('detail_event', ev)
    wx.navigateTo({ url: '/pages/detail/detail?id=' + encodeURIComponent(id) })
  }
})
