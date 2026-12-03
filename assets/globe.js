/* =========================================================
   GLOBE ARENA — canvas orthographic globe renderer
   No dependencies. Handles rotation, zoom, picking, fly-to.
   ========================================================= */
(function () {
  "use strict";

  var DEG = Math.PI / 180;
  var canvas, ctx, W = 0, H = 0, DPR = 1;
  var cx = 0, cy = 0, baseR = 300, R = 300;

  var state = {
    lon: 46, lat: 20, zoom: 1,
    tLon: null, tLat: null, tZoom: 1,
    anim: null,
    dragging: false, moved: 0,
    lastX: 0, lastY: 0,
    vLon: 0, vLat: 0,
    lastInteract: 0,
    hoverId: null,
    selectedId: null
  };

  var markers = [];
  var projected = {};
  var stars = [];
  var land = window.LAND_DATA || [];
  var graticule = [];
  var cbSelect = function () {};
  var cbHover = function () {};
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- geometry ---------- */
  function project(lon, lat) {
    var l = (lon - state.lon) * DEG;
    var p = lat * DEG;
    var p0 = state.lat * DEG;
    var cp = Math.cos(p), sp = Math.sin(p);
    var x = cp * Math.sin(l);
    var y = Math.cos(p0) * sp - Math.sin(p0) * cp * Math.cos(l);
    var z = Math.sin(p0) * sp + Math.cos(p0) * cp * Math.cos(l);
    return [cx + R * x, cy - R * y, z];
  }

  function smooth(a, b, x) {
    var t = (x - a) / (b - a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  }

  function rgba(hex, a) {
    var h = hex.replace("#", "");
    var n = parseInt(h, 16);
    return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")";
  }

  function makeStars() {
    stars = [];
    var count = Math.round((W * H) / 9000);
    count = Math.max(90, Math.min(260, count));
    var seed = 20261202;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < count; i++) {
      stars.push({
        x: rnd() * W, y: rnd() * H,
        r: rnd() * 1.15 + 0.25,
        a: rnd() * 0.55 + 0.16,
        p: rnd() * Math.PI * 2,
        s: rnd() * 0.9 + 0.25
      });
    }
  }

  function buildGraticule() {
    graticule = [];
    var lon, lat;
    for (lon = -180; lon < 180; lon += 30) {
      var line = [];
      for (lat = -85; lat <= 85; lat += 5) line.push([lon, lat]);
      graticule.push(line);
    }
    for (lat = -60; lat <= 60; lat += 30) {
      var ring = [];
      for (lon = -180; lon <= 180; lon += 4) ring.push([lon, lat]);
      graticule.push(ring);
    }
  }

  /* ---------- drawing ---------- */
  function drawBackground(t) {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.72 + 0.28 * Math.sin(t * 0.0009 * s.s + s.p);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = "#cfe8ff";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawAtmosphere() {
    var g = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R * 1.16);
    g.addColorStop(0, "rgba(30,120,205,0)");
    g.addColorStop(0.62, "rgba(40,150,235,0.10)");
    g.addColorStop(0.82, "rgba(60,190,255,0.16)");
    g.addColorStop(1, "rgba(40,120,220,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.16, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawOcean() {
    var g = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.42, R * 0.05, cx + R * 0.1, cy + R * 0.15, R * 1.25);
    g.addColorStop(0, "#0d3a58");
    g.addColorStop(0.32, "#0a2942");
    g.addColorStop(0.66, "#06182a");
    g.addColorStop(1, "#030a13");
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    var s = ctx.createRadialGradient(cx - R * 0.42, cy - R * 0.5, 0, cx - R * 0.42, cy - R * 0.5, R * 0.95);
    s.addColorStop(0, "rgba(150,225,255,0.10)");
    s.addColorStop(0.5, "rgba(120,200,255,0.03)");
    s.addColorStop(1, "rgba(120,200,255,0)");
    ctx.fillStyle = s;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();
  }

  function drawGraticule() {
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = "rgba(104,178,255,0.085)";
    for (var i = 0; i < graticule.length; i++) {
      var line = graticule[i];
      var open = false;
      ctx.beginPath();
      for (var j = 0; j < line.length; j++) {
        var p = project(line[j][0], line[j][1]);
        if (p[2] > 0.001) {
          if (open) ctx.lineTo(p[0], p[1]);
          else { ctx.moveTo(p[0], p[1]); open = true; }
        } else {
          open = false;
        }
      }
      ctx.stroke();
    }
  }

  function traceRing(ring) {
    var open = false, drew = false;
    var n = ring.length;
    for (var i = 0; i < n; i++) {
      var p = project(ring[i][0], ring[i][1]);
      if (p[2] > 0.002) {
        if (open) ctx.lineTo(p[0], p[1]);
        else { ctx.moveTo(p[0], p[1]); open = true; drew = true; }
      } else {
        open = false;
      }
    }
    return drew;
  }

  function drawLand() {
    var g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    g.addColorStop(0, "rgba(74,208,238,0.20)");
    g.addColorStop(0.5, "rgba(42,150,190,0.14)");
    g.addColorStop(1, "rgba(24,92,130,0.12)");
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    var drew = false;
    for (var i = 0; i < land.length; i++) if (traceRing(land[i])) drew = true;
    if (drew) {
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 0.85;
      ctx.strokeStyle = "rgba(112,228,255,0.6)";
      ctx.shadowColor = "rgba(60,200,255,0.55)";
      ctx.shadowBlur = 7;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawShade() {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();
    var g = ctx.createRadialGradient(cx + R * 0.35, cy + R * 0.42, R * 0.25, cx + R * 0.2, cy + R * 0.2, R * 1.35);
    g.addColorStop(0, "rgba(0,3,8,0)");
    g.addColorStop(0.55, "rgba(0,3,8,0.10)");
    g.addColorStop(1, "rgba(0,2,6,0.72)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "rgba(120,215,255,0.42)";
    ctx.shadowColor = "rgba(70,190,255,0.9)";
    ctx.shadowBlur = 22;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawMarkers(t) {
    projected = {};
    var order = markers.slice().sort(function (a, b) {
      var za = project(a.lon, a.lat)[2], zb = project(b.lon, b.lat)[2];
      return za - zb;
    });
    for (var i = 0; i < order.length; i++) {
      var m = order[i];
      var p = project(m.lon, m.lat);
      projected[m.id] = p;
      if (p[2] <= 0.015) continue;
      var vis = smooth(0.015, 0.22, p[2]);
      var live = !!m.live;
      var sel = state.selectedId === m.id;
      var hov = state.hoverId === m.id;
      var col = m.color || "#4fd8ff";
      var boost = (sel ? 1.55 : hov ? 1.3 : 1) * (state.zoom < 1.14 ? 0.82 : 1);
      var beam = (13 + (live ? 6 : 0)) * boost * (0.7 + 0.3 * vis);
      var x = p[0], y = p[1];

      /* beam */
      var bg = ctx.createLinearGradient(x, y, x, y - beam);
      bg.addColorStop(0, rgba(col, 0.55 * vis));
      bg.addColorStop(1, rgba(col, 0));
      ctx.strokeStyle = bg;
      ctx.lineWidth = 1.1 * boost;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - beam);
      ctx.stroke();

      /* pulse rings */
      if (live || sel) {
        var phase = ((t * 0.00055 + (m.seed || 0)) % 1);
        for (var k = 0; k < (sel ? 3 : 2); k++) {
          var ph = (phase + k * 0.33) % 1;
          var rr = 5 + ph * 22 * boost;
          ctx.beginPath();
          ctx.arc(x, y, rr, 0, Math.PI * 2);
          ctx.strokeStyle = rgba(col, (1 - ph) * 0.5 * vis);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      /* dot */
      var r = (live ? 3.8 : 3.0) * boost;
      ctx.beginPath();
      ctx.arc(x, y, r + 2.4, 0, Math.PI * 2);
      ctx.fillStyle = rgba(col, 0.16 * vis);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = rgba(col, 0.95 * vis);
      ctx.shadowColor = col;
      ctx.shadowBlur = 14 * vis;
      ctx.fill();
      ctx.shadowBlur = 0;

      /* top beacon */
      ctx.beginPath();
      ctx.arc(x, y - beam, 1.6 * boost, 0, Math.PI * 2);
      ctx.fillStyle = rgba(col, 0.85 * vis);
      ctx.fill();

      if (sel) {
        ctx.beginPath();
        ctx.arc(x, y, 10 * boost, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(col, 0.85);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      /* city label (hover / selected only) */
      if (m.label && (hov || sel) && vis > 0.2) {
        ctx.font = '500 10.5px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = "left";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(2,6,16," + (0.82 * vis) + ")";
        ctx.strokeText(m.label, x + 9, y + 3.5);
        ctx.fillStyle = rgba("#eaf7ff", 0.95 * vis);
        ctx.fillText(m.label, x + 9, y + 3.5);
      }
    }
  }

  function render(t) {
    var now = t || 0;
    if (state.anim) {
      var k = (now - state.anim.t0) / state.anim.dur;
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      state.lon = state.anim.l0 + state.anim.dLon * e;
      state.lat = state.anim.a0 + state.anim.dLat * e;
      state.zoom = state.anim.z0 + state.anim.dZoom * e;
      if (k >= 1) state.anim = null;
    } else if (!state.dragging) {
      if (Math.abs(state.vLon) > 0.0005 || Math.abs(state.vLat) > 0.0005) {
        state.lon += state.vLon;
        state.lat += state.vLat;
        state.vLon *= 0.94;
        state.vLat *= 0.94;
      } else if (!state.selectedId && now - state.lastInteract > 4500 && !reduced) {
        state.lon += 0.022;
      }
    }
    if (state.lat > 82) state.lat = 82;
    if (state.lat < -82) state.lat = -82;
    if (state.lon > 360 || state.lon < -360) state.lon = ((state.lon + 540) % 360) - 180;

    R = baseR * state.zoom;

    drawBackground(now);
    drawAtmosphere();
    drawOcean();
    drawGraticule();
    drawLand();
    drawShade();
    drawMarkers(now);

    requestAnimationFrame(render);
  }

  /* ---------- interaction ---------- */
  function hitTest(x, y) {
    var best = null, bestD = 20 * 20;
    for (var id in projected) {
      var p = projected[id];
      if (p[2] <= 0.05) continue;
      var dx = p[0] - x, dy = p[1] - y;
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = id; }
    }
    return best;
  }

  function onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    state.dragging = true;
    state.moved = 0;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.vLon = 0;
    state.vLat = 0;
    state.anim = null;
    canvas.classList.add("grabbing");
    state.lastInteract = performance.now();
  }

  function onMove(e) {
    var x = e.clientX, y = e.clientY;
    if (state.dragging) {
      var dx = x - state.lastX, dy = y - state.lastY;
      state.lastX = x; state.lastY = y;
      state.moved += Math.abs(dx) + Math.abs(dy);
      var k = 0.24 / state.zoom;
      state.lon -= dx * k;
      state.lat += dy * k;
      state.vLon = -dx * k * 0.65;
      state.vLat = dy * k * 0.65;
      state.lastInteract = performance.now();
      return;
    }
    var id = hitTest(x, y);
    if (id !== state.hoverId) {
      state.hoverId = id;
      canvas.style.cursor = id ? "pointer" : "grab";
      cbHover(id, x, y);
    } else if (id) {
      cbHover(id, x, y);
    }
  }

  function onUp(e) {
    if (!state.dragging) return;
    state.dragging = false;
    canvas.classList.remove("grabbing");
    state.lastInteract = performance.now();
    if (state.moved < 6) {
      var id = hitTest(e.clientX, e.clientY);
      if (id) {
        state.selectedId = id;
        cbSelect(id);
      } else {
        state.selectedId = null;
        cbSelect(null);
      }
    }
  }

  function onWheel(e) {
    e.preventDefault();
    var f = Math.exp(-e.deltaY * 0.0012);
    state.zoom = Math.max(0.86, Math.min(2.5, state.zoom * f));
    state.tZoom = state.zoom;
    state.lastInteract = performance.now();
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    cx = W / 2;
    cy = H / 2 - (W <= 900 ? 60 : H * 0.015);
    baseR = Math.min(W, H) * (W <= 900 ? 0.30 : 0.315);
    makeStars();
  }

  /**
   * init
   * @param {HTMLCanvasElement} el
   * @param {{onSelect:Function,onHover:Function}} opts
   */
  function init(el, opts) {
    canvas = el;
    ctx = canvas.getContext("2d");
    cbSelect = (opts && opts.onSelect) || cbSelect;
    cbHover = (opts && opts.onHover) || cbHover;
    resize();
    buildGraticule();
    window.addEventListener("resize", resize);
    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerleave", function () {
      if (state.hoverId) { state.hoverId = null; cbHover(null, 0, 0); }
    });
    requestAnimationFrame(render);
  }

  function setMarkers(list) {
    markers = (list || []).map(function (m, i) {
      return Object.assign({}, m, { seed: ((i * 0.37) % 1) });
    });
  }

  function setSelected(id) {
    state.selectedId = id || null;
    if (state.selectedId) state.lastInteract = performance.now();
  }

  function flyTo(lat, lon, zoom) {
    var z = zoom || state.zoom;
    var dLon = ((lon - state.lon + 540) % 360) - 180;
    state.anim = {
      t0: performance.now(),
      dur: reduced ? 1 : 1050,
      l0: state.lon, a0: state.lat, z0: state.zoom,
      dLon: dLon, dLat: lat - state.lat, dZoom: z - state.zoom
    };
    state.lastInteract = performance.now();
  }

  var VIEWS = {
    world: { lon: 46, lat: 20, zoom: 1 },
    europe: { lon: 12, lat: 48, zoom: 1.55 },
    asia: { lon: 108, lat: 30, zoom: 1.5 },
    america: { lon: -78, lat: 22, zoom: 1.35 },
    china: { lon: 110, lat: 30, zoom: 1.9 }
  };

  function setView(name) {
    var v = VIEWS[name] || VIEWS.world;
    flyTo(v.lat, v.lon, v.zoom);
  }

  window.Globe = {
    init: init,
    setMarkers: setMarkers,
    setSelected: setSelected,
    flyTo: flyTo,
    setView: setView,
    views: VIEWS,
    getState: function () { return state; },
    project: function (lon, lat) { return project(lon, lat); },
    rect: function () {
      var r = canvas.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
  };
})();
