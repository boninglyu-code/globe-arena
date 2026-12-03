const api = require('../../utils/api')

Page({
  data: {
    ev: null,
    time: '',
    rel: '',
    color: '#4fd8ff',
    sportName: ''
  },

  onLoad(query) {
    const ev = wx.getStorageSync('detail_event')
    if (!ev) {
      wx.showToast({ title: '赛事数据丢失', icon: 'none' })
      return
    }
    const sp = api.SPORT[ev.sport] || {}
    this.setData({
      ev,
      time: api.beijingTime(ev.start),
      rel: api.relDay(ev.start),
      color: sp.color || '#4fd8ff',
      sportName: sp.name || ''
    })
    wx.setNavigationBarTitle({ title: (ev.home || '') + ' vs ' + (ev.away || '') })
  },

  copyInfo() {
    const e = this.data.ev
    const lines = [
      `【${e.league}】${e.home} vs ${e.away}`,
      `北京时间 ${this.data.rel} ${this.data.time}`,
      e.hs !== '' && e.as !== '' ? `比分 ${e.hs}-${e.as}` : '尚未开赛',
      e.venue ? `场馆 ${e.venue}` : '',
      '来自「环球赛场」'
    ].filter(Boolean)
    wx.setClipboardData({ data: lines.join('\n') })
  },

  openSource() {
    const e = this.data.ev
    const url = e.sport === 'badminton'
      ? 'https://www.flashscore.com/badminton/'
      : e.sport === 'tabletennis'
        ? 'https://www.worldtabletennis.com/'
        : 'https://www.espn.com/soccer/'
    wx.setClipboardData({
      data: url,
      success() { wx.showToast({ title: '链接已复制，去浏览器打开', icon: 'none' }) }
    })
  }
})
