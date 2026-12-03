/* =========================================================
   GLOBE ARENA — application layer
   ========================================================= */
(function () {
  "use strict";

  var SPORTS = {
    football: { name: "足球", color: "#4fd8ff", en: "FOOTBALL" },
    tabletennis: { name: "乒乓球", color: "#ffb547", en: "TABLE TENNIS" },
    badminton: { name: "羽毛球", color: "#ff6ea9", en: "BADMINTON" }
  };
  var LEAGUE_META = {
    "eng.1": ["英超", "Premier League"], "esp.1": ["西甲", "LaLiga"], "ita.1": ["意甲", "Serie A"],
    "ger.1": ["德甲", "Bundesliga"], "fra.1": ["法甲", "Ligue 1"], "por.1": ["葡超", "Primeira Liga"],
    "ned.1": ["荷甲", "Eredivisie"], "tur.1": ["土超", "Super Lig"], "sco.1": ["苏超", "Scottish Premiership"],
    "uefa.champions": ["欧冠", "UEFA Champions League"], "uefa.europa": ["欧联", "UEFA Europa League"],
    "usa.1": ["美职联", "MLS"], "bra.1": ["巴甲", "Brasileirao"], "arg.1": ["阿甲", "Liga Profesional"],
    "mex.1": ["墨甲", "Liga MX"], "jpn.1": ["J联赛", "J1 League"], "ksa.1": ["沙特联", "Saudi Pro League"],
    "chn.1": ["中超", "Chinese Super League"], "aus.1": ["澳超", "A-League"], "ind.1": ["印超", "Indian Super League"],
    "fifa.world.u17": ["U17世界杯", "FIFA U-17 World Cup"], "fifa.world.u20": ["U20世界杯", "FIFA U-20 World Cup"],
    "fifa.worldq.afc": ["世预赛亚洲区", "WC Qualifying AFC"], "afc.champions": ["亚冠精英", "AFC Champions League Elite"],
    "fifa.world": ["世界杯", "FIFA World Cup"], "fifa.wwc": ["女足世界杯", "FIFA Women's World Cup"]
  };
  var REFRESH_LEAGUES = ["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "sco.1", "uefa.champions", "bra.1", "usa.1", "ksa.1", "chn.1", "jpn.1", "fifa.world.u17", "fifa.worldq.afc", "afc.champions", "fifa.wwc"];
  var BJS = 8 * 3600 * 1000;

  var events = [];
  var filter = "all";
  var chinaOnly = false;
  var chinaRegion = false;
  var tab = "upcoming";
  var viewDate = null;          /* Date at 00:00 of the sports day */
  var selectedId = null;
  var refreshing = false;
  var summaryCache = {};

  var el = {};
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- time helpers ---------------- */
  function bj(iso) {
    var t = new Date(new Date(iso).getTime() + BJS);
    return {
      y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(),
      h: t.getUTCHours(), mi: t.getUTCMinutes(),
      wd: t.getUTCDay(), date: t
    };
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function hhmm(iso) { var p = bj(iso); return pad(p.h) + ":" + pad(p.mi); }
  function ymdKey(d) { return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function localKey(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function todaySportsDay() {
    var p = bj(new Date().toISOString());
    var t = new Date(Date.UTC(p.y, p.m - 1, p.d));
    if (p.h < 6) t.setUTCDate(t.getUTCDate() - 1);
    return t;
  }
  function sportsDayOf(iso) {
    var p = bj(iso);
    var t = new Date(Date.UTC(p.y, p.m - 1, p.d));
    if (p.h < 6) t.setUTCDate(t.getUTCDate() - 1);
    return t;
  }
  function dayDiff(d) {
    return Math.round((d.getTime() - todaySportsDay().getTime()) / 86400000);
  }
  function fmtDate(d) {
    var wd = "日一二三四五六".charAt(d.getUTCDay());
    return (d.getUTCMonth() + 1) + "月" + d.getUTCDate() + "日 周" + wd;
  }
  function relDay(d) {
    var k = dayDiff(d);
    if (k === 0) return "今天";
    if (k === 1) return "明天";
    if (k === -1) return "昨天";
    return fmtDate(d).replace(" ", "·");
  }
  function nowMs() { return Date.now(); }
  function countdown(iso) {
    var ms = new Date(iso).getTime() - nowMs();
    if (ms <= 0) return null;
    var sec = Math.floor(ms / 1000);
    return { d: Math.floor(sec / 86400), h: Math.floor(sec % 86400 / 3600), m: Math.floor(sec % 3600 / 60), s: sec % 60 };
  }

  /* ---------------- geo ---------------- */
  function norm(s) {
    return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[().'’]/g, " ").replace(/\s+/g, " ").trim();
  }
  function resolveGeo(venue, city, country) {
    var g = window.GEO || { venues: {}, cities: {}, countries: {} };
    var v = norm(venue);
    if (g.venues[v]) return g.venues[v];
    var v2 = v.replace(/ stadium$/, "").replace(/ park$/, "");
    if (g.venues[v2]) return g.venues[v2];
    var c = norm(country);
    if (g.cities[norm(city) + "|" + c]) return g.cities[norm(city) + "|" + c];
    if (g.cities[norm(city)]) return g.cities[norm(city)];
    if (g.countries[c]) return g.countries[c];
    return null;
  }

  /* ---------------- data ---------------- */
  function loadLocal() {
    var snap = window.SNAPSHOT || { football: [] };
    events = (snap.football || []).slice();
    (window.CURATED || []).forEach(function (c) { events.push(c); });
    viewDate = todaySportsDay();
    $("updatedAt").textContent = snap.generatedAt ? hhmm(snap.generatedAt) + " 快照" : "本地快照";
  }

  function normalizeEspn(raw, slug) {
    var comp = (raw.competitions || [{}])[0];
    var status = (raw.status || {}).type || {};
    var venue = comp.venue || {};
    var addr = venue.address || {};
    var teams = comp.competitors || [];
    var home = null, away = null;
    teams.forEach(function (t) {
      var item = {
        name: t.team && (t.team.displayName || t.team.name),
        short: t.team && t.team.abbreviation,
        score: t.score
      };
      if (t.homeAway === "home") home = item; else away = item;
    });
    if (!home || !away) return null;
    var meta = LEAGUE_META[slug] || [slug, slug];
    var coords = resolveGeo(venue.fullName || "", addr.city || "", addr.country || "") || [null, null];
    var st = status.state || "pre";
    var stName = String(status.name || "").toUpperCase();
    var stDesc = String(status.description || "");
    if (/CANCEL|POSTPON|SUSPEND|ABANDON/.test(stName) || /cancel|postpon|susp|abandon/i.test(stDesc)) st = "canc";
    return {
      id: "espn-" + raw.id,
      espnId: String(raw.id),
      slug: slug,
      sport: "football",
      league: meta[0],
      leagueFull: meta[1],
      country: addr.country || "",
      home: home.name, away: away.name,
      homeShort: home.short, awayShort: away.short,
      hs: home.score, as: away.score,
      state: st,
      detail: stDesc || "",
      start: raw.date,
      venue: venue.fullName || "",
      city: addr.city || "",
      lat: coords[0], lon: coords[1],
      link: "https://www.espn.com/soccer/match/_/gameId/" + raw.id
    };
  }

  function mergeEvents(list) {
    var map = {};
    events.forEach(function (e) { map[e.id] = e; });
    list.forEach(function (e) {
      if (!e) return;
      if (map[e.id]) {
        var old = map[e.id];
        e._events = old._events;
        map[e.id] = e;
      } else {
        map[e.id] = e;
      }
    });
    events = Object.keys(map).map(function (k) { return map[k]; });
    settleStale();
  }

  /* 数据源可能把昨天的比赛仍标成进行中：超过 3.5 小时一律收口 */
  function settleStale() {
    var now = Date.now();
    events.forEach(function (e) {
      var t = new Date(e.start).getTime();
      if (!t) return;
      var age = now - t;
      if (e.state === "in" && age > 3.5 * 3600e3) {
        e.state = "post";
        e.detail = "完场";
        if (e.hs == null) { e.hs = 0; e.as = 0; }
      } else if (e.state === "pre" && age > 4 * 3600e3) {
        e.state = "post";
        e.detail = "已结束";
      }
    });
  }

  /* ---------------- 国内转播源 ---------------- */
  var TV = {
    cctv5: "https://tv.cctv.com/live/cctv5/",
    cctv5p: "https://tv.cctv.com/live/cctv5plus/",
    cctvSearch: "https://search.cctv.com/search.php?type=video&qtext="
  };
  var TV_BY_LEAGUE = {
    "eng.1": ["咪咕视频", "爱奇艺体育", "CCTV5+"],
    "esp.1": ["咪咕视频", "爱奇艺体育"],
    "ita.1": ["咪咕视频", "CCTV5"],
    "ger.1": ["咪咕视频", "CCTV5"],
    "fra.1": ["咪咕视频"],
    "por.1": ["咪咕视频"],
    "ned.1": ["咪咕视频"],
    "tur.1": ["咪咕视频"],
    "sco.1": ["咪咕视频"],
    "uefa.champions": ["咪咕视频", "CCTV5"],
    "uefa.europa": ["咪咕视频"],
    "chn.1": ["CCTV5", "咪咕视频", "腾讯体育"],
    "afc.champions": ["咪咕视频", "爱奇艺体育"],
    "fifa.worldq.afc": ["CCTV5", "咪咕视频"],
    "fifa.world.u17": ["CCTV5+", "央视频", "咪咕视频"],
    "fifa.world": ["CCTV5", "咪咕视频"],
    "fifa.wwc": ["CCTV5", "央视频"]
  };
  function tvQuery(e) { return e.home + " " + e.away; }
  function tvName(e) {
    return e.sport === "tabletennis" ? "乒乓球" : e.sport === "badminton" ? "羽毛球" : (e.league || "足球");
  }
  function tvLink(name, e) {
    var k = encodeURIComponent(tvName(e));
    if (name === "CCTV5") return TV.cctv5;
    if (name === "CCTV5+") return TV.cctv5p;
    if (name === "央视频") return "https://www.yangshipin.cn/search?query=" + encodeURIComponent(tvName(e) + " 直播");
    if (name === "咪咕视频") return "https://www.miguvideo.com/search?keyword=" + k;
    if (name === "爱奇艺体育") return "https://www.iqiyi.com/sports/";
    if (name === "腾讯体育") return "https://sports.qq.com/";
    return TV.cctvSearch + k;
  }
  function tvChannels(e) {
    if (e.sport === "tabletennis") return ["CCTV5 主台", "央视频 多球台", "咪咕"];
    if (e.sport === "badminton") return ["CCTV5", "央视频", "咪咕视频"];
    var l = TV_BY_LEAGUE[e.slug] || [];
    return l.length ? l : ["央视频", "咪咕视频"];
  }
  function broadcastSection(e) {
    var ch = tvChannels(e);
    var note = e.sport === "tabletennis"
      ? "混团世界杯由央视体育与咪咕转播，重点场次上 CCTV5 / CCTV5+，央视频提供直播与回看。"
      : e.sport === "badminton"
        ? "世界羽联总决赛由央视体育与咪咕转播，央视频可看直播与回放。"
        : "国内主流平台：咪咕视频（多数欧洲联赛）、爱奇艺体育（英超/西甲/亚冠）、央视（重点场次），以官方节目单为准。";
    var btns = ch.map(function (n) {
      return '<a class="d-btn tv" href="' + tvLink(n, e) + '" target="_blank" rel="noopener">' + n + " ↗</a>";
    }).join("");
    return '<div class="d-sec"><h4>在国内看 <em>WHERE TO WATCH</em></h4><div class="d-note">' + note + "</div>" +
      '<div class="d-actions">' + btns +
      '<a class="d-btn" href="' + TV.cctvSearch + encodeURIComponent(tvQuery(e)) + '" target="_blank" rel="noopener">央视集锦 ↗</a>' +
      '<a class="d-btn" href="https://search.bilibili.com/all?keyword=' + encodeURIComponent(tvQuery(e)) + '" target="_blank" rel="noopener">B站集锦 ↗</a>' +
      "</div></div>";
  }

  /* ---------------- 乒乓球：WTT 官方实时结果 ---------------- */
  var TT_EVENT = { id: 3378, name: "成都混合团体世界杯", venue: "四川省体育馆", city: "成都", lat: 30.657, lon: 104.063 };
  var TT_TEAM = {
    SVK: "斯洛伐克", ROU: "罗马尼亚", POL: "波兰", EGY: "埃及", IND: "印度", CHI: "智利",
    CRO: "克罗地亚", SGP: "新加坡", AUS: "澳大利亚", PUR: "波多黎各", POR: "葡萄牙",
    CAN: "加拿大", NED: "荷兰", AUT: "奥地利", HUN: "匈牙利", CZE: "捷克", NGR: "尼日利亚",
    ALG: "阿尔及利亚", SWE: "瑞典", GER: "德国", FRA: "法国", JPN: "日本", KOR: "韩国",
    TPE: "中国台北", HKG: "中国香港", CHN: "中国", BRA: "巴西", USA: "美国", CHN: "中国", JPN: "日本", KOR: "韩国", FRA: "法国", GER: "德国", SWE: "瑞典", HKG: "中国香港", TPE: "中国台北", CRO: "克罗地亚", GBR: "英国", ROU: "罗马尼亚", EGY: "埃及", BRA: "巴西", USA: "美国", IND: "印度", AUS: "澳大利亚", SGP: "新加坡", POL: "波兰", PUR: "波多黎各", CHI: "智利", CAN: "加拿大", NGR: "尼日利亚", RSA: "南非", MEX: "墨西哥", AUT: "奥地利", NED: "荷兰", DEN: "丹麦", THA: "泰国", UKR: "乌克兰", RUS: "俄罗斯奥委会", BEL: "比利时", ITA: "意大利", ESP: "西班牙", ENG: "英格兰", SUI: "瑞士", MAS: "马来西亚", IRI: "伊朗" };
  var ttBusy = false;
  function ttName(code) { return TT_TEAM[code] || code || "—"; }
  function langText(v) {
    if (!v) return "";
    if (typeof v === "string") return v;
    if (Array.isArray(v)) {
      for (var i = 0; i < v.length; i++) {
        if (v[i] && (v[i].Language === "ENG" || v[i].Language === "CHN")) return v[i].Value || "";
      }
      return (v[0] && v[0].Value) || "";
    }
    return v.ENG || v.CHN || v.ZHO || "";
  }
  function ttDesc(s) {
    return String(s || "").replace(/Mixed Teams/i, "混合团体").replace(/Group (\d+)/i, "第$1组")
      .replace(/Match (\d+)/i, "第$1场").replace(/\s+-\s+/g, " · ");
  }
  function ttUrl() {
    var api = "https://wtt-website-api-vm-frontdoor-hhaec5epbhdyfugz.a01.azurefd.net/liveeventsapi/api/cms/GetOfficialResult_Minimal?EventId=" +
      TT_EVENT.id + "&include_match_card=true&site_name=wtt&take=120";
    return "/proxy?ttl=300&slim=wtt&ref=" + encodeURIComponent("https://www.worldtabletennis.com/") + "&url=" + encodeURIComponent(api);
  }
  function normalizeTTSlim(o) {
    var st = String(o.rs || "").toUpperCase();
    var state = /OFFICIAL|FINISH|COMPL|CONFIRM/.test(st) ? "post" : (/LIVE|PLAY|PROGRESS|ONGOING/.test(st) ? "in" : "pre");
    var sum = String(o.sm || "").match(/(\d+)\s*-\s*(\d+)/);
    var start = String(o.s || "").replace(" ", "T");
    if (start.length === 19) start += "+08:00";
    var home = ttName(o.h && o.h.o), away = ttName(o.a && o.a.o);
    return {
      id: "wtt-" + String(o.d || "").replace(/-+$/, ""),
      sport: "tabletennis", kind: "match",
      league: "混团世界杯", leagueFull: "ITTF Mixed Team World Cup · 成都",
      country: (o.h && o.h.o) === "CHN" || (o.a && o.a.o) === "CHN" ? "China" : "",
      home: home, away: away,
      hs: state === "pre" ? null : (sum ? +sum[1] : null),
      as: state === "pre" ? null : (sum ? +sum[2] : null),
      boards: String(o.bd || "").split(",").filter(Boolean).map(function (x) { return x.replace("-", ":"); }),
      state: state,
      detail: ttDesc(o.se) + (o.tb ? " · " + o.tb : ""),
      start: start,
      venue: TT_EVENT.venue + (o.tb ? " · " + o.tb : ""),
      city: TT_EVENT.city, lat: TT_EVENT.lat, lon: TT_EVENT.lon,
      geo: "venue",
      link: "https://www.worldtabletennis.com/"
    };
  }

  function normalizeTT(m) {
    var card = m.match_card || {};
    var comps = card.competitiors || [];
    var h = comps[0] || {}, a = comps[1] || {};
    var scores = String(card.teamMatchScores || "").split(",");
    var sum = String(card.teamMatchScoresSummary || "").match(/(\d+)\s*-\s*(\d+)/);
    var status = String(card.resultStatus || "").toUpperCase();
    var st = /OFFICIAL|FINISH|COMPL|CONFIRM/.test(status) ? "post" : (/LIVE|PLAY|PROGRESS|ONGOING/.test(status) ? "in" : "pre");
    var start = String(m.startDateLocal || card.matchDateTime || "").replace(" ", "T");
    if (/^\d{2}\/\d{2}\/\d{4}/.test(start)) {
      var q = start.split("T"), d = q[0].split("/");
      start = d[2] + "-" + d[0] + "-" + d[1] + "T" + (q[1] || "00:00:00");
    }
    if (start.length === 19) start += "+08:00";
    var chn = h.competitiorOrg === "CHN" || a.competitiorOrg === "CHN";
    return {
      id: "wtt-" + (m.documentCode || Math.random().toString(36).slice(2)),
      sport: "tabletennis", kind: "match",
      league: "混团世界杯", leagueFull: "ITTF Mixed Team World Cup · 成都",
      country: chn ? "China" : "",
      home: ttName(h.competitiorOrg), away: ttName(a.competitiorOrg),
      hs: st === "pre" ? null : (sum ? +sum[1] : null),
      as: st === "pre" ? null : (sum ? +sum[2] : null),
      state: st,
      detail: ttDesc(card.subEventDescription) + (card.tableName ? " · " + card.tableName : ""),
      start: start, venue: TT_EVENT.venue + (card.tableName ? " · " + card.tableName : ""),
      city: TT_EVENT.city, lat: TT_EVENT.lat, lon: TT_EVENT.lon, geo: "venue",
      link: "https://www.worldtabletennis.com/eventInfo?eventId=" + TT_EVENT.id,
      boards: scores.filter(function (x) { return /\d/.test(x); })
    };
  }
  function refreshTT() {
    if (ttBusy) return;
    ttBusy = true;
    fetch(ttUrl(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (arr) {
        if (!Array.isArray(arr)) return;
        var list = arr.map(function (m) { return m && m.h && !m.match_card ? normalizeTTSlim(m) : normalizeTT(m); })
          .filter(function (e) { return e && e.home && e.away; });
        if (list.length) mergeEvents(list);
        return fetchTTSchedule();
      })
      .catch(function () { return fetchTTSchedule(); })
      .then(function () { ttBusy = false; });
  }

  function ttScheduleUrl() {
    var api = "https://wtt-website-api-vm-frontdoor-hhaec5epbhdyfugz.a01.azurefd.net/liveeventsapi/api/cms/GetEventSchedule/" +
      TT_EVENT.id + "?site_name=wtt";
    return "/proxy?ttl=300&ref=" + encodeURIComponent("https://www.worldtabletennis.com/") + "&url=" + encodeURIComponent(api);
  }

  function ttUnitToEvent(u) {
    var st = String(u.StartDate || "");
    if (!st) return null;
    var start = st.length === 19 ? st + "+08:00" : st;
    if (new Date(start).getTime() < Date.now() - 3600000) return null;
    var list = u.StartList && u.StartList.Start ? u.StartList.Start : [];
    var orgs = list.map(function (x) {
      return x && x.Competitor ? (x.Competitor.Organization || "") : "";
    }).filter(Boolean);
    if (orgs.length < 2) return null;
    var chn = orgs[0] === "CHN" || orgs[1] === "CHN";
    var loc = (u.VenueDescription && u.VenueDescription.LocationName) || u.Location || "";
    return {
      id: "wtt-" + String(u.Code || "").replace(/-+$/, ""),
      sport: "tabletennis", kind: "match",
      league: "混团世界杯", leagueFull: "ITTF Mixed Team World Cup · 成都",
      country: chn ? "China" : "",
      home: ttName(orgs[0]), away: ttName(orgs[1]),
      hs: null, as: null, state: "pre",
      detail: ttDesc(langText(u.ItemDescription) || langText(u.ItemName) || "混合团体") + (loc ? " · " + loc : ""),
      start: start, venue: TT_EVENT.venue + (loc ? " · " + loc : ""),
      city: TT_EVENT.city, lat: TT_EVENT.lat, lon: TT_EVENT.lon, geo: "venue",
      link: "https://www.worldtabletennis.com/eventInfo?eventId=" + TT_EVENT.id,
      boards: []
    };
  }

  function ttUnits(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : [arr]).forEach(function (x) {
      var u = x && x.Competition && x.Competition.Unit;
      if (Array.isArray(u)) out = out.concat(u);
      else if (u) out.push(u);
    });
    return out;
  }

  function fetchTTSchedule() {
    return fetch(ttScheduleUrl(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (arr) {
        var units = ttUnits(arr);
        if (!units.length) return;
        var have = {};
        events.forEach(function (e) { have[e.id] = 1; });
        var add = units.map(ttUnitToEvent).filter(function (e) { return e && !have[e.id]; });
        if (add.length) { mergeEvents(add); renderAll(); }
      })
      .catch(function () {});
  }

  async function refresh(silent) {
    if (refreshing) return;
    refreshing = true;
    var btn = $("refreshBtn");
    btn.classList.add("spin");
    var np = bj(new Date().toISOString());
    var dateKey = np.y + pad(np.m) + pad(np.d);
    var jobs = REFRESH_LEAGUES.map(function (slug) {
      var url = "https://site.api.espn.com/apis/site/v2/sports/soccer/" + slug +
        "/scoreboard?dates=" + dateKey.replace(/-/g, "");
      return fetch(url, { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) {
          return (j.events || []).map(function (ev) { return normalizeEspn(ev, slug); }).filter(Boolean);
        })
        .catch(function () { return []; });
    });
    var CHINA_LEAGUES = ["fifa.world.u17", "chn.1", "fifa.worldq.afc", "afc.champions"];
    var yp = bj(new Date(Date.now() - 86400000).toISOString());
    var yKey = yp.y + pad(yp.m) + pad(yp.d);
    CHINA_LEAGUES.forEach(function (slug) {
      var url = "https://site.api.espn.com/apis/site/v2/sports/soccer/" + slug + "/scoreboard?dates=" + yKey;
      jobs.push(fetch(url, { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) {
          return (j.events || []).map(function (ev) { return normalizeEspn(ev, slug); }).filter(Boolean);
        })
        .catch(function () { return []; }));
    });
    try {
      var groups = await Promise.all(jobs);
      var fresh = [];
      groups.forEach(function (g) { fresh = fresh.concat(g); });
      if (fresh.length) {
        mergeEvents(fresh);
        $("updatedAt").textContent = hhmm(new Date().toISOString()) + " 已同步";
        $("sourceNote").textContent = "数据源 ESPN · 实时";
      }
      if (!silent) toast(fresh.length ? "已同步 " + fresh.length + " 场比赛" : "暂无新数据，保持本地快照");
    } catch (e) {
      if (!silent) toast("实时接口不可达，展示本地快照");
    }
    btn.classList.remove("spin");
    refreshing = false;
    renderAll();
  }

  async function loadSummary(ev) {
    if (!ev || !ev.espnId || ev.sport !== "football") return null;
    if (summaryCache[ev.id]) return summaryCache[ev.id];
    var url = "https://site.api.espn.com/apis/site/v2/sports/soccer/" + ev.slug +
      "/summary?event=" + ev.espnId;
    try {
      var r = await fetch(url, { cache: "no-store" });
      if (!r.ok) return null;
      var j = await r.json();
      var out = {
        events: (j.keyEvents || []).map(function (k) {
          return {
            clock: (k.clock && k.clock.displayValue) || "",
            type: (k.type && k.type.text) || "",
            text: k.text || "",
            goal: /goal|penalty|own goal/i.test((k.type && k.type.text) || "")
          };
        }).filter(function (k) { return k.text && !/delay/i.test(k.type); }),
        videos: (j.videos || []).map(function (v) {
          return { headline: v.headline || v.title || "集锦", href: (v.links && v.links.web && v.links.web.href) || "" };
        }).filter(function (v) { return v.href; }).slice(0, 3)
      };
      summaryCache[ev.id] = out;
      return out;
    } catch (e) { return null; }
  }

  /* ---------------- derived views ---------------- */
  function isChinaEvent(e) {
    var s = (e.home || "") + " " + (e.away || "") + " " + (e.league || "") + " " + (e.leagueFull || "");
    var hktw = /中国香港|中国台北|Hong Kong|Chinese Taipei|\bHKG\b|\bTPE\b/i.test(s);
    if (hktw) return !!chinaRegion;
    if (e.country && /^(china|中国)$/i.test(String(e.country).trim())) return true;
    return /china|shenhua|shanghai|beijing guoan|shandong|chengdu rongcheng|中国|中超/i.test(s);
  }

  function visibleEvents() {
    var mode = tab === "news" ? "upcoming" : tab;
    var list = events.filter(function (e) {
      if (filter !== "all" && e.sport !== filter) return false;
      if (chinaOnly && !isChinaEvent(e)) return false;
      if (e.kind === "tournament") return false;
      var d = sportsDayOf(e.start);
      if (mode === "upcoming") {
        if (ymdKey(d) !== ymdKey(viewDate)) return false;
        var past = ymdKey(d) < ymdKey(todaySportsDay());
        if (past) return e.state !== "canc";
        if (e.state !== "pre" && e.state !== "in") return false;
        // 开赛时间已过去 2 小时但仍标“未开始”的脏数据不再占坑
        if (e.state === "pre" && nowMs() - new Date(e.start).getTime() > 7200000) return false;
        return true;
      }
      // 赛果页展示“以选中日期为终点、向前 3 天”的窗口，避免用户以为只有一天
      var end = Date.UTC(viewDate.getUTCFullYear(), viewDate.getUTCMonth(), viewDate.getUTCDate());
      var span = 3 * 86400000;
      var t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
      if (t > end || t <= end - span) return false;
      return e.state === "post";
    });
    if (mode === "upcoming") {
      var now = nowMs();
      list.sort(function (a, b) {
        return new Date(a.start) - new Date(b.start);
      });
    } else {
      list.sort(function (a, b) { return new Date(b.start) - new Date(a.start); });
    }
    return list;
  }

  var currentClusters = [];

  function buildClusters(list) {
    list = list.filter(function (e) { return isFinite(e.lat) && isFinite(e.lon); });
    var map = {};
    list.forEach(function (e) {
      var key = (e.city || e.venue || "?") + "|" + Math.round((e.lat || 0) * 2) + "|" + Math.round((e.lon || 0) * 2);
      (map[key] = map[key] || []).push(e);
    });
    var out = [];
    Object.keys(map).forEach(function (key) {
      var g = map[key];
      if (!g.length) return;
      var lat = 0, lon = 0, live = false, sport = g[0].sport;
      g.forEach(function (e) { lat += e.lat; lon += e.lon; if (e.state === "in") live = true; });
      out.push({
        id: "city:" + key,
        city: g[0].city || g[0].venue || "",
        lat: lat / g.length,
        lon: lon / g.length,
        color: live ? "#ff4f6e" : (SPORTS[sport] ? SPORTS[sport].color : "#4fd8ff"),
        live: live,
        count: g.length,
        events: g,
        label: g[0].city || ""
      });
    });
    return out;
  }

  function markersFor(list) {
    currentClusters = buildClusters(list.filter(function (e) { return isFinite(e.lat) && isFinite(e.lon); }));
    return currentClusters.map(function (c) {
      return {
        id: c.id,
        lat: c.lat,
        lon: c.lon,
        color: c.color,
        live: c.live,
        label: c.city + (c.count > 1 ? " ×" + c.count : ""),
        selected: c.events.some(function (e) { return e.id === selectedId; })
      };
    });
  }

  /* ---------------- render: top ---------------- */
  function renderTop() {
    var d = viewDate;
    $("dateMain").textContent = fmtDate(d);
    var rd = relDay(d);
    var sub = rd === "今天" ? "今天 · 北京时间" : (rd === "明天" || rd === "昨天" ? rd + " · 北京时间" : "北京时间 · 第 " + (new Date(d).getUTCDate()) + " 比赛日");
    $("dateSub").textContent = sub;
    var t = bj(new Date().toISOString());
    $("clock").textContent = pad(t.h) + ":" + pad(t.mi) + ":" + pad(new Date().getSeconds());
    var nav = document.querySelector(".date-nav");
    if (nav) {
      nav.classList.toggle("dim", tab === "news");
      nav.title = tab === "news" ? "战报为滚动动态，与所选日期无关" : "切换比赛日";
    }
    var live = visibleEvents().filter(function (e) { return e.state === "in"; }).length;
    $("liveText").textContent = "LIVE " + live;
    $("liveChip").style.opacity = live ? 1 : 0.55;
  }

  function renderStats(list) {
    if (tab === "news") {
      var its = news.filter(newsMatches);
      var vids = videoCache[filter === "all" ? "all" : filter] || [];
      $("statEvents").textContent = its.length;
      $("statCities").textContent = hotState.items.length;
      $("statLive").textContent = vids.length;
      var labels = document.querySelectorAll("#statsRow .stat span");
      if (labels.length === 3) {
        labels[0].textContent = "条战报";
        labels[1].textContent = "条热点";
        labels[2].textContent = "条集锦";
      }
      return;
    }
    var cities = {}, live = 0;
    list.forEach(function (e) {
      cities[e.city || e.venue || "?"] = 1;
      if (e.state === "in") live++;
    });
    $("statEvents").textContent = list.length;
    $("statCities").textContent = Object.keys(cities).length;
    $("statLive").textContent = live;
    var labels2 = document.querySelectorAll(".stats-row .stat span");
    if (labels2.length === 3) {
      labels2[0].textContent = "场赛事";
      labels2[1].textContent = "座城市";
      labels2[2].textContent = "场直播";
    }
  }
  function renderFocus(list) {
    var box = $("focusList");
    if (!box) return;
    var kicker = $("focusKicker"), title = $("focusTitle"), hint = $("focusHint");
    var titleTxt = tab === "news" ? "战报焦点" : tab === "results" ? "当日战报" : (chinaOnly ? "中国军团焦点" : "今晚焦点");
    if (title) title.textContent = titleTxt;
    if (kicker) {
      kicker.textContent = tab === "news" ? "TALK OF THE DAY · 热议" :
        tab === "results" ? "RESULTS · " + relDay(viewDate) : "TONIGHT · 即刻";
    }
    if (hint) {
      hint.textContent = tab === "news" ? "与右侧战报同步 · 点击在球上播放" :
        "与右侧列表同步 · 点击看详情";
    }
    if (tab === "news") {
      var its = news.filter(newsMatches).slice(0, 4);
      if (!its.length) {
        box.innerHTML = '<div class="empty-mini">正在获取战报…</div>';
        return;
      }
      box.innerHTML = its.map(function (it, i) {
        var sp = newsSport(it);
        return '<button class="focus-news" data-nid="' + i + '">' +
          '<span class="fn-k" style="color:' + (SPORTS[sp] ? SPORTS[sp].color : "#4fd8ff") + '">' +
            esc(SPORTS[sp] ? SPORTS[sp].name : "综合") + " · " + esc(it.src || "") + "</span>" +
          '<span class="fn-t">' + esc(it.title) + "</span>" +
          '<span class="fn-m">' + esc(newsTime(it.time) || "") + " · 点击看视频点评</span></button>";
      }).join("");
      box.querySelectorAll("[data-nid]").forEach(function (n) {
        n.addEventListener("click", function () {
          var it = its[Number(n.getAttribute("data-nid"))];
          if (it) spotFromNews(it);
        });
      });
      return;
    }
    var pool = list.filter(function (e) { return e.kind !== "tournament"; });
    var cn = pool.filter(isChinaEvent);
    var live = pool.filter(function (e) { return e.state === "in"; });
    var post = pool.filter(function (e) { return e.state === "post"; })
      .sort(function (a, b) { return new Date(b.start) - new Date(a.start); });
    var next = pool.filter(function (e) { return e.state === "pre"; });
    var tours = filter === "tabletennis" || filter === "badminton" ? list.filter(function (e) { return e.kind === "tournament"; }) : [];
    var groups = tab === "results" ? [cn.filter(function (e) { return e.state === "post"; }), post, tours]
      : [cn, tours, live, next];
    var seenFocus = {}, items = [];
    groups.forEach(function (group) {
      group.forEach(function (e) {
        if (!seenFocus[e.id] && items.length < 5) { seenFocus[e.id] = 1; items.push(e); }
      });
    });
    if (!items.length) {
      box.innerHTML = '<div class="empty-mini">这个时段没有' + (filter === "all" ? "" : SPORTS[filter].name) + '赛事<br>换个项目或日期看看</div>';
      return;
    }
    box.innerHTML = items.map(function (e) { return focusCard(e); }).join("");
    box.querySelectorAll("[data-id]").forEach(function (n) {
      n.addEventListener("click", function () { selectEvent(n.getAttribute("data-id"), true); });
    });
  }
  function focusCard(e) {
    var c = SPORTS[e.sport] ? SPORTS[e.sport].color : "#4fd8ff";
    if (e.kind === "tournament") {
      var cd = countdown(e.start);
      return '<div class="focus-item" style="--c:' + c + '" data-id="' + e.id + '">' +
        '<div class="focus-top"><span class="focus-league">' + e.league + " · 即将开赛</span>" +
        '<span class="focus-time">' + (cd ? "D-" + cd.d : "") + "</span></div>" +
        '<div class="focus-teams"><b>' + esc(e.home) + "</b></div>" +
        '<div class="focus-meta">' + esc(e.city) + " · " + esc(e.venue) + "</div></div>";
    }
    var live = e.state === "in";
    var score = live || e.state === "post" ? (e.hs || 0) + " : " + (e.as || 0) : "";
    return '<div class="focus-item" style="--c:' + (live ? "#ff4f6e" : c) + '" data-id="' + e.id + '">' +
      '<div class="focus-top"><span class="focus-league">' + esc(e.league) + " · " + esc(e.city || "") + "</span>" +
      '<span class="focus-time">' + (live ? "LIVE " + esc(e.detail || "") : hhmm(e.start)) + "</span></div>" +
      '<div class="focus-teams">' + esc(e.home) +
      (score ? ' <span class="focus-score">' + score + "</span> " : ' <span style="color:#4a5d75">vs</span> ') +
      esc(e.away) + "</div>" +
      '<div class="focus-meta">' + esc(e.venue || "") + "</div></div>";
  }

  /* ---------------- render: list ---------------- */
  function bucketOf(e) {
    var h = bj(e.start).h;
    if (e.state === "in") return "live";
    if (h < 6) return "dawn";
    if (h < 12) return "morning";
    if (h < 18) return "afternoon";
    return "evening";
  }
  var BUCKETS = [
    ["live", "正在直播", "LIVE NOW"],
    ["dawn", "凌晨 · 次日", "LATE NIGHT"],
    ["morning", "上午", "MORNING"],
    ["afternoon", "下午", "AFTERNOON"],
    ["evening", "晚间", "EVENING"],
    ["tour", "即将开赛", "UPCOMING"]
  ];

  function relDayOf(iso) {
    var a = bj(sportsDayOf(iso).toISOString()), b = bj(sportsDayOf(new Date().toISOString()).toISOString());
    var d1 = Date.UTC(a.y, a.m - 1, a.d), d2 = Date.UTC(b.y, b.m - 1, b.d);
    var k = Math.round((d1 - d2) / 86400000);
    return k === 0 ? "今天" : k === 1 ? "明天" : k === 2 ? "后天" : "";
  }

  function upcomingPreview() {
    var now = Date.now();
    var viewKey = ymdKey(sportsDayOf(viewDate.toISOString ? viewDate.toISOString() : String(viewDate)));
    var pool = events.filter(function (e) {
      if (e.kind === "tournament") return false;
      if (filter !== "all" && e.sport !== filter) return false;
      if (ymdKey(sportsDayOf(e.start)) === viewKey) return false;
      if (e.state === "in") return false;
      var t = new Date(e.start).getTime();
      if (!t || t < now) return false;
      return t < now + 72 * 3600000;
    });
    pool.sort(function (a, b) { return new Date(a.start) - new Date(b.start); });
    var pick = [], seenUp = {};
    pool.filter(isChinaEvent).slice(0, 2).forEach(function (e) { seenUp[e.id] = 1; pick.push(e); });
    pool.forEach(function (e) {
      if (pick.length < 3 && !seenUp[e.id]) { seenUp[e.id] = 1; pick.push(e); }
    });
    pick.sort(function (a, b) { return new Date(a.start) - new Date(b.start); });
    return pick;
  }

  function upcomingHtml() {
    var list = upcomingPreview();
    if (!list.length) return "";
    var rows = list.map(function (e) {
      var d = bj(e.start);
      var rt = relDayOf(e.start);
      var tv = tvChannels(e)[0] || "";
      return '<button class="up-row" data-ev="' + e.id + '">' +
        '<span class="up-t"><b>' + (rt === "今天" || rt === "明天" ? rt + " " : "") + pad(d.h) + ":" + pad(d.mi) + "</b>" +
        "<em>" + esc(SPORTS[e.sport].name) + "</em></span>" +
        '<span class="up-m"><b>' + esc(e.home) + (e.away ? " <i>vs</i> " + esc(e.away) : "") + "</b>" +
        "<em>" + esc(e.league) + (e.city ? " · " + esc(e.city) : "") + "</em></span>" +
        '<span class="up-tv">' + esc(tv) + "</span></button>";
    }).join("");
    return '<details class="up-fold"><summary><span>接下来 3 场</span><em>UP NEXT</em><i>' +
      list.length + ' 场 ▾</i></summary>' +
      '<div class="up-head"><span>赛事预告</span><em>UP NEXT · 72H</em><i>北京时间</i></div>' +
      '<div class="up-list">' + rows + "</div></details>";
  }

  function renderList(list) {
    setTimeout(function () {
      var btn = $("emptyReset");
      if (btn) btn.addEventListener("click", function () {
        filter = "all"; chinaOnly = false;
        document.querySelectorAll("#filters button").forEach(function (b) {
          b.classList.toggle("on", b.getAttribute("data-sport") === "all");
        });
        var c = $("chinaChip"); if (c) c.classList.remove("on");
        renderAll();
      });
    }, 0);
    if (selectedId && !list.some(function (e) { return e.id === selectedId; })) closeDetail();
    var box = $("list");
    var resultRange = (function () {
      var a = new Date(viewDate.getTime() - 2 * 86400000);
      return (a.getUTCMonth() + 1) + "/" + a.getUTCDate() + "–" + (viewDate.getUTCMonth() + 1) + "/" + viewDate.getUTCDate();
    })();
    $("listTitle").textContent = chinaOnly
      ? "中国军团 · " + (tab === "upcoming" ? relDay(viewDate) : "近 3 天赛果")
      : (tab === "upcoming" ? "赛程 · " + relDay(viewDate) : "近期赛果 · " + resultRange);
    if (!list.length) {
      box.innerHTML = emptyState();
      return;
    }
    if (tab === "results") {
      var byDay = {};
      list.forEach(function (e) {
        var k = ymdKey(sportsDayOf(e.start));
        (byDay[k] = byDay[k] || []).push(e);
      });
      var html = "";
      Object.keys(byDay).sort().reverse().forEach(function (k) {
        var d = new Date(k + "T00:00:00Z");
        html += '<div class="list-group">' + relDay(d) + " <b>" + (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "</b></div>";
        html += byDay[k].map(matchRow).join("");
      });
      box.innerHTML = html;
    } else {
      var groups = {};
      list.forEach(function (e) {
        var b = e.kind === "tournament" ? "tour" : bucketOf(e);
        (groups[b] = groups[b] || []).push(e);
      });
      var out = (tab === "upcoming" && relDay(viewDate) === "今天") ? upcomingHtml() : "";
      // 早上 6 点之后，“凌晨”这一组其实是次日凌晨，挪到最后，先看今天还没打的
      var order = ["live", "morning", "afternoon", "evening", "dawn", "tour"];
      var hNow = bj(new Date().toISOString()).h;
      if (hNow < 6) order = ["live", "dawn", "morning", "afternoon", "evening", "tour"];
      var meta = {};
      BUCKETS.forEach(function (b) { meta[b[0]] = b; });
      order.forEach(function (key) {
        var b = meta[key];
        var g = groups[key];
        if (!b || !g || !g.length) return;
        out += '<div class="list-group">' + b[1] + " <b>" + b[2] + "</b></div>";
        out += g.map(matchRow).join("");
      });
      box.innerHTML = out;
    }
    box.querySelectorAll("[data-id]").forEach(function (n) {
      n.addEventListener("click", function () { selectEvent(n.getAttribute("data-id"), true); });
    });
    box.querySelectorAll("[data-play]").forEach(function (n) {
      n.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var pid = n.getAttribute("data-play");
        var pe = events.filter(function (x) { return x.id === pid; })[0];
        if (pe) openSpot(pe);
      });
    });
  }

  function emptyState() {
    var total = events.filter(function (e) {
      if (e.kind === "tournament") return false;
      return ymdKey(sportsDayOf(e.start)) === ymdKey(viewDate);
    }).length;
    if (total > 0 && (filter !== "all" || chinaOnly)) {
      return '<div class="list-empty"><b>当前筛选下没有比赛</b>' +
        "这一天共有 " + total + " 场，但都不符合当前条件。<br>" +
        '<button class="empty-reset" id="emptyReset">清除筛选，看全部</button></div>';
    }
    if (filter === "tabletennis") {
      var k = ymdKey(viewDate);
      if (k >= "2026-11-29" && k <= "2026-12-06") {
        return '<div class="list-empty"><b>这一天的赛程官方还没公布</b>' +
          "成都混团世界杯 11/29–12/6：小组赛打到 12/4，<br>12/5–12/6 的淘汰赛排期官方尚未发布，" +
          "<br>公布后会自动出现在这里（也可先看 12/4 的比赛）。</div>";
      }
    }
    if (filter === "tabletennis" || filter === "badminton") {
      var name = SPORTS[filter].name;
      var tours = events.filter(function (e) { return e.sport === filter && e.kind === "tournament"; });
      var t = tours[0];
      var cd = t ? countdown(t.start) : null;
      return '<div class="list-empty"><b>今日暂无' + name + '顶级赛事</b>' +
        (t ? "年终收官战 <i>" + esc(t.home) + "</i><br>" + esc(t.city) + " · " + esc(t.venue) +
          "<br>距开赛 " + (cd ? cd.d + " 天 " + cd.h + " 小时" : "即将开始") : "换一个日期看看") +
        "</div>";
    }
    if (tab === "results") return '<div class="list-empty"><b>这一天还没有赛果</b>比赛结束后会自动出现在这里</div>';
    return '<div class="list-empty"><b>这个比赛日没有赛事</b>试试前后翻一天</div>';
  }

  function matchRow(e) {
    var c = SPORTS[e.sport] ? SPORTS[e.sport].color : "#4fd8ff";
    var live = e.state === "in";
    var done = e.state === "post";
    var sel = e.id === selectedId;
    var t = bj(e.start);
    var nextDay = t.date.getUTCDate() !== viewDate.getUTCDate() && tab === "upcoming";
    var timeHtml = e.kind === "tournament"
      ? '<b>' + (t.m) + "/" + t.d + "</b>"
      : "<b>" + pad(t.h) + ":" + pad(t.mi) + "</b>" + (nextDay ? "次日" : "");

    var stateHtml;
    if (e.kind === "tournament") {
      var cd = countdown(e.start);
      stateHtml = '<div class="m-state"><b>' + (cd ? "D-" + cd.d : "—") + "</b><span>开赛倒计时</span></div>";
    } else if (live) {
      stateHtml = '<div class="m-state live-s"><b>' + (e.hs || 0) + " : " + (e.as || 0) + "</b><span>" + esc(e.detail || "进行中") + "</span></div>";
    } else if (done) {
      stateHtml = '<div class="m-state done"><b>' + (e.hs || 0) + " : " + (e.as || 0) + "</b><span>完场</span></div>";
    } else if (e.state === "canc") {
      var ct = /postpon/i.test(e.detail || "") ? "延期" : "已取消";
      stateHtml = "";
      timeHtml += '<i class="m-flag">' + ct + "</i>";
    } else {
      stateHtml = "";
      if (e.kind === "tournament") timeHtml += '<i class="m-flag">赛事</i>';
    }

    var pts = (e.points && e.points.length ? e.points : (e.boards || [])).filter(function (x) { return !/^0\s*[-:]\s*0$/.test(x); });
    var ptsHtml = pts.length && e.sport !== "football"
      ? '<div class="m-sets">' + esc(pts.join("  ")) + "</div>" : "";
    var teams;
    if (e.kind === "tournament") {
      teams = '<div class="m-teams">' + esc(e.home) + "</div>";
    } else {
      var hw = done && Number(e.hs) > Number(e.as) ? " win" : "";
      var aw = done && Number(e.as) > Number(e.hs) ? " win" : "";
      teams = '<div class="m-teams"><span class="' + hw.trim() + '">' + esc(e.home) + "</span>" +
        '<span class="vs">VS</span><span class="' + aw.trim() + '">' + esc(e.away) + "</span></div>";
    }
    var meta = e.kind === "tournament"
      ? esc(e.city) + " · " + esc(e.venue)
      : esc(e.city || "") + (e.venue ? " · " + esc(e.venue) : "");
    var badge = live ? ' <span class="badge-live"><span class="pulse-dot" style="width:4px;height:4px"></span>LIVE</span>'
      : (!done && e.kind !== "tournament" && new Date(e.start) - Date.now() < 3 * 3600e3 && new Date(e.start) > Date.now() ? ' <span class="badge-soon">即将</span>' : "");

    var playBtn = e.kind === "tournament" ? "" :
      '<button class="m-play" data-play="' + e.id + '" aria-label="在地球上回放与详情">▶</button>';
    return '<div class="m-item' + (live ? " live" : "") + (sel ? " sel" : "") + '" data-id="' + e.id + '">' +
      '<div class="m-time">' + timeHtml + "</div>" +
      '<div class="m-main"><div class="m-league"><i style="--c:' + c + '"></i>' + esc(e.league) + badge + "</div>" +
      teams + '<div class="m-venue">' + meta + "</div></div>" + playBtn + stateHtml + "</div>";
  }

  /* ---------------- render: detail ---------------- */
  function clusterOfEvent(id) {
    for (var i = 0; i < currentClusters.length; i++) {
      var c = currentClusters[i];
      if (c.events.some(function (e) { return e.id === id; })) return c;
    }
    return null;
  }

  function selectEvent(id, fly) {
    selectedId = id;
    var e = events.filter(function (x) { return x.id === id; })[0];
    if (!e) { closeDetail(); return; }
    var cl = clusterOfEvent(id);
    Globe.setSelected(cl ? cl.id : id);
    if (fly) Globe.flyTo(e.lat, e.lon, Math.max(1.15, Globe.getState().zoom));
    setHash("e=" + (e.espnId || e.id));
    renderList(visibleEvents());
    renderFocus(visibleEvents());
    openDetail(e);
    if (window.matchMedia("(max-width:900px)").matches) document.body.classList.add("sheet-open");
  }

  function openCity(c) {
    selectedId = null;
    var d = $("detail");
    d.innerHTML = cityHtml(c);
    d.classList.add("open");
    d.setAttribute("aria-hidden", "false");
    d.querySelector(".d-close").addEventListener("click", closeDetail);
    var loc = d.querySelector("[data-loc]");
    if (loc) loc.addEventListener("click", function () { Globe.flyTo(c.lat, c.lon, 1.85); });
    d.querySelectorAll("[data-ev]").forEach(function (b) {
      b.addEventListener("click", function () {
        selectEvent(b.getAttribute("data-ev"), true);
      });
    });
    setHash("c=" + encodeURIComponent(c.city || ""));
  }

  function cityHtml(c) {
    var sports = {};
    c.events.forEach(function (e) { sports[e.sport] = 1; });
    var names = Object.keys(sports).map(function (s) { return SPORTS[s] ? SPORTS[s].name : s; }).join(" / ");
    var rows = c.events.map(function (e) {
      var done = e.state === "post", live = e.state === "in";
      var score = done || live ? '<b>' + (e.hs || 0) + "–" + (e.as || 0) + "</b>" : "";
      var status = live ? '<span class="badge-live"><span class="pulse-dot" style="width:4px;height:4px"></span>LIVE</span>' :
        '<span class="cr-st">' + (done ? "完场" : "未开赛") + "</span>";
      return '<button class="city-row" data-ev="' + e.id + '">' +
        '<span class="cr-time">' + hhmm(e.start) + "</span>" +
        '<span class="cr-main"><span class="cr-team"><b>' + esc(e.home) + "</b>" +
        (e.away ? ' <i>vs</i> <b>' + esc(e.away) + "</b>" : "") + "</span>" +
        '<em>' + esc(e.league) + (e.venue ? " · " + esc(e.venue) : "") + "</em></span>" +
        '<span class="cr-score">' + score + status + "</span></button>";
    }).join("");
    return '<div class="d-top"><div><div class="d-kicker">CITY FOCUS</div>' +
      '<div style="font-size:10px;color:var(--mute);margin-top:3px">' + esc(c.city) + " · " + c.count + " 场</div></div>" +
      '<button class="d-close" aria-label="关闭">✕</button></div>' +
      '<div class="d-scroll">' +
      '<div class="d-city-h"><div class="nm">' + esc(c.city) + "</div>" +
      '<div class="sub">' + names + " · " + c.count + " 场比赛</div></div>" +
      '<div class="city-list">' + rows + "</div>" +
      '<div class="d-sec"><div class="d-actions"><button class="d-btn" data-loc>放大该城市</button></div></div>' +
      "</div>";
  }

  function dExtrasHtml(e) {
    return '<div id="dExtras"><div class="d-sec"><h4>高清大图 · 集锦</h4>' +
      '<div class="d-load">正在取这场比赛的高清画面…</div></div></div>';
  }

  function newsFor(e) {
    function keys(o) {
      var t = String(o || "").replace(/U1[79]|U2[01]|\bFC\b|\bSC\b|\bCF\b/gi, " ").trim();
      if (/[\u4e00-\u9fa5]/.test(t)) return [t.replace(/[\s\/]/g, "")];
      var w = t.split(/[\s\/]+/)[0] || "";
      return [w.replace(/[^A-Za-z0-9]/g, ""), t];
    }
    var ks = keys(e.home).concat(keys(e.away));
    return news.filter(function (it) {
      var x = it.title + " " + it.digest;
      return ks.some(function (k) { return k.length >= 3 && x.toLowerCase().indexOf(k.toLowerCase()) >= 0; });
    });
  }

  function searchLinks(e, kw) {
    var q = encodeURIComponent(kw || ((e.home || "") + " " + (e.away || "") + " 集锦"));
    return [
      ["抖音", "https://www.douyin.com/search/" + q],
      ["爱奇艺", "https://so.iqiyi.com/so/q_" + q],
      ["B站", "https://search.bilibili.com/all?keyword=" + q],
      ["央视频", "https://www.yangshipin.cn/search?query=" + q],
      ["微博", "https://s.weibo.com/weibo?q=" + q],
      ["百度", "https://www.baidu.com/s?wd=" + q]
    ];
  }

  function linksHtml(e, kw) {
    return '<div class="d-links">' + searchLinks(e, kw).map(function (x) {
      return '<a class="d-btn" href="' + x[1] + '" target="_blank" rel="noreferrer">' + x[0] + " ↗</a>";
    }).join("") + "</div>";
  }

  /* 锦标赛/系列赛总览：组内积分 + 最近结果 */
  function tournamentBlock(e) {
    if (e.kind === "tournament" || e.sport !== "tabletennis") return "";
    var same = events.filter(function (x) {
      return x.sport === e.sport && x.league === e.league && x.id !== e.id;
    });
    if (same.length < 4) return "";
    var rows = same.concat([e]).filter(function (x) { return x.state === "post"; });
    var table = {};
    var group = (String(e.detail || "").match(/第\d+组/) || [""])[0];
    function add(team, w, sw, sl) {
      var t = table[team] || (table[team] = { team: team, p: 0, w: 0, l: 0, sw: 0, sl: 0 });
      t.p++; t.w += w; t.l += (1 - w); t.sw += sw; t.sl += sl;
    }
    rows.forEach(function (m) {
      if (group && String(m.detail || "").indexOf(group) < 0) return;
      var a = +m.hs || 0, b = +m.as || 0;
      add(m.home, a > b ? 1 : 0, a, b);
      add(m.away, b > a ? 1 : 0, b, a);
    });
    var list = Object.keys(table).map(function (k) { return table[k]; })
      .sort(function (x, y) { return (y.w - x.w) || ((y.sw - y.sl) - (x.sw - x.sl)); });
    if (list.length < 2) return "";
    var ranked = rows.filter(function (m) { return !group || String(m.detail || "").indexOf(group) >= 0; })
      .sort(function (x, y) { return new Date(y.start) - new Date(x.start); }).slice(0, 6);
    return '<details class="d-fold"><summary>赛事总览 · ' + esc(e.league) + (group ? " " + group : "") +
      ' <em>积分 / 最近结果 ▾</em></summary><div class="d-sec">' +
      '<table class="d-table"><thead><tr><th>队伍</th><th>赛</th><th>胜</th><th>负</th><th>盘分</th></tr></thead><tbody>' +
      list.map(function (t) {
        return "<tr><td>" + esc(t.team) + "</td><td>" + t.p + "</td><td>" + t.w + "</td><td>" + t.l +
          "</td><td>" + t.sw + "-" + t.sl + "</td></tr>";
      }).join("") + "</tbody></table>" +
      '<div class="d-sub">最近结果</div>' +
      ranked.map(function (m) {
        return '<button class="d-row" data-ev="' + m.id + '"><b>' + esc(m.home) + " " + (m.hs || 0) + ":" + (m.as || 0) +
          " " + esc(m.away) + "</b><em>" + hhmm(m.start) + " · " + esc(m.detail || "") + "</em></button>";
      }).join("") + "</div></details>";
  }

  function loadExtras(e) {
    var box = $("dExtras");
    if (!box) return;
    var scoreTxt = (e.state === "post" || e.state === "in") ? (" " + (e.hs || 0) + "-" + (e.as || 0)) : "";
    var dayTxt = (function () { var p = bj(e.start); return p.m + "月" + p.d + "日"; })();
    var kw = e.sport === "badminton" ? ((e.leagueFull || e.league) + " " + e.home + " " + e.away + " 集锦") :
      e.sport === "tabletennis" ? (e.league + " " + dayTxt + " " + e.home + " " + e.away + scoreTxt + " 集锦") :
        (e.home + " " + e.away + " 集锦");
    fetchVideos(kw).then(function (list) {
      var vids = relevantVideos(list, e);
      var hero = vids[0] ? '<div class="d-hero" data-hero="0"><img referrerpolicy="no-referrer" src="' +
        esc(vids[0].pic || "") + '" alt="" onerror="this.parentNode.style.display=\'none\'">' +
        '<div class="dh-play"><b>▶</b>在地球上播放 · 高清集锦</div></div>' : "";
      var rel = newsFor(e).slice(0, 3);
      var pred = rel.filter(function (it) { return /前瞻|预测|看点|形势|能否|分析|复盘/ .test(it.title); });
      var cmt = rel.filter(function (it) { return pred.indexOf(it) < 0; });
      var enc = encodeURIComponent(e.home + " " + e.away);
      var fallback = '<div class="d-load">这场比赛（' + dayTxt + (scoreTxt || "") +
        '）的集锦还没进公开源，通常赛后 30–60 分钟上线。先看下面的关键事件，或去平台直接搜：</div>' +
        linksHtml(e, kw);
      var html = '<div class="d-sec"><h4>高清大图 · 集锦</h4>' + (hero || fallback) +
        (vids.length > 1 ? '<div class="s-vlist">' + vids.slice(1, 4).map(function (v, i) {
          return '<button class="s-vrow" data-vid="' + (i + 1) + '">' + esc(v.title) +
            "<em>B站 · " + (v.play >= 10000 ? (v.play / 10000).toFixed(1) + "万" : v.play) + "</em></button>";
        }).join("") + "</div>" : "") + "</div>";

      html += '<div class="d-sec"><h4>评论 · 点评</h4>' + (cmt.length ? cmt.map(function (it) {
        return '<div class="item"><a href="' + esc(it.url) + '" target="_blank" rel="noreferrer"><b>' +
          esc(it.title) + "</b></a><span>" + esc(it.src || "") + " · " + esc(newsTime(it.time) || "") + "</span></div>";
      }).join("") : '<div class="d-load">这场暂时没有中文点评，<a href="https://search.bilibili.com/all?keyword=' +
        enc + '%20%E8%AF%84%E8%AE%BA" target="_blank" rel="noreferrer">去B站看热评 ↗</a></div>') + "</div>";

      html += '<div class="d-sec"><h4>预测分析</h4>' + (pred.length ? pred.slice(0, 2).map(function (it) {
        return '<div class="item"><a href="' + esc(it.url) + '" target="_blank" rel="noreferrer"><b>' +
          esc(it.title) + "</b></a><span>媒体前瞻 · " + esc(it.src || "") + "</span></div>";
      }).join("") : '<div class="d-load">赛前预测来自公开媒体前瞻，这场暂无；<a href="https://www.baidu.com/s?wd=' +
        encodeURIComponent((e.home + " " + e.away + " 前瞻 预测")) + '" target="_blank" rel="noreferrer">全网搜前瞻 ↗</a></div>') + "</div>";

      box.innerHTML = html;
      var heroEl = box.querySelector("[data-hero]");
      if (heroEl) heroEl.addEventListener("click", function () {
        spotMedia({ lat: e.lat, lon: e.lon, kicker: "高清集锦", bvid: vids[0].bvid, title: vids[0].title, search: kw });
      });
      box.querySelectorAll("[data-vid]").forEach(function (b) {
        b.addEventListener("click", function () {
          var v = vids[Number(b.getAttribute("data-vid"))];
          if (v) spotMedia({ lat: e.lat, lon: e.lon, kicker: "高清集锦", bvid: v.bvid, title: v.title, search: kw });
        });
      });
    }).catch(function () {
      var box2 = $("dExtras");
      if (box2) box2.innerHTML = '<div class="d-sec"><h4>高清大图 · 集锦</h4><div class="d-load">视频源暂时不可用</div></div>';
    });
  }

  function openDetail(e) {
    var d = $("detail");
    d.innerHTML = detailHtml(e) + dExtrasHtml(e);
    d.classList.add("open");
    d.setAttribute("aria-hidden", "false");
    d.querySelector(".d-close").addEventListener("click", closeDetail);
    loadExtras(e);
    var locBtn = d.querySelector("[data-loc]");
    if (locBtn) locBtn.addEventListener("click", function () {
      Globe.flyTo(e.lat, e.lon, 1.7);
    });
    if (e.sport === "football" && e.espnId && e.state !== "pre") {
      loadSummary(e).then(function (s) {
        if (!s || selectedId !== e.id) return;
        var box = d.querySelector("[data-events]");
        if (box) box.innerHTML = eventsHtml(s.events);
        var vbox = d.querySelector("[data-videos]");
        if (vbox && s.videos.length) {
          vbox.innerHTML = s.videos.map(function (v) {
            return '<a class="d-btn" href="' + v.href + '" target="_blank" rel="noopener">▶ ' + esc(v.headline) + "</a>";
          }).join("");
        }
      });
    }
  }

  function closeDetail() {
    selectedId = null;
    Globe.setSelected(null);
    $("detail").classList.remove("open");
    $("detail").setAttribute("aria-hidden", "true");
    document.body.classList.remove("sheet-open");
    setHash("");
    renderList(visibleEvents());
    renderFocus(visibleEvents());
  }

  function setHash(v) {
    try {
      if (v) history.replaceState(null, "", "#" + v);
      else history.replaceState(null, "", location.pathname + location.search);
    } catch (err) { /* file:// may refuse; harmless */ }
  }

  function venueLabel(e) {
    var v = String(e.venue || "");
    if (!v) return "以赛事官网为准";
    if (e.sport === "badminton" && (v === e.leagueFull || v === e.league)) return "以赛事官网为准";
    return v;
  }

  function detailHtml(e) {
    var c = SPORTS[e.sport] ? SPORTS[e.sport].color : "#4fd8ff";
    var live = e.state === "in", done = e.state === "post";
    var head, meta, extra = "", replay = "";

    if (e.kind === "tournament") {
      var cd = countdown(e.start);
      head = '<div class="d-scoreline" style="grid-template-columns:1fr">' +
        '<div style="text-align:center"><div class="d-team"><div class="nm" style="font-size:19px">' + esc(e.home) + "</div>" +
        '<div class="sub" style="margin-top:6px">' + esc(e.city) + " · " + esc(e.venue) + "</div></div>" +
        '<div class="d-count" style="margin-top:18px">' +
        "<div><b>" + (cd ? cd.d : 0) + "</b><span>天</span></div>" +
        "<div><b>" + (cd ? cd.h : 0) + "</b><span>小时</span></div>" +
        "<div><b>" + (cd ? cd.m : 0) + "</b><span>分</span></div></div></div></div>";
      meta = '<div class="d-meta">' +
        "<div><span>赛期</span>" + fmtRange(e.start, e.end) + "</div>" +
        "<div><span>项目</span>" + SPORTS[e.sport].name + " · " + esc(e.league) + "</div>" +
        "<div><span>城市</span>" + esc(e.city) + "</div>" +
        "<div><span>场馆</span>" + esc(venueLabel(e)) + "</div></div>";
      extra = '<div class="d-sec"><h4>赛事看点</h4><div class="d-note">' + esc(e.note) + "</div></div>";
      replay = '<div class="d-sec"><h4>官方入口</h4><div class="d-actions">' +
        '<a class="d-btn primary" href="' + e.link + '" target="_blank" rel="noopener">' + esc(e.linkLabel || "赛事官网") + " ↗</a>" +
        '<button class="d-btn" data-loc>在地球上定位</button></div></div>';
    } else {
      var score = done || live ? '<span class="' + (live ? "live-num" : "") + '">' + (e.hs || 0) + " : " + (e.as || 0) + "</span>" : "VS";
      head = '<div class="d-scoreline">' +
        '<div class="d-team"><div class="nm">' + esc(e.home) + '</div><div class="sub">HOME</div></div>' +
        '<div class="d-num">' + score + "<small>" + (live ? "进行中 " + esc(e.detail || "") : done ? "FT 完场" : (e.state === "canc" ? (/postpon/i.test(e.detail || "") ? "延期" : "已取消") : "NOT STARTED")) + "</small></div>" +
        '<div class="d-team"><div class="nm">' + esc(e.away) + '</div><div class="sub">AWAY</div></div></div>';
      meta = '<div class="d-meta">' +
        "<div><span>开球 · 北京时间</span>" + fmtFull(e.start) + "</div>" +
        "<div><span>场馆</span>" + esc(e.venue || "—") + "</div>" +
        "<div><span>城市</span>" + esc(e.city || "—") + "</div>" +
        "<div><span>赛事</span>" + esc(e.leagueFull || e.league) + "</div></div>";

      if (e.state === "pre") {
        var cd2 = countdown(e.start);
        extra = '<div class="d-sec"><h4>赛前</h4><div class="d-note">距开球 ' +
          (cd2 ? cd2.h + " 小时 " + cd2.m + " 分" : "即将开始") +
          "。开球后这里会实时滚动进球与关键事件，终场后提供集锦回放入口。</div></div>";
        replay = '<div class="d-sec"><h4>精彩回放</h4><div class="d-note">比赛结束后解锁：关键进球、红黄牌与全场集锦。</div>' +
          '<div class="d-actions"><span class="d-btn disabled">集锦准备中</span>' +
          '<a class="d-btn" href="' + e.link + '" target="_blank" rel="noopener">ESPN 赛事页 ↗</a></div></div>';
      } else if (e.state === "canc") {
        extra = '<div class="d-sec"><h4>赛事状态</h4><div class="d-note">本场比赛' +
          (/postpon/i.test(e.detail || "") ? "已延期，新的开赛时间以官方公告为准。" : "已取消，不再进行。") +
          " 该条记录仅作提醒，不计入赛果统计。</div></div>";
        replay = '<div class="d-sec"><h4>官方信息</h4><div class="d-actions">' +
          '<a class="d-btn" href="' + e.link + '" target="_blank" rel="noopener">ESPN 赛事页 ↗</a></div></div>';
      } else if (e.sport !== "football") {
        extra = "";
      } else {
        extra = '<div class="d-sec"><h4>关键事件 <em>KEY EVENTS</em></h4><div class="d-note" data-events>正在读取比赛事件…</div></div>';
        replay = '<div class="d-sec"><h4>精彩回放 <em>HIGHLIGHTS</em></h4>' +
          '<div class="d-actions" data-videos>' +
          '<a class="d-btn primary" href="' + e.link + '" target="_blank" rel="noopener">ESPN 比赛页 ↗</a>' +
          '<a class="d-btn" href="' + TV.cctvSearch + encodeURIComponent(e.home + " " + e.away) + '" target="_blank" rel="noopener">央视集锦 ↗</a>' +
          "</div></div>";
      }
      extra += '<div class="d-sec"><div class="d-actions"><button class="d-btn" data-loc>在地球上定位</button>' +
        '<a class="d-btn" href="' + e.link + '" target="_blank" rel="noopener">打开数据源 ↗</a></div></div>';
    }

    if (e.sport === "tabletennis" || e.sport === "badminton") {
      var bs = (e.boards || []).map(function (x, i) { return { i: i, s: x }; })
        .filter(function (o) { return /\d/.test(o.s) && !/^0\s*[-:]\s*0$/.test(o.s); });
      var bpts = (e.points || []).filter(function (x) { return /\d/.test(x); });
      if (e.sport === "badminton" && bpts.length) {
        extra = '<div class="d-sec"><h4>各局比分 <em>SETS</em></h4><div class="d-boards">' +
          bpts.map(function (b, i) {
            var mm = String(b).replace(":", "-").match(/^(\d+)\s*-\s*(\d+)$/);
            var lead = mm && +mm[1] > +mm[2] ? "win" : "";
            return '<span class="d-board ' + lead + '"><b>第' + (i + 1) + "局</b>" + esc(b) + "</span>";
          }).join("") + "</div></div>";
      }
      if (!extra) extra = bs.length ? '<div class="d-sec"><h4>各盘比分 <em>BOARDS</em></h4><div class="d-boards">' +
        bs.map(function (o) {
          var b = o.s;
          var mm2 = String(b).replace(":", "-").match(/^(\d+)\s*-\s*(\d+)$/);
          var lead = mm2 && +mm2[1] > +mm2[2] ? "win" : "";
          return '<span class="d-board ' + lead + '"><b>第' + (o.i + 1) + "盘</b>" + esc(b) + "</span>";
        }).join("") + "</div>" +
        '<div class="d-note">赛制：15 局 8 胜（先到 8 分即止），单项三局两胜；同时段多张球台并行，台号以官方为准。</div></div>' : "";
      replay = '<div class="d-sec"><h4>官方与集锦</h4><div class="d-actions">' +
        '<a class="d-btn primary" href="' + e.link + '" target="_blank" rel="noopener">WTT 赛事页 ↗</a>' +
        '<a class="d-btn" href="' + TV.cctvSearch + encodeURIComponent("混团世界杯 中国 集锦") + '" target="_blank" rel="noopener">央视集锦 ↗</a>' +
        '<a class="d-btn" href="https://search.bilibili.com/all?keyword=' + encodeURIComponent("混团世界杯 中国") + '" target="_blank" rel="noopener">B站集锦 ↗</a></div></div>';
    }
    return '<div class="d-top"><div><div class="d-kicker">' + (e.kind === "tournament" ? "TOURNAMENT" : "MATCH CENTER") + "</div>" +
      '<div style="font-size:10px;color:var(--mute);margin-top:3px">' + esc(e.city || "") + "</div></div>" +
      '<button class="d-close" aria-label="关闭">✕</button></div>' +
      '<div class="d-scroll"><div class="d-league"><i class="lg" style="background:' + c + ';box-shadow:0 0 8px ' + c + '"></i>' +
      esc(e.league) + (e.kind === "tournament" ? " · " + SPORTS[e.sport].name : " · " + SPORTS[e.sport].name) + "</div>" +
      head + meta + extra + tournamentBlock(e) + replay + broadcastSection(e) + "</div>";
  }

  function fmtFull(iso) {
    var p = bj(iso);
    return (p.m) + "月" + p.d + "日 " + pad(p.h) + ":" + pad(p.mi);
  }
  function fmtRange(a, b) {
    var x = bj(a), y = bj(b);
    if (x.m === y.m) return x.m + "月" + x.d + "–" + y.d + "日";
    return x.m + "月" + x.d + "日 – " + y.m + "月" + y.d + "日";
  }
  function eventsHtml(list) {
    if (!list || !list.length) return '<div class="d-note">暂无关键事件数据</div>';
    return '<div class="ev-list">' + list.slice(0, 18).map(function (k) {
      return '<div class="ev' + (k.goal ? " goal" : "") + '"><b>' + esc(k.clock) + "</b><span>" + esc(k.text) + "</span></div>";
    }).join("") + "</div>";
  }

  /* ---------------- render: ticker ---------------- */
  function renderTicker() {
    var pool = visibleEvents().filter(function (e) {
      if (e.kind === "tournament") return false;
      return true;
    }).slice(0, 24);
    var items = pool.map(function (e) {
      var c = SPORTS[e.sport].color;
      var score = e.state === "post" || e.state === "in" ? (e.hs || 0) + "-" + (e.as || 0) : hhmm(e.start);
      return '<span class="tk"><i style="--c:' + c + '"></i>' + esc(e.league) + " <b>" + esc(e.home) + "</b> " +
        "<em>" + score + "</em> <b>" + esc(e.away) + "</b> <u>" + esc(e.city || "") + "</u></span>";
    });
    var html = items.join("");
    $("tickerTrack").innerHTML = html + html;
  }

  /* ---------------- render all ---------------- */
  function syncTabs() {
    document.querySelectorAll("#tabs button[data-tab]").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-tab") === tab);
    });
  }

  /* 服务健康监测：本地服务挂掉时页面会静默变离线，这里明确提示 */
  var netFail = 0;
  var netBarEl = null;

  function showNetBar() {
    if (netBarEl) return;
    netBarEl = document.createElement("div");
    netBarEl.id = "netBar";
    netBarEl.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:64px;z-index:220;" +
      "padding:9px 16px;border-radius:999px;font-size:12px;color:#ffd9a0;" +
      "background:rgba(48,28,10,.94);border:1px solid rgba(255,181,71,.5);box-shadow:0 12px 30px rgba(0,0,0,.5);" +
      "display:flex;gap:12px;align-items:center;white-space:nowrap;max-width:92vw";
    netBarEl.innerHTML = '<span>本地服务已断开，实时数据停止更新</span>' +
      '<a href="/index.html" style="color:#7ce7ff;text-decoration:none">重试 ↻</a>' +
      '<span style="opacity:.7">（仍失败请双击 启动.cmd）</span>';
    document.body.appendChild(netBarEl);
  }

  function hideNetBar() {
    if (netBarEl && netBarEl.parentNode) netBarEl.parentNode.removeChild(netBarEl);
    netBarEl = null;
  }

  function startHealthWatch() {
    function ping() {
      fetch("/index.html?ping=" + Date.now(), { method: "GET", cache: "no-store" })
        .then(function (r) {
          if (r.ok) { netFail = 0; hideNetBar(); } else { throw new Error("bad"); }
        })
        .catch(function () {
          netFail++;
          if (netFail >= 2) showNetBar();
        });
    }
    setTimeout(ping, 4000);
    setInterval(ping, 20000);
  }

  function latestResultDay() {
    var best = null;
    events.forEach(function (e) {
      if (e.kind === "tournament" || e.state !== "post") return;
      var k = ymdKey(sportsDayOf(e.start));
      if (!best || k > best) best = k;
    });
    return best;
  }

  function jumpToLatestResults() {
    var k = latestResultDay();
    if (!k) return;
    var cur = ymdKey(viewDate);
    var has = events.some(function (e) {
      return e.state === "post" && ymdKey(sportsDayOf(e.start)) === cur;
    });
    if (has) return;
    var p = k.split("-");
    viewDate = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    calStart = null;
  }

  function renderAll() {
    syncTabs();
    newsTopic = filter === "all" ? "all" : filter;
    if (tab === "news") setTimeout(function () { refreshHot(false); }, 60);
    var list = visibleEvents();
    renderTop();
    renderStats(list);
    renderFocus(list);
    if (tab === "news") renderNews(); else renderList(list);
    renderTicker();
    renderCal();
    Globe.setMarkers(markersFor(list));
  }

  /* ---------------- tooltip ---------------- */
  function tooltipFor(id) {
    if (id.indexOf("city:") === 0) {
      var c = currentClusters.filter(function (x) { return x.id === id; })[0];
      if (!c) return "";
      var sports = {};
      c.events.forEach(function (e) { sports[e.sport] = 1; });
      var names = Object.keys(sports).map(function (s) { return SPORTS[s] ? SPORTS[s].name : s; }).join(" / ");
      var picks = c.events.slice(0, 2).map(function (e) {
        var sc = e.state === "post" || e.state === "in" ? (e.hs || 0) + "-" + (e.as || 0) : hhmm(e.start);
        return '<div class="tt-m">' + esc(e.home) + " <em>" + sc + "</em> " + esc(e.away) + "</div>";
      }).join("");
      return '<div class="tt-l" style="color:' + c.color + '">' + names.toUpperCase() + " · " + c.count + " 场</div>" +
        '<div class="tt-t">' + esc(c.city) + "</div>" + picks +
        (c.count > 2 ? '<div class="tt-m">点击查看全部 ' + c.count + " 场 →</div>" : "");
    }
    var e = events.filter(function (x) { return x.id === id; })[0];
    if (!e) return "";
    var col = SPORTS[e.sport] ? SPORTS[e.sport].color : "#4fd8ff";
    var status = e.state === "in" ? "LIVE " + (e.detail || "") : e.state === "post" ? "完场" : hhmm(e.start) + " 开赛";
    return '<div class="tt-l" style="color:' + col + '">' + SPORTS[e.sport].name.toUpperCase() + " · " + esc(e.league) + "</div>" +
      '<div class="tt-t">' + esc(e.home) + (e.away ? " vs " + esc(e.away) : "") + "</div>" +
      '<div class="tt-m">' + status + " · " + esc(e.city || "") + "</div>";
  }

  /* ---------------- misc ui ---------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (m) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m];
    });
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  function shiftDay(n) {
    var d = new Date(viewDate.getTime());
    d.setUTCDate(d.getUTCDate() + n);
    var diff = Math.round((d.getTime() - todaySportsDay().getTime()) / 86400000);
    if (diff < -4 || diff > 1) { toast("本地数据覆盖前后 4 天"); return; }
    viewDate = d;
    closeDetail();
    renderAll();
  }

  function restructure() {
    var left = document.querySelector(".panel-left");
    var right = document.querySelector(".panel-right");
    var filters = $("filters"), tabs = $("tabs"), list = $("list");
    var foot = document.querySelector(".p-foot");
    var detail = $("detail");

    document.querySelector(".date-nav").style.display = "none";

    var lt = $("listTitle");
    if (lt && lt.parentNode) lt.parentNode.removeChild(lt);
    var head = left.querySelector(".p-head");
    if (head) head.innerHTML = '<span class="p-kicker" id="listKicker">SCHEDULE · 赛事</span><h2 id="listHead">赛事列表</h2>' +
      '<button class="tiny-btn" id="refreshMini" title="同步最新比分">同步</button>';

    var holder = document.createElement("div");
    holder.className = "left-filter";
    if (filters) holder.appendChild(filters);
    holder.appendChild(tabs);
    left.appendChild(holder);
    left.appendChild(list);

    // stats into the head, as a compact line
    var stats = $("statsRow");
    var hud = document.createElement("div");
    hud.className = "stage-hud";
    ["tv-block", "view-block", "legend"].forEach(function (cls) {
      var n = document.querySelector("." + cls);
      if (n && n.parentNode) hud.appendChild(n);
    });
    if (stats) {
      stats.className = "stats-line";
      var headEl = left.querySelector(".p-head");
      if (headEl) headEl.appendChild(stats);
    }
    if (hud.children.length) document.body.appendChild(hud);
    if (foot) left.appendChild(foot);

    if (lt) { lt.className = "list-title"; head.appendChild(lt); }

    var fl = $("focusList");
    if (fl) fl.parentNode.removeChild(fl);

    if (detail && right) {
      right.innerHTML = "";
      right.appendChild(detail);
      detail.classList.add("docked");
      detail.classList.remove("open");
      detail.setAttribute("aria-hidden", "false");
      detail.innerHTML = '<div class="d-empty"><b>从左侧选一场比赛</b><span>比分、关键事件、高清大图、集锦视频与点评会显示在这里，并在球上定位。</span></div>';
    }
  }

  /* ---------------- 顶部块状日历 ---------------- */
  var calStart = null;

  function calAnchorDate() {
    if (calStart) return calStart;
    var d = new Date(viewDate.getTime());
    var day = (d.getDay() + 6) % 7;      // Monday = 0
    d.setDate(d.getDate() - day);
    calStart = d;
    return calStart;
  }

  function sportDotCounts() {
    var map = {};
    events.forEach(function (e) {
      if (e.kind === "tournament") return;
      if (filter !== "all" && e.sport !== filter) return;
      var k = ymdKey(sportsDayOf(e.start));
      var m = map[k] || (map[k] = { football: 0, tabletennis: 0, badminton: 0 });
      if (m[e.sport] !== undefined) m[e.sport]++;
    });
    return map;
  }

  function renderCal() {
    var grid = $("calGrid");
    if (!grid) return;
    var start = calAnchorDate();
    var counts = sportDotCounts();
    var todayKey = localKey(new Date());
    var selKey = ymdKey(viewDate);
    var cells = [];
    var names = ["一", "二", "三", "四", "五", "六", "日"];
    for (var i = 0; i < 7; i++) {
      var d = new Date(start.getTime());
      d.setDate(d.getDate() + i);
      var k = localKey(d);
      var c = counts[k] || { football: 0, tabletennis: 0, badminton: 0 };
      var total = c.football + c.tabletennis + c.badminton;
      var cls = "cal-cell";
      if (k === todayKey) cls += " today";
      if (k === selKey) cls += " sel";
      if (!total) cls += " void";
      cells.push('<button class="' + cls + '" data-ts="' + d.getTime() + '">' +
        '<span class="cc-w">' + names[i] + "</span>" +
        '<span class="cc-d">' + d.getDate() + "</span>" +
        '<span class="cc-dots">' +
          (c.football ? '<i style="background:#4fd8ff"></i>' : "") +
          (c.tabletennis ? '<i style="background:#ffb547"></i>' : "") +
          (c.badminton ? '<i style="background:#ff6ea9"></i>' : "") +
        "</span>" +
        (total ? '<span class="cc-n">' + total + "</span>" : "") +
        "</button>");
    }
    var a = bj(start), b = bj(new Date(start.getTime() + 6 * 86400000));
    grid.innerHTML = '<span class="cal-month">' + a.m + "月" + a.d + "日 – " + b.m + "月" + b.d + "日</span>" +
      cells.join("");
    grid.querySelectorAll("[data-ts]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var n = new Date(Number(btn.getAttribute("data-ts")));
        viewDate = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
        if (tab === "news") tab = "upcoming";
        renderAll();
      });
    });
    var td = $("calToday");
    if (td) td.addEventListener("click", function () {
      var n = new Date();
      viewDate = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
      calStart = null;
      if (tab === "news") tab = "upcoming";
      renderAll();
    });
  }


  function bind() {
    $("prevDay").addEventListener("click", function () { shiftDay(-1); });
    $("calPrev").addEventListener("click", function () {
      calStart.setDate(calStart.getDate() - 7); renderCal();
    });
    $("calNext").addEventListener("click", function () {
      calStart.setDate(calStart.getDate() + 7); renderCal();
    });
    $("nextDay").addEventListener("click", function () { shiftDay(1); });
    $("refreshBtn").addEventListener("click", function () { refresh(false); });
    $("refreshMini").addEventListener("click", function () { refresh(false); });

    document.querySelectorAll("#filters button").forEach(function (b) {
      if (!b.getAttribute("data-sport")) return;
      b.addEventListener("click", function () {
        document.querySelectorAll("#filters button[data-sport]").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        filter = b.getAttribute("data-sport");
        closeDetail();
        renderAll();
      });
    });

    var listEl = $("list");
    if (listEl) {
      listEl.addEventListener("click", function (ev) {
        var b = ev.target.closest ? ev.target.closest("[data-ev]") : null;
        if (b) selectEvent(b.getAttribute("data-ev"), true);
      });
    }

    var chinaChipEl = $("chinaChip");
    if (chinaChipEl) {
      chinaChipEl.addEventListener("click", function () {
        if (!chinaOnly) { chinaOnly = true; chinaRegion = false; chinaChipEl.textContent = "中国军团"; }
        else if (!chinaRegion) { chinaRegion = true; chinaChipEl.textContent = "中国＋港台"; }
        else { chinaOnly = false; chinaRegion = false; chinaChipEl.textContent = "中国军团"; }
        chinaChipEl.classList.toggle("on", chinaOnly);
        closeDetail();
        renderAll();
      });
    }

    var vClose = $("vclose");
    if (vClose) vClose.addEventListener("click", closeVideo);
    var vModal = $("vmodal");
    if (vModal) vModal.addEventListener("click", function (e) { if (e.target === vModal) closeVideo(); });
    document.addEventListener("click", function (e) {
      if (!spotEv) return;
      if (Date.now() - spotOpenAt < 450) return;
      if (e.target.closest("#spot") || e.target.closest("canvas")) return;
      spotClose();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeVideo();
    });
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("#tabs button").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        tab = b.getAttribute("data-tab");
        if (tab === "results") { /* 赛果按选中日往前取 3 天，不移动日历 */ }
        closeDetail();
        renderAll();
      });
    });
    document.querySelectorAll("#viewGrid button").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("#viewGrid button").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        Globe.setView(b.getAttribute("data-view"));
      });
    });
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeDetail();
      if (e.key === "r" || e.key === "R") refresh(false);
      if (e.key === "1") document.querySelector('#filters [data-sport="all"]').click();
      if (e.key === "2") document.querySelector('#filters [data-sport="football"]').click();
      if (e.key === "3") document.querySelector('#filters [data-sport="tabletennis"]').click();
      if (e.key === "4") document.querySelector('#filters [data-sport="badminton"]').click();
      if (e.key === "ArrowLeft") shiftDay(-1);
      if (e.key === "ArrowRight") shiftDay(1);
    });
  }

  /* ---------------- boot ---------------- */
  /* ---------------- 中文体育情报流：战报 / 点评 / 集锦 ---------------- */
  var NEWS_URL = "https://temp.163.com/special/00804KVA/cm_sports.js";
  var news = [];
  var newsTopic = "all";
  var newsBusy = false;
  var newsError = "";
  var NEWS_TOPICS = [
    ["tt", "国乒"],
    ["bd", "羽毛球"],
    ["cn", "中国队"],
    ["all", "全部"]
  ];

  function proxyFor(u, ttl) {
    return "/proxy?url=" + encodeURIComponent(u) + "&ttl=" + (ttl || 60);
  }

  function newsSport(it) {
    var s = it.title + " " + it.digest + " " + (it.keys || []).join(" ");
    if (/乒乓|国乒|混团|WTT|孙颖莎|王楚钦|樊振东|林诗栋|蒯曼|马龙|王曼昱|张本/.test(s)) return "tabletennis";
    if (/羽毛球|羽联|BWF|石宇奇|陈雨菲|雅思|凡尘|李诗沣|梁伟铿/.test(s)) return "badminton";
    return "football";
  }

  function newsAnchorSport(it) {
    return newsSport(it);
  }

  function anchorOfSport(sp) {
    if (sp === "tabletennis") return [TT_EVENT.lat, TT_EVENT.lon];
    if (sp === "badminton") return [30.2741, 120.1551];
    if (sp === "football") {
      var e = events.filter(function (x) { return x.sport === "football" && isChinaEvent(x); })[0] ||
        events.filter(function (x) { return x.sport === "football"; })[0];
      if (e) return [e.lat, e.lon];
      return [39.9042, 116.4074];
    }
    return [39.9042, 116.4074];
  }

  function newsMatches(it) {
    var s = it.title + " " + it.digest + " " + (it.keys || []).join(" ");
    if (filter !== "all" && newsSport(it) !== filter) return false;
    if (chinaOnly && !/中国|国乒|国足|国青|国少|中超|亚冠|国羽/.test(s)) return false;
    if (newsTopic !== "all" && newsSport(it) !== newsTopic) return false;
    return true;
  }
  function clipQuery(it) {
    var s = (it.title || "").replace(/[【】\[\]（）()「」《》|｜:：,，。.!！?？、·\-—]/g, " ").replace(/\s+/g, " ").trim();
    return s.split(" ").slice(0, 5).join(" ");
  }

  function newsTime(t) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/.exec(t || "");
    if (!m) return "";
    var pad = function (n) { return n.length < 2 ? "0" + n : n; };
    return pad(m[4]) + ":" + m[5];
  }

  function newsCard(it) {
    var enc = encodeURIComponent(clipQuery(it));
    return '<article class="news-item">' +
      '<a class="n-title" href="' + esc(it.url) + '" target="_blank" rel="noreferrer">' + esc(it.title) + "</a>" +
      (it.digest ? '<p class="n-digest">' + esc(it.digest) + "</p>" : "") +
      '<div class="n-meta">' +
        (it.src ? '<span class="n-src">' + esc(it.src) + "</span>" : "") +
        (it.time ? "<span>" + esc(newsTime(it.time)) + "</span>" : "") +
        '<button class="n-act n-play" data-nplay="' + enc + '">集锦 ▶</button>' +
        '<a class="n-act" href="https://www.yangshipin.cn/search?query=' + enc + '" target="_blank" rel="noreferrer">央视频</a>' +
        '<a class="n-act" href="https://search.cctv.com/search.php?qtext=' + enc + '&type=video" target="_blank" rel="noreferrer">央视搜索</a>' +
      "</div></article>";
  }

  function bindNewsPlays(root) {
    root.querySelectorAll("[data-nplay]").forEach(function (b) {
      b.addEventListener("click", function (ev) {
        ev.stopPropagation();
        var q = decodeURIComponent(b.getAttribute("data-nplay"));
        spotNewsQuery(q, b.closest(".news-item") ? b.closest(".news-item").querySelector(".n-title").textContent : q);
      });
    });
  }

  function spotNewsQuery(q, title) {
    spotOpenAt = Date.now();
    var sp = filter === "all" ? "football" : filter;
    var a = anchorOfSport(sp);
    spotClose(true);
    spotEv = { lat: a[0], lon: a[1], home: title || q, away: "", sport: sp };
    $("spotCard").innerHTML = '<div class="s-head"><span class="s-dot" style="background:' +
      (SPORTS[sp] ? SPORTS[sp].color : "#4fd8ff") + '"></span><b>找这场比赛的视频</b>' +
      '<button class="s-x" id="spotClose">×</button></div>' +
      '<div class="s-vtitle">' + esc(title || q) + "</div>" +
      '<div class="s-load" id="sfind">正在 B 站按标题搜集锦…</div>';
    $("spot").classList.add("show");
    $("spot").setAttribute("aria-hidden", "false");
    var x = $("spotClose");
    if (x) x.addEventListener("click", spotClose);
    Globe.flyTo(a[0], a[1], Math.max(1.5, Globe.getState().zoom));
    spotLoop();
    fetchVideos(q).then(function (list) {
      var vids = (list || []).slice().sort(function (m, n) { return n.play - m.play; }).slice(0, 3);
      var box = $("sfind");
      if (!box) return;
      if (!vids.length) {
        box.innerHTML = '<a class="s-btn" href="https://search.bilibili.com/all?keyword=' + encodeURIComponent(q) +
          '" target="_blank" rel="noreferrer">B站搜「' + esc(q.slice(0, 16)) + '」 ↗</a>';
        return;
      }
      box.outerHTML = '<div class="s-video"><iframe src="//player.bilibili.com/player.html?bvid=' +
        encodeURIComponent(vids[0].bvid) + '&autoplay=1&high_quality=1&danmaku=0" allowfullscreen scrolling="no" frameborder="0"></iframe></div>' +
        '<div class="s-vtitle">' + esc(vids[0].title) + "</div>" +
        '<div class="s-vlist">' + vids.map(function (v, i) {
          return '<button class="s-vrow' + (i === 0 ? " on" : "") + '" data-bv="' + v.bvid + '" data-bt="' + esc(v.title) + '">' +
            esc(v.title) + "<em>B站 · " + (v.play >= 10000 ? (v.play / 10000).toFixed(1) + "万" : v.play) + "</em></button>";
        }).join("") + "</div>";
      var stage = $("spotCard");
      stage.querySelectorAll("[data-bv]").forEach(function (b) {
        b.addEventListener("click", function () { spotPlay(b.getAttribute("data-bv"), b.getAttribute("data-bt")); });
      });
    }).catch(function () {
      var box = $("sfind");
      if (box) box.textContent = "视频源暂时不可用";
    });
  }

  function spotFromNews(it) {
    spotNewsQuery(clipQuery(it), it.title);
  }

  function renderNews() {
    var box = $("list");
    $("listTitle").textContent = chinaOnly ? "中国军团 · 战报" : "战报 · 点评";
    newsTopic = filter === "all" ? "all" : filter;
    var items = news.filter(newsMatches);
    var body;
    if (!items.length) {
      body = '<div class="list-empty"><b>' + (news.length ? "这个项目暂时没有新战报" : "正在获取中文体育情报…") + "</b>" +
        (newsError ? "<br>情报源暂时不可用：" + esc(newsError) : "<br>覆盖央媒与主流体育媒体的战报、点评与集锦") + "</div>";
    } else {
      body = items.slice(0, 40).map(newsCard).join("");
    }
    var empty = (filter !== "all" || chinaOnly) ?
      '<div class="ctx-tip">已按「' + (chinaOnly ? "中国军团" : "") + (chinaOnly && filter !== "all" ? " · " : "") +
      (filter === "all" ? "" : SPORTS[filter].name) + '」筛选战报 · 共 ' + items.length + " 条</div>" : "";
    box.innerHTML = hotStrip() + '<div class="video-strip" id="newsStrip"></div>' + empty + body;
    bindHot();
    bindNewsPlays(box);
    var strip = $("newsStrip");
    if (strip) {
      var kw = filter === "tabletennis" ? "混团世界杯 集锦" : filter === "badminton" ? "羽毛球 集锦" : "中国队 集锦";
      var key = filter === "all" ? "all" : filter;
      var cached = videoCache[key];
      strip.innerHTML = '<div class="v-head"><span>精彩集锦 · 哔哩哔哩</span><em>HIGHLIGHTS</em></div><div class="v-row" id="vrow"></div>';
      var row = $("vrow");
      if (cached && cached.length) {
        row.innerHTML = cached.map(videoCard).join("");
        bindVideoCards(row);
      } else {
        row.innerHTML = '<div class="v-load">正在抓取「' + esc(kw) + '」的高清集锦…</div>';
        fetchVideos(kw).then(function (list) {
          videoCache[key] = list;
          renderNews();
          if (tab === "news") renderStats([]);
        }).catch(function () {
          row.innerHTML = '<div class="v-load">集锦源暂时不可用</div>';
        });
      }
    }
  }
  function refreshNews() {
    if (newsBusy) return;
    newsBusy = true;
    fetch(proxyFor(NEWS_URL, 45)).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.arrayBuffer();
    }).then(function (buf) {
      var txt;
      try { txt = new TextDecoder("gbk").decode(buf); }
      catch (e) { txt = new TextDecoder("utf-8").decode(buf); }
      var a = txt.indexOf("[");
      var b = txt.lastIndexOf("]");
      if (a < 0 || b <= a) throw new Error("情报源格式变化");
      var arr = JSON.parse(txt.slice(a, b + 1));
      news = arr.map(function (x) {
        return {
          title: String(x.title || ""),
          digest: String(x.digest || "").replace(/<[^>]+>/g, "").slice(0, 120),
          url: x.docurl || x.tlink || "",
          src: x.source || "",
          time: x.time || "",
          keys: (x.keywords || []).map(function (k) { return k.keyname; })
        };
      }).filter(function (x) { return x.title && x.url; });
      newsError = "";
      if (tab === "news") renderNews();
    })["catch"](function (e) {
      newsError = String(e && e.message ? e.message : e);
      if (tab === "news") renderNews();
    })["finally"](function () {
      newsBusy = false;
    });
  }

  /* ---------------- 集锦视频：B 站搜索（跨域走本地代理） ---------------- */
  var videoCache = {};

  function decodeJsString(s) {
    try { return JSON.parse('"' + s + '"'); }
    catch (e) { return s; }
  }

  function fetchVideos(keyword, order) {
    var ck = keyword + "|" + (order || "");
    if (videoCache[ck]) return Promise.resolve(videoCache[ck]);
    var url = "https://search.bilibili.com/all?keyword=" + encodeURIComponent(keyword) + (order ? "&order=" + order : "");
    return fetch(proxyFor(url, 300)).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.text();
    }).then(function (txt) {
      var out = [];
      var parts = txt.split('bvid:"');
      for (var i = 1; i < parts.length && out.length < 8; i++) {
        var chunk = parts[i];
        var bvid = chunk.slice(0, 12);
        if (!/^BV[0-9A-Za-z]{10}$/.test(bvid)) continue;
        var tm = /title:"((?:[^"\\]|\\.)*)"/.exec(chunk);
        var pm = /pic:"((?:[^"\\]|\\.)*)"/.exec(chunk);
        var lm = /play:(\d+)/.exec(chunk);
        if (!tm) continue;
        var title = decodeJsString(tm[1]).replace(/<[^>]+>/g, "");
        var pic = pm ? decodeJsString(pm[1]).replace(/\\\//g, "/") : "";
        if (pic.indexOf("//") === 0) pic = "https:" + pic;
        out.push({ bvid: bvid, title: title, pic: pic, play: lm ? parseInt(lm[1], 10) : 0 });
      }
      videoCache[keyword] = out;
      return out;
    })["catch"](function () { return []; });
  }

  function videoCard(v) {
    var n = v.play >= 10000 ? (v.play / 10000).toFixed(1) + "万" : String(v.play);
    return '<button class="v-card" data-bvid="' + v.bvid + '" data-title="' + esc(v.title) + '">' +
      '<span class="v-thumb">' + (v.pic ? '<img loading="lazy" referrerpolicy="no-referrer" src="' + esc(v.pic) + '" alt="" onerror="this.style.display=\'none\'">' : "") + '<i class="v-play"></i></span>' +
      '<span class="v-name">' + esc(v.title) + "</span>" +
      '<span class="v-meta">B站 · ' + n + " 播放</span></button>";
  }

  function bindVideoCards(root) {
    root.querySelectorAll(".v-card").forEach(function (b) {
      b.addEventListener("click", function () {
        spotMedia({
          lat: anchorOfSport(filter === "all" ? "football" : filter)[0],
          lon: anchorOfSport(filter === "all" ? "football" : filter)[1],
          kicker: "精彩集锦 · B站",
          bvid: b.getAttribute("data-bvid"),
          title: b.getAttribute("data-title")
        });
      });
    });
  }

  function openVideo(bvid, title) {
    spotMedia({
      lat: anchorOfSport(filter === "all" ? "football" : filter)[0],
      lon: anchorOfSport(filter === "all" ? "football" : filter)[1],
      kicker: "精彩集锦 · B站", bvid: bvid, title: title
    });
  }
  function openVideo(bvid, title) {
    var m = $("vmodal");
    if (!m) return;
    $("vframe").innerHTML = '<iframe src="//player.bilibili.com/player.html?bvid=' + encodeURIComponent(bvid) +
      '&autoplay=1&high_quality=1" allowfullscreen scrolling="no" frameborder="0"></iframe>';
    $("vtitle").textContent = title || "";
    m.classList.add("show");
    m.setAttribute("aria-hidden", "false");
  }

  function closeVideo() {
    var m = $("vmodal");
    if (!m) return;
    m.classList.remove("show");
    m.setAttribute("aria-hidden", "true");
    $("vframe").innerHTML = "";
  }


  /* ================================================================
     羽毛球：Flashscore 公开 feed（无需 key，带 x-fsign 头即可）
     ================================================================ */
  var BADM = { day: [0, 1, 2, -1, -2, -3, -4], busy: false, geo: {} };

  var BADM_CITY = {
    guwahati: [26.1445, 91.7362], hangzhou: [30.2741, 120.1551], chengdu: [30.5728, 104.0668],
    shenzhen: [22.5431, 114.0579], xiamen: [24.4798, 118.0894], fuzhou: [26.0745, 119.2965],
    changzhou: [31.8107, 119.9741], nanchang: [28.682, 115.8582], qingdao: [36.0671, 120.3826],
    shanghai: [31.2304, 121.4737], beijing: [39.9042, 116.4074], macau: [22.1987, 113.5439],
    hyderabad: [17.385, 78.4867], lucknow: [26.8467, 80.9462], odisha: [20.2961, 85.8245],
    "new delhi": [28.6139, 77.209], delhi: [28.6139, 77.209], mumbai: [19.076, 72.8777],
    bangalore: [12.9716, 77.5946], chennai: [13.0827, 80.2707], kuala: [3.139, 101.6869],
    jakarta: [-6.2088, 106.8456], bangkok: [13.7563, 100.5018], manila: [14.5995, 120.9842],
    singapore: [1.3521, 103.8198], tokyo: [35.6762, 139.6503], osaka: [34.6937, 135.5023],
    seoul: [37.5665, 126.978], busan: [35.1796, 129.0756], taipei: [25.033, 121.5654],
    copenhagen: [55.6761, 12.5683], paris: [48.8566, 2.3522], london: [51.5074, -0.1278],
    birmingham: [52.4862, -1.8904], basel: [47.5596, 7.5886], berlin: [52.52, 13.405],
    madrid: [40.4168, -3.7038], barcelona: [41.3874, 2.1686], milan: [45.4642, 9.19],
    rome: [41.9028, 12.4964], amsterdam: [52.3676, 4.9041], doel: [51.3, 4.3],
    "kuala lumpur": [3.139, 101.6869], hanoi: [21.0278, 105.8342], "ho chi minh": [10.8231, 106.6297],
    dubai: [25.2048, 55.2708], doha: [25.2854, 51.531], riyadh: [24.7136, 46.6753],
    toronto: [43.6532, -79.3832], "los angeles": [34.0522, -118.2437], "new york": [40.7128, -74.006],
    houston: [29.7604, -95.3698], "sao paulo": [-23.5505, -46.6333], "rio de janeiro": [-22.9068, -43.1729]
  };

  function badmGeo(leagueFull) {
    var key = String(leagueFull || "");
    var city = "", country = "";
    var m = key.match(/:\s*(.+?)\s*\(([^)]+)\)\s*$/);
    var name = m ? m[1] : key;
    if (m) country = m[2].replace(/\s+Open$/i, "");
    var lc = name.toLowerCase();
    var hit = null;
    Object.keys(BADM_CITY).forEach(function (c) {
      if (hit) return;
      if (lc.indexOf(c) >= 0) hit = c;
    });
    if (hit) {
      city = hit.replace(/\b\w/g, function (x) { return x.toUpperCase(); });
      return {
        city: city, country: country, venue: name,
        lat: BADM_CITY[hit][0], lon: BADM_CITY[hit][1], how: "city"
      };
    }
    if (country && window.GEO && GEO.countries && GEO.countries[country.toLowerCase()]) {
      var cc = GEO.countries[country.toLowerCase()];
      return { city: country, country: country, venue: name, lat: cc[0], lon: cc[1], how: "country" };
    }
    return { city: country || name, country: country, venue: name, lat: 20, lon: 30, how: "none" };
  }

  function badmLeagueShort(leagueFull) {
    var t = String(leagueFull || "");
    t = t.replace(/^BWF WORLD TOUR - (MIXED DOUBLES|DOUBLES|SINGLES)?\s*(MEN|WOMEN|MIXED)?\s*:\s*/i, "BWF·");
    t = t.replace(/^BWF[- ]?(MIXED DOUBLES)\s*:\s*/i, "BWF·");
    t = t.replace(/^BWF[- ]?(DOUBLES |SINGLES )?(MEN|WOMEN|MIX(?:ED)?)\s*:\s*/i, "BWF·");
    t = t.replace(/^BWF WORLD TOUR - (MEN|WOMEN|MIX(?:ED)?):\s*/i, "BWF·");
    t = t.replace(/^BWF WORLD TOUR - /i, "BWF·");
    t = t.replace(/^BWF (JUNIOR|SENIOR)\s*/i, "BWF ");
    t = t.replace(/^WORLD:\s*/i, "");
    t = t.replace(/\s*\([^)]*\)\s*$/, "");
    if (t.length > 34) t = t.slice(0, 33) + "…";
    return t || "羽毛球";
  }

  function flParse(txt) {
    var out = [], league = "", cur = null;
    txt.split("~").forEach(function (rec) {
      rec = String(rec).replace(/^\s+/, "").replace(/\s+$/, "");
      if (!rec) return;
      if (rec.indexOf("ZA÷") === 0) {
        var z = rec.split("¬")[0];
        league = z.slice(3);
        return;
      }
      if (rec.indexOf("AA÷") === 0) {
        cur = { _league: league };
        rec.split("¬").forEach(function (pair) {
          var i = pair.indexOf("÷");
          if (i > 0) cur[pair.slice(0, i)] = pair.slice(i + 1);
        });
        out.push(cur);
      }
    });
    return out;
  }

  function normalizeBadm(o) {
    if (!o.AA || !o.AE || !o.AF) return null;
    var st = Number(o.AB || 0);
    var state = st === 3 ? "post" : (st === 2 ? "in" : "pre");
    var pts = [];
    [["BA", "BB"], ["BC", "BD"], ["BE", "BF"]].forEach(function (k) {
      if (o[k[0]] !== undefined && o[k[1]] !== undefined) pts.push(o[k[0]] + "-" + o[k[1]]);
    });
    var loc = badmGeo(o._league);
    var start = o.AD ? new Date(Number(o.AD) * 1000).toISOString() : "";
    if (!start) return null;
    return {
      id: "fs-" + o.AA,
      sport: "badminton",
      league: badmLeagueShort(o._league),
      leagueFull: o._league || "",
      country: loc.country,
      home: o.AE, away: o.AF,
      hs: o.AG || 0, as: o.AH || 0,
      state: state,
      detail: state === "pre" ? "未开赛" : (pts.length ? pts.join(" / ") : (st === 3 ? "完场" : "进行中")),
      start: start,
      venue: loc.venue, city: loc.city,
      lat: loc.lat, lon: loc.lon, geo: loc.how,
      points: pts,
      link: "https://www.flashscore.com/match/" + o.AA + "/#/match-summary",
      flId: o.AA
    };
  }

  function badmUrl(off) {
    var u = "https://www.flashscore.com/x/feed/f_21_" + off + "_4_en_1";
    return "/proxy?ttl=120&fs=1&url=" + encodeURIComponent(u);
  }

  function refreshBadm() {
    if (BADM.busy) return;
    BADM.busy = true;
    var jobs = BADM.day.map(function (off) {
      return fetch(badmUrl(off), { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then(function (t) {
          return flParse(t).map(normalizeBadm).filter(Boolean);
        })
        .catch(function () { return []; });
    });
    Promise.all(jobs).then(function (groups) {
      var fresh = [];
      groups.forEach(function (g) { fresh = fresh.concat(g); });
      if (fresh.length) {
        mergeEvents(fresh);
        renderAll();
        if ($("sourceNote")) {
          $("sourceNote").textContent = "数据源 ESPN · WTT · Flashscore";
        }
      }
      BADM.busy = false;
    }).catch(function () { BADM.busy = false; });
  }

  /* ================================================================
     地球锚点弹层：点击地球上的点 → 就地弹出战报 / 回放 / 转播
     ================================================================ */
  var spotEv = null, spotRaf = 0, spotVid = [], spotKey = "", spotOpenAt = 0;

  function spotHtml(e, opt) {
    opt = opt || {};
    var sp = SPORTS[e.sport] || SPORTS.football;
    var d = bj(e.start);
    var scoreTxt = (e.state === "pre") ? "VS" : ((e.hs != null && e.hs !== "" ? e.hs : "-") + " : " + (e.as != null && e.as !== "" ? e.as : "-"));
    var tv = tvChannels(e).slice(0, 3);
    return '<div class="s-head">' +
        '<span class="s-dot" style="background:' + sp.color + '"></span>' +
        "<b>" + esc(sp.name) + " · " + esc(e.league) + "</b>" +
        '<em>' + relDayOf(e.start) + " " + pad(d.h) + ":" + pad(d.mi) + "</em>" +
        '<button class="s-x" id="spotClose" aria-label="关闭">×</button>' +
      "</div>" +
      '<div class="s-match">' +
        "<div class=\"s-team\">" + esc(e.home) + "</div>" +
        '<div class="s-score' + (e.state === "post" ? " done" : e.state === "pre" ? " vs" : "") + '">' + esc(scoreTxt) + "</div>" +
        "<div class=\"s-team away\">" + esc(e.away) + "</div>" +
      "</div>" +
      (e.detail && e.state !== "pre" ? '<div class="s-detail">' + esc(e.detail) + "</div>" : "") +
      (e.city ? '<div class="s-venue">' + esc(e.venue || "") + (e.city ? " · " + esc(e.city) : "") + "</div>" : "") +
      '<div class="s-stage" id="spotStage"><div class="s-load">正在找这场比赛的集锦…</div></div>' +
      '<div class="s-actions">' +
        (e.link ? '<a class="s-btn" href="' + esc(e.link) + '" target="_blank" rel="noreferrer">数据源 ↗</a>' : "") +
        '<button class="s-btn" id="spotDetail">完整详情</button>' +
        (tv.length ? '<span class="s-tv">转播：' + tv.map(esc).join(" · ") + "</span>" : "") +
      "</div>";
  }

  function spotBind(e) {
    var x = $("spotClose");
    if (x) x.addEventListener("click", spotClose);
    var det = $("spotDetail");
    if (det) det.addEventListener("click", function () { spotClose(); selectEvent(e.id, false); });
    var stage = $("spotStage");
    if (stage) {
      stage.addEventListener("click", function (ev) {
        var b = ev.target.closest("[data-bv]");
        if (!b) return;
        spotPlay(b.getAttribute("data-bv"), b.getAttribute("data-bt"));
      });
    }
  }

  function spotMedia(o) {
    spotOpenAt = Date.now();
    spotClose(true);
    spotEv = { lat: o.lat, lon: o.lon, home: o.kicker || "", away: "", sport: o.sport || filter === "all" ? "football" : filter };
    var sp = SPORTS[o.sport || (filter === "all" ? "football" : filter)] || SPORTS.football;
    $("spotCard").innerHTML =
      '<div class="s-head"><span class="s-dot" style="background:' + (o.color || sp.color) + '"></span>' +
        "<b>" + esc(o.kicker || "精彩回放") + "</b>" +
        '<button class="s-x" id="spotClose" aria-label="关闭">×</button></div>' +
      '<div class="s-video"><iframe src="//player.bilibili.com/player.html?bvid=' + encodeURIComponent(o.bvid) +
        '&autoplay=1&high_quality=1&danmaku=0" allowfullscreen scrolling="no" frameborder="0"></iframe></div>' +
      '<div class="s-vtitle">' + esc(o.title || "") + "</div>" +
      '<div class="s-actions">' +
        '<a class="s-btn" href="https://www.bilibili.com/video/' + encodeURIComponent(o.bvid) +
          '" target="_blank" rel="noreferrer">在B站打开 ↗</a>' +
        (o.search ? '<a class="s-btn" href="https://search.bilibili.com/all?keyword=' + encodeURIComponent(o.search) +
          '" target="_blank" rel="noreferrer">更多同类 ↗</a>' : "") +
      "</div>";
    $("spot").classList.add("show");
    $("spot").setAttribute("aria-hidden", "false");
    var x = $("spotClose");
    if (x) x.addEventListener("click", spotClose);
    Globe.flyTo(o.lat, o.lon, Math.max(1.5, Globe.getState().zoom));
    spotLoop();
  }

  function spotKeyword(e) {
    if (e.sport === "badminton") return (e.leagueFull || e.league) + " 集锦";
    if (e.sport === "tabletennis") return "混团世界杯 " + (e.home || "") + " " + (e.away || "") + " 集锦";
    return (e.home || "") + " " + (e.away || "") + " 集锦";
  }

  function spotPlay(bvid, title) {
    var stage = $("spotStage");
    if (!stage) return;
    stage.innerHTML = '<div class="s-video"><iframe src="//player.bilibili.com/player.html?bvid=' +
      encodeURIComponent(bvid) + '&autoplay=1&high_quality=1&danmaku=0" allowfullscreen scrolling="no" frameborder="0"></iframe></div>' +
      '<div class="s-vtitle">' + esc(title || "") + '</div>' +
      '<div class="s-vopen"><a class="s-btn" href="https://www.bilibili.com/video/' + encodeURIComponent(bvid) +
        '" target="_blank" rel="noreferrer">在B站打开 ↗</a></div>' +
      '<div class="s-vlist">' + spotVid.map(function (v) {
        return '<button class="s-vrow' + (v.bvid === bvid ? " on" : "") + '" data-bv="' + v.bvid + '" data-bt="' + esc(v.title) + '">' +
          esc(v.title) + "<em>B站 · " + (v.play >= 10000 ? (v.play / 10000).toFixed(1) + "万" : v.play) + "</em></button>";
      }).join("") + "</div>";
  }

  function relevantVideos(list, e) {
    function keyOf(name) {
      if (!name) return "";
      var t = String(name).replace(/U1[79]|U2[01]|\bFC\b|\bSC\b|\bCF\b/gi, " ").trim();
      if (/[\u4e00-\u9fa5]/.test(t)) return t.replace(/[\s\/]/g, "");
      var w = t.split(/[\s\/]+/)[0] || "";
      return w.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
    }
    var kh = keyOf(e.home), ka = keyOf(e.away);
    var hot = /集锦|进球|全场|决赛|半决赛|精彩|回放|混双|男双|女双|单打|高光|highlights|goals/i;
    return (list || []).map(function (v) {
      var t = String(v.title || "").toLowerCase();
      var h = kh.length >= 3 && t.indexOf(kh) >= 0;
      var a = ka.length >= 3 && t.indexOf(ka) >= 0;
      var hv = hot.test(v.title);
      var sc = (h ? 4 : 0) + (a ? 4 : 0) + (hv ? 3 : 0);
      return { v: v, sc: sc, ok: (h && a) || ((h || a) && hv) };
    }).filter(function (x) { return x.ok && x.sc >= 7; })
      .sort(function (a, b) { return (b.sc - a.sc) || (b.v.play - a.v.play); })
      .map(function (x) { return x.v; });
  }

  function spotLoadVideo(e) {
    var key = spotKeyword(e);
    spotKey = key;
    var tries = [key];
    if (e.sport === "badminton") tries.push((e.home || "") + " vs " + (e.away || "") + " 集锦", "羽毛球 决赛 集锦");
    if (e.sport === "tabletennis") tries.push("国乒 集锦");
    if (e.sport === "football") tries.push(e.league + " 集锦");
    function fail() {
      var st = $("spotStage");
      if (!st || spotKey !== key) return;
      st.innerHTML = '<div class="s-load">B站暂时没有这场比赛的集锦，<a href="https://search.bilibili.com/all?keyword=' +
        encodeURIComponent(key) + '" target="_blank" rel="noreferrer">去站内搜</a></div>';
    }
    function step(i) {
      if (i >= tries.length) { fail(); return; }
      fetchVideos(tries[i]).then(function (list) {
        if (spotKey !== key) return;
        var vids = relevantVideos(list, e).slice(0, 5);
        if (!vids.length) { step(i + 1); return; }
        spotVid = vids;
        spotPlay(vids[0].bvid, vids[0].title);
      }).catch(function () { step(i + 1); });
    }
    step(0);
  }

  function spotPlace() {
    if (!spotEv) return;
    var card = $("spotCard"), link = $("spotLink");
    if (!card || !link) return;
    var p = Globe.project(spotEv.lon, spotEv.lat);
    var r = Globe.rect();
    var x = r.left + p[0], y = r.top + p[1];
    var w = 352, h = card.offsetHeight || 380;
    var left = x + 34, top = y - 96;
    if (left + w > window.innerWidth - 16) left = x - w - 34;
    if (left < 16) left = 16;
    top = Math.min(Math.max(top, 78), window.innerHeight - h - 46);
    card.style.left = left + "px";
    card.style.top = top + "px";
    var edgeX = left > x ? left : left + w;
    var edgeY = Math.min(Math.max(y, top + 24), top + h - 24);
    var dx = edgeX - x, dy = edgeY - y;
    var len = Math.sqrt(dx * dx + dy * dy);
    link.style.left = x + "px";
    link.style.top = y + "px";
    link.style.width = len + "px";
    link.style.transform = "rotate(" + Math.atan2(dy, dx) + "rad)";
    $("spot").classList.toggle("behind", p[2] < 0.04);
  }

  function spotLoop() {
    spotPlace();
    spotRaf = requestAnimationFrame(spotLoop);
  }

  function spotOpen(e, opt) {
    if (!e) return;
    spotOpenAt = Date.now();
    spotClose(true);
    spotEv = e;
    $("spotCard").innerHTML = spotHtml(e, opt);
    $("spot").classList.add("show");
    $("spot").setAttribute("aria-hidden", "false");
    spotBind(e);
    Globe.flyTo(e.lat, e.lon, Math.max(1.5, Globe.getState().zoom));
    spotLoop();
    spotLoadVideo(e);
  }

  function openSpot(e) { spotOpen(e); }

  function spotClose(silent) {
    spotEv = null;
    spotKey = "";
    if (spotRaf) { cancelAnimationFrame(spotRaf); spotRaf = 0; }
    var d = $("spot");
    if (d) {
      d.classList.remove("show");
      d.setAttribute("aria-hidden", "true");
      var card = $("spotCard");
      if (card) card.innerHTML = "";
    }
    if (!silent && window.Globe) Globe.setSelected(null);
  }


  /* ---------------- 4.6 三视图：地球 / 全赛程 / 战报 ---------------- */
  var view = "globe";

  function viewRows() {
    var out = events.filter(function (e) {
      if (filter !== "all" && e.sport !== filter) return false;
      if (chinaOnly && !isChinaEvent(e)) return false;
      return true;
    });
    out.sort(function (a, b) { return new Date(a.start) - new Date(b.start); });
    return out;
  }

  function boardRow(e) {
    var c = SPORTS[e.sport] ? SPORTS[e.sport].color : "#4fd8ff";
    var stLive = e.state === "in" ? (/second|half|ht/i.test(e.detail || "") ? "进行中" : (e.detail || "进行中")) : "";
    var st = e.state === "in" ? stLive
      : e.state === "post" ? "完场"
      : e.state === "canc" ? (e.detail || "取消")
      : "未开始";
    var score = e.state === "post" || e.state === "in"
      ? (e.hs || 0) + " : " + (e.as || 0)
      : (e.kind === "tournament" ? "—" : "vs");
    var cls = e.state === "in" ? " live" : e.state === "post" ? " done" : "";
    return '<button class="b-row' + cls + '" data-id="' + esc(e.id) + '">' +
      '<span class="b-time">' + hhmm(e.start) + "</span>" +
      '<i class="b-dot" style="background:' + c + '"></i>' +
      '<span class="b-league">' + esc(e.league || "") + "</span>" +
      '<span class="b-teams">' + esc(e.home) + ' <em>vs</em> ' + esc(e.away) + "</span>" +
      '<span class="b-score">' + score + "</span>" +
      '<span class="b-state">' + esc(st) + "</span>" +
      '<span class="b-venue">' + esc(e.venue || "") + "</span>" +
      "</button>";
  }

  function renderBoard() {
    var box = $("boardView");
    if (!box) return;
    var list = viewRows();
    var days = {}, order = [];
    list.forEach(function (e) {
      var d = new Date(new Date(e.start).getTime() + 28800000);
      var k = d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
      if (!days[k]) { days[k] = []; order.push(k); }
      days[k].push(e);
    });
    var tk = ymdKey(viewDate);
    var fut = order.filter(function (k) { return k >= tk; }).sort();
    var past = order.filter(function (k) { return k < tk; }).sort().reverse();
    order = fut.concat(past);
    var chips = [["all", "全部"], ["football", "足球"], ["tabletennis", "乒乓球"], ["badminton", "羽毛球"]]
      .map(function (x) {
        return '<button class="bd-chip' + (filter === x[0] ? " on" : "") + '" data-f="' + x[0] + '">' + x[1] + "</button>";
      }).join("") +
      '<button class="bd-chip' + (chinaOnly ? " on" : "") + '" data-cn="1">中国军团</button>';
    var out = '<div class="bd-inner"><div class="bd-filters">' + chips + '</div><div class="bd-head"><b>全赛程</b>' +
      '<span>过去 8 天到未来 3 天 · 共 ' + list.length + " 场（" + (filter === "all" ? "全部项目" : SPORTS[filter].name) +
      (chinaOnly ? " · 中国军团" : "") + "）</span>" +
      '<em>点任意一行 → 回到地球看这条比赛的详情</em></div>';
    if (!list.length) out += '<div class="bd-empty">当前筛选下没有赛事</div>';
    order.forEach(function (k) {
      var arr = days[k];
      var d = new Date(new Date(arr[0].start).getTime() + 28800000);
      var label = k.slice(5).replace("-", "/") + " · 周" + "日一二三四五六".charAt(d.getUTCDay()) +
        (k === ymdKey(viewDate) ? " · 当天" : "");
      out += '<div class="bd-day"><div class="bd-dayh"><b>' + label + "</b><span>" + arr.length + " 场</span></div>";
      arr.forEach(function (e) { out += boardRow(e); });
      out += "</div>";
    });
    out += "</div>";
    box.innerHTML = out;
    box.querySelectorAll(".bd-chip").forEach(function (n) {
      n.addEventListener("click", function () {
        if (n.hasAttribute("data-cn")) { chinaOnly = !chinaOnly; }
        else { filter = n.getAttribute("data-f"); }
        renderBoard();
      });
    });
    box.querySelectorAll(".b-row").forEach(function (n) {
      n.addEventListener("click", function () {
        var id = n.getAttribute("data-id");
        setView("globe");
        var ev = events.filter(function (x) { return x.id === id; })[0];
        if (ev) openSpot(ev); else selectEvent(id, true);
      });
    });
  }

  function renderFeed() {
    var box = $("feedView");
    if (!box) return;
    var cards = [];
    Object.keys(videoCache).forEach(function (k) {
      (videoCache[k] || []).forEach(function (v) { cards.push(v); });
    });
    if (!cards.length) {
      var kws = ["混团世界杯 集锦", "英超 集锦", "羽毛球 集锦", "中国队 集锦"];
      Promise.all(kws.map(function (k) { return fetchVideos(k).catch(function () { return []; }); }))
        .then(function () { if (view === "feed") renderFeed(); }).catch(function () {});
    }
    cards = cards.slice(0, 12);
    var out = '<div class="fd-inner"><div class="bd-head"><b>视频 · 图文战报</b>' +
      '<span>B 站公开集锦 + 网易体育滚动战报 · 点卡片在球上播放，点标题看原文</span></div>';
    if (cards.length) {
      out += '<div class="fd-grid">';
      cards.forEach(function (v) {
        out += '<button class="fd-card" data-bvid="' + esc(v.bvid) + '" data-title="' + esc(v.title) + '">' +
          '<span class="fd-thumb">' + (v.pic ? '<img referrerpolicy="no-referrer" loading="lazy" src="' + esc(v.pic) + '" alt="">' : "") +
          '<i class="fd-play">▶</i>' +
          '<em class="fd-dur">' + (v.play >= 10000 ? (v.play / 10000).toFixed(1) + "万播放" : v.play > 0 ? v.play + " 播放" : "") + "</em></span>" +
          '<span class="fd-title">' + esc(v.title) + "</span>" +
          "</button>";
      });
      out += "</div>";
    } else {
      out += '<div class="bd-empty">集锦还在加载，稍等几秒…</div>';
    }
    if (news.length) {
      out += '<div class="fd-news"><div class="fd-newsh"><b>战报 · 点评</b><span>' + news.length + " 条 · 网易体育滚动</span></div>";
      news.slice(0, 14).forEach(function (it) {
        out += '<a class="fd-nrow" href="' + esc(it.url || "#") + '" target="_blank" rel="noreferrer">' +
          '<b>' + esc(it.title) + "</b><span>" + esc(it.source || "") + " · " + esc(newsTime(it.time)) + "</span></a>";
      });
      out += "</div>";
    }
    out += "</div>";
    box.innerHTML = out;
    box.querySelectorAll(".fd-card").forEach(function (n) {
      n.addEventListener("click", function () {
        spotMedia({ title: n.getAttribute("data-title"), bvid: n.getAttribute("data-bvid") });
      });
    });
  }

  function setView(v) {
    view = v === "board" || v === "feed" ? v : "globe";
    document.body.classList.toggle("view-board", view === "board");
    document.body.classList.toggle("view-feed", view === "feed");
    document.querySelectorAll("#viewNav button").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-view") === view);
    });
    var bv = $("boardView"), fv = $("feedView");
    if (bv) { bv.setAttribute("aria-hidden", view === "board" ? "false" : "true"); bv.style.display = view === "board" ? "block" : "none"; }
    if (fv) { fv.setAttribute("aria-hidden", view === "feed" ? "false" : "true"); fv.style.display = view === "feed" ? "block" : "none"; }
    var gl = $("globe");
    if (gl) gl.style.visibility = view === "globe" ? "visible" : "hidden";
    if (view === "board") renderBoard();
    if (view === "feed") renderFeed();
  }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("#viewNav button");
    if (b) setView(b.getAttribute("data-view"));
  });

  window.__arena = { setView: setView, renderBoard: renderBoard, renderFeed: renderFeed, openSpot: function (id) { var e = events.filter(function (x) { return x.id === id || String(x.flId) === id; })[0]; if (e) openSpot(e); return !!e; }, events: function () { return events; }, spot: function () { return spotEv; } };


  /* ---------------- 全网热点 TOP3（B站按播放量） ---------------- */
  var hotState = { items: [], topic: "", at: 0 };

  function hotTopicWords(topic) {
    if (topic === "football") return ["足球", "英超", "西甲", "欧冠", "世界杯", "国足", "集锦"];
    if (topic === "badminton") return ["羽毛球", "BWF", "羽联", "公开赛", "石宇奇", "陈雨菲"];
    if (topic === "all") return ["混团", "国乒", "羽毛球", "足球", "中国"];
    return ["混团", "国乒", "乒乓", "孙颖莎", "王楚钦", "WTT", "世界杯"];
  }

  function hotKeyword() {
    if (newsTopic === "tt") return "混团世界杯";
    if (newsTopic === "bd") return "羽毛球";
    if (newsTopic === "cn") return "中国队 夺冠";
    return "体育 热点";
  }

  function hotAnchor() {
    if (newsTopic === "tt") return [TT_EVENT.lat, TT_EVENT.lon];
    if (newsTopic === "bd") return [30.2741, 120.1551];
    if (newsTopic === "cn") return [39.9042, 116.4074];
    return [30.5728, 104.0668];
  }

  function hotStrip() {
    if (!hotState.items.length) return "";
    return '<div class="hot-head"><span>B站热门 · 前三</span><em>HOT 3</em><i>关键词搜索 · 按播放量</i></div>' +
      '<div class="hot-row">' + hotState.items.map(function (v, i) {
        return '<button class="hot-card" data-hot="' + i + '">' +
          '<b class="h-rank">' + (i + 1) + "</b>" +
          '<span class="h-main"><span class="h-title">' + esc(v.title) + "</span>" +
          '<em class="h-play">' + (v.play >= 10000 ? (v.play / 10000).toFixed(1) + "万播放" : v.play + "播放") + "</em></span>" +
          '<span class="h-go">▶</span></button>';
      }).join("") + "</div>";
  }

  function bindHot() {
    document.querySelectorAll("[data-hot]").forEach(function (n) {
      n.addEventListener("click", function () { hotOpen(Number(n.getAttribute("data-hot"))); });
    });
  }

  function refreshHot(force) {
    var now = Date.now();
    if (!force && now - hotState.at < 300000 && hotState.topic === newsTopic) return;
    var topic = newsTopic;
    hotState.topic = topic;
    hotState.at = now;
    fetchVideos(hotKeyword(), "click").then(function (list) {
      if (topic !== newsTopic) return;
      var words = hotTopicWords(topic);
      hotState.items = (list || []).filter(function (v) {
        if (!v || !v.play || v.play < 3000) return false;
        var t = String(v.title || "");
        return words.some(function (w) { return t.indexOf(w) >= 0; });
      }).sort(function (a, b) { return b.play - a.play; }).slice(0, 3);
      if (tab === "news") { renderNews(); renderStats([]); }
    }).catch(function () {});
  }

  function hotOpen(i) {
    var v = hotState.items[i];
    if (!v) return;
    spotOpenAt = Date.now();
    spotClose(true);
    var a = hotAnchor();
    spotEv = { lat: a[0], lon: a[1] };
    $("spotCard").innerHTML =
      '<div class="s-head"><span class="s-dot" style="background:#ffb547"></span><b>全网热点 · 点评</b>' +
        '<em>热度 #' + (i + 1) + '</em><button class="s-x" id="spotClose" aria-label="关闭">×</button></div>' +
      '<div class="s-video"><iframe src="//player.bilibili.com/player.html?bvid=' + encodeURIComponent(v.bvid) +
        '&autoplay=1&high_quality=1&danmaku=0" allowfullscreen scrolling="no" frameborder="0"></iframe></div>' +
      '<div class="s-vtitle">' + esc(v.title) + "</div>" +
      '<div class="s-hotmeta">播放 ' + (v.play >= 10000 ? (v.play / 10000).toFixed(1) + " 万" : v.play) +
        " · 网友热评 · B站</div>" +
      '<div class="s-actions">' +
        '<a class="s-btn" href="https://www.bilibili.com/video/' + encodeURIComponent(v.bvid) +
          '" target="_blank" rel="noreferrer">在B站打开 ↗</a>' +
        '<a class="s-btn" href="https://search.bilibili.com/all?keyword=' + encodeURIComponent(hotKeyword()) +
          '&order=click" target="_blank" rel="noreferrer">更多热评 ↗</a>' +
      "</div>";
    $("spot").classList.add("show");
    $("spot").setAttribute("aria-hidden", "false");
    var x = $("spotClose");
    if (x) x.addEventListener("click", function () { spotClose(); });
    Globe.flyTo(a[0], a[1], Math.max(1.45, Globe.getState().zoom));
    spotLoop();
  }

  function boot() {
    try {
    ["dateMain", "dateSub", "clock", "liveText", "liveChip", "statEvents", "statCities", "statLive",
      "focusList", "list", "listTitle", "tickerTrack", "detail", "toast", "sourceNote", "updatedAt",
      "refreshBtn", "refreshMini", "prevDay", "nextDay", "loader", "loaderSub", "tooltip"].forEach(function (k) {
        el[k] = $(k);
      });

    restructure();
    loadLocal();

    Globe.init($("globe"), {
      onSelect: function (id) {
        if (!id) { closeDetail(); return; }
        if (id.indexOf("city:") === 0) {
          var c = currentClusters.filter(function (x) { return x.id === id; })[0];
          if (!c) return;
          if (c.count === 1 && c.events && c.events[0]) { openSpot(c.events[0]); return; }
          openCity(c);
          return;
        }
        var ev = events.filter(function (x) { return x.id === id; })[0];
        if (ev) { selectEvent(id, true); return; }
        selectEvent(id, false);
      },
      onHover: function (id, x, y) {
        var tip = $("tooltip");
        if (!id) { tip.classList.remove("show"); return; }
        tip.innerHTML = tooltipFor(id);
        tip.style.left = x + "px";
        tip.style.top = y + "px";
        tip.classList.add("show");
      }
    });

    bind();
    renderAll();

    setTimeout(function () {
      $("loader").classList.add("hide");
      $("loaderSub").textContent = "已接入";
    }, 620);

    startHealthWatch();
    setTimeout(function () { refresh(true); }, 900);
    setTimeout(function () { deepLink(); }, 1400);
    setInterval(function () { renderTop(); }, 1000);
    setInterval(function () { if (tab === "upcoming") refresh(true); }, 90000);
    setTimeout(function () { refreshTT(); }, 900);
    setInterval(function () { refreshTT(); }, 60000);
    setTimeout(function () { refreshBadm(); }, 2200);
    setInterval(function () { refreshBadm(); }, 180000);
    setTimeout(function () { refreshNews(); }, 1500);
    setInterval(function () { refreshNews(); }, 60000);

    if (location.protocol === "file:") {
      if (el.updatedAt) el.updatedAt.textContent = "离线快照";
      setTimeout(function () {
        toast("离线快照模式 · 双击「启动.cmd」开启实时比分与回放");
      }, 1500);
    }
    } catch (err) { var l = $("loaderSub"); if (l) l.textContent = "启动失败: " + err.message + " (" + (err.stack||"").split("\n")[1] + ")"; throw err; }
  }

  function deepLink() {
    var h = decodeURIComponent((location.hash || "").replace(/^#/, ""));
    if (!h) return;
    var i = h.indexOf("=");
    if (i < 0) return;
    var k = h.slice(0, i), v = h.slice(i + 1);
    if (k === "c") {
      var c = currentClusters.filter(function (x) {
        var a = (x.city || "").toLowerCase(), b = v.toLowerCase();
        return a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0;
      })[0];
      if (c) { Globe.flyTo(c.lat, c.lon, 1.9); openCity(c); }
    } else if (k === "t") {
      tab = v === "results" ? "results" : v === "news" ? "news" : "upcoming";
      document.querySelectorAll("#tabs button").forEach(function (x) {
        x.classList.toggle("on", x.getAttribute("data-tab") === tab);
      });
      closeDetail();
      renderAll();
    } else if (k === "e") {
      var e = events.filter(function (x) { return x.id === v || String(x.espnId) === v || x.id.split(":")[0] === v; })[0];
      if (e) selectEvent(e.id, true);
    } else if (k === "p") {
      var pe = events.filter(function (x) {
        return x.id === v || String(x.espnId) === v || x.id.split(":")[0] === v || String(x.flId) === v;
      })[0];
      if (pe) { openSpot(pe); }
    }
  }

  window.addEventListener("hashchange", function () { deepLink(); });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
