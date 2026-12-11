import "./style.css";

(function () {
  const PASTELS = [
    "#e8b39a", "#efd089", "#c9d98a", "#9dceae", "#8fc9c3",
    "#97c4e0", "#b7bce6", "#d7b4dd", "#f0b4c6", "#e7b089", "#d2c4a2",
  ];

  const frame = document.getElementById("frame");
  const base = document.getElementById("base");
  const hi = document.getElementById("hi");
  const pillsEl = document.getElementById("pills");
  const tag = document.getElementById("tag");
  const readout = document.getElementById("readout");
  const baseCtx = base.getContext("2d");
  const hiCtx = hi.getContext("2d");

  if (!window.TZ_ZONES || !window.TZ_ZONES.length) {
    document.body.innerHTML = '<p class="fail">时区边界没有加载。请确认 data/zones.js 能正常访问。</p>';
    throw new Error("TZ_ZONES missing");
  }

  const LABELS = {
    "Asia/Shanghai": "中国标准时间",
    "Asia/Urumqi": "乌鲁木齐时间",
    "Asia/Hong_Kong": "香港时间",
    "Asia/Macau": "澳门时间",
    "Asia/Taipei": "台北时间",
    "Asia/Tokyo": "日本时间",
    "Asia/Seoul": "韩国时间",
    "Asia/Singapore": "新加坡时间",
    "Asia/Kolkata": "印度时间",
    "Asia/Kathmandu": "尼泊尔时间",
    "Asia/Dubai": "海湾时间",
    "Asia/Tehran": "伊朗时间",
    "Europe/London": "英国时间",
    "Europe/Paris": "中欧时间",
    "Europe/Moscow": "莫斯科时间",
    "America/New_York": "美国东部时间",
    "America/Chicago": "美国中部时间",
    "America/Denver": "美国山地时间",
    "America/Los_Angeles": "美国太平洋时间",
    "America/Phoenix": "亚利桑那时间",
    "Pacific/Honolulu": "夏威夷时间",
    "Pacific/Auckland": "新西兰时间",
    "Australia/Sydney": "澳大利亚东部时间",
    "Australia/Perth": "澳大利亚西部时间",
  };

  function zoneLabel(id) {
    if (LABELS[id]) return LABELS[id];
    const slash = id.indexOf("/");
    return (slash >= 0 ? id.slice(slash + 1) : id).replace(/_/g, " ");
  }

  function offsetAt(timeZone, date) {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = {};
    dtf.formatToParts(date).forEach(function (part) {
      if (part.type !== "literal") parts[part.type] = part.value;
    });
    const hour = parts.hour === "24" ? 0 : +parts.hour;
    const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, hour, +parts.minute, +parts.second);
    let minutes = Math.round((asUTC - date.getTime()) / 60000);
    if (minutes > 14 * 60) minutes -= 24 * 60;
    if (minutes < -14 * 60) minutes += 24 * 60;
    return minutes;
  }

  function unwrap(ring) {
    const pts = ring.slice();
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts.pop();
    const out = [[pts[0][0], pts[0][1]]];
    let shift = 0;
    for (let i = 1; i < pts.length; i++) {
      let lon = pts[i][0] + shift;
      const prev = out[out.length - 1][0];
      const delta = lon - prev;
      if (delta > 180) {
        shift -= 360;
        lon -= 360;
      } else if (delta < -180) {
        shift += 360;
        lon += 360;
      }
      out.push([lon, pts[i][1]]);
    }
    return out;
  }

  function ringVariants(ring) {
    const unwrapped = unwrap(ring);
    let min = Infinity;
    let max = -Infinity;
    unwrapped.forEach(function (p) {
      if (p[0] < min) min = p[0];
      if (p[0] > max) max = p[0];
    });
    const copies = [unwrapped];
    if (max > 180 || min < -180) {
      const delta = max > 180 ? -360 : 360;
      copies.push(unwrapped.map(function (p) { return [p[0] + delta, p[1]]; }));
    }
    return copies;
  }

  function bboxOf(ring) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const x = ring[i][0], y = ring[i][1];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    return [minX, minY, maxX, maxY];
  }

  function ringArea(ring) {
    let area = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    }
    return Math.abs(area / 2);
  }

  function pointInRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function addRing(path, ring) {
    ring.forEach(function (p, i) {
      if (i === 0) path.moveTo(p[0], p[1]);
      else path.lineTo(p[0], p[1]);
    });
    path.closePath();
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mixHex(a, b, t) {
    const A = hexToRgb(a);
    const B = hexToRgb(b);
    const c = A.map(function (v, i) { return Math.round(v + (B[i] - v) * t); });
    return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
  }

  function colorForOffset(min) {
    const slot = Math.round(min / 15);
    const idx = ((slot % PASTELS.length) + PASTELS.length) % PASTELS.length;
    return PASTELS[idx];
  }

  function landColor(min) { return mixHex(colorForOffset(min), "#ffffff", 0.12); }
  function oceanColor(min) { return mixHex(colorForOffset(min), "#d5e6ee", 0.58); }

  function formatOffset(min) {
    const sign = min < 0 ? "-" : "+";
    const abs = Math.abs(min);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return m ? "UTC" + sign + h + ":" + String(m).padStart(2, "0") : "UTC" + sign + h;
  }

  function bandTitle(min) {
    const names = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二", "十三", "十四"];
    if (min === 0) return "零时区";
    const dir = min > 0 ? "东" : "西";
    const abs = Math.abs(min);
    const hour = Math.floor(abs / 60);
    const minute = abs % 60;
    const hourName = names[hour] || String(hour);
    if (!minute) return dir + hourName + "区";
    if (minute === 30) return dir + hourName + "区半";
    return dir + hourName + "区 " + minute + "分";
  }

  function formatShort(min) {
    const sign = min < 0 ? "−" : "+";
    const abs = Math.abs(min);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return m ? sign + h + ":" + String(m).padStart(2, "0") : sign + h;
  }

  function nominalMinutes(lon) {
    let x = ((lon + 180) % 360 + 360) % 360;
    if (x === 360) x = 0;
    let hours = Math.floor((x + 7.5) / 15) - 12;
    if (hours > 12) hours = 12;
    if (hours < -12) hours = -12;
    return hours * 60;
  }

  function clockParts(date, timeZone) {
    const fmt = new Intl.DateTimeFormat("zh-CN", {
      timeZone: timeZone,
      hourCycle: "h23",
      month: "long",
      day: "numeric",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const parts = {};
    fmt.formatToParts(date).forEach(function (part) {
      if (part.type !== "literal") parts[part.type] = part.value;
    });
    return parts;
  }

  function partsFromOffset(date, minutes) {
    return clockParts(new Date(date.getTime() + minutes * 60000), "UTC");
  }

  function timeText(parts) {
    return parts.hour + ":" + parts.minute + ":" + parts.second;
  }

  function dateText(parts) {
    const month = String(parts.month).replace(/月$/, "");
    const day = String(parts.day).replace(/日$/, "");
    return month + "月" + day + "日 " + (parts.weekday || "");
  }

  const zones = window.TZ_ZONES.filter(function (entry) {
    return entry[0].indexOf("Antarctica/") !== 0;
  }).map(function (entry) {
    const id = entry[0];
    const polys = entry[1].map(function (rings) {
      return rings.map(ringVariants);
    });
    const path = new Path2D();
    const boxes = [];
    let area = 0;
    let centroidLon = 0;
    let centroidWeight = 0;
    polys.forEach(function (rings) {
      const outer = rings[0][0];
      const outerArea = ringArea(outer);
      area += outerArea;
      let lonSum = 0;
      outer.forEach(function (p) { lonSum += p[0]; });
      centroidLon += (lonSum / outer.length) * outerArea;
      centroidWeight += outerArea;
      rings.forEach(function (variants) {
        variants.forEach(function (ring) {
          ring.box = bboxOf(ring);
          addRing(path, ring);
          boxes.push(ring.box);
        });
      });
    });
    let jan = 0;
    let jul = 0;
    let offset = 0;
    try {
      offset = offsetAt(id, new Date());
      jan = offsetAt(id, new Date(Date.UTC(2026, 0, 15, 12)));
      jul = offsetAt(id, new Date(Date.UTC(2026, 6, 15, 12)));
    } catch (err) {
      console.error("时区无法计算偏移", id, err);
    }
    return {
      id: id,
      label: zoneLabel(id),
      polys: polys,
      path: path,
      boxes: boxes,
      area: area,
      repLon: centroidWeight ? centroidLon / centroidWeight : 0,
      offset: offset,
      jan: jan,
      jul: jul,
    };
  });

  const byId = new Map(zones.map(function (z) { return [z.id, z]; }));

  function ringContains(variants, lon, lat) {
    for (let v = 0; v < variants.length; v++) {
      const ring = variants[v];
      const box = ring.box;
      if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3]) continue;
      if (pointInRing(lon, lat, ring)) return true;
    }
    return false;
  }

  function contains(zone, lon, lat) {
    const polys = zone.polys;
    for (let p = 0; p < polys.length; p++) {
      const rings = polys[p];
      if (!outerMayContain(rings[0], lon, lat)) continue;
      let count = 0;
      for (let r = 0; r < rings.length; r++) {
        if (ringContains(rings[r], lon, lat)) count++;
      }
      if (count % 2 === 1) return true;
    }
    return false;
  }

  function outerMayContain(variants, lon, lat) {
    for (let v = 0; v < variants.length; v++) {
      const box = variants[v].box;
      if (lon >= box[0] && lon <= box[2] && lat >= box[1] && lat <= box[3]) return true;
    }
    return false;
  }

  function dstText(zone) {
    if (!zone || zone.jan === zone.jul) return "无夏令时";
    return zone.offset === Math.max(zone.jan, zone.jul) ? "夏令时" : "标准时间";
  }

  const BANDS = [];
  for (let h = -12; h <= 12; h++) {
    let a = h * 15 - 7.5;
    let b = h * 15 + 7.5;
    if (a < -180) a = -180;
    if (b > 180) b = 180;
    BANDS.push({ minutes: h * 60, a: a, b: b });
  }

  let selection = null;
  let pinned = false;
  const myId = (function () {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone; }
    catch (err) { return "UTC"; }
  })();
  const homeRule = (function () {
    try {
      return {
        jan: offsetAt(myId, new Date(Date.UTC(2026, 0, 15, 12))),
        jul: offsetAt(myId, new Date(Date.UTC(2026, 6, 15, 12))),
      };
    } catch (err) {
      return { jan: 0, jul: 0 };
    }
  })();

  function size() {
    const rect = frame.getBoundingClientRect();
    return { w: Math.max(1, rect.width), h: Math.max(1, rect.height) };
  }

  const LAT_MAX = 90;
  const LAT_MIN = -57;
  const TOP_PAD = 40;

  function viewOf(h) {
    const pad = Math.min(TOP_PAD, h * 0.14);
    return { pad: pad, drawH: Math.max(1, h - pad), latSpan: LAT_MAX - LAT_MIN };
  }

  function geoTransform(ctx, w, h, dpr) {
    const view = viewOf(h);
    const scaleY = view.drawH / view.latSpan;
    ctx.setTransform((dpr * w) / 360, 0, 0, dpr * -scaleY, (dpr * w) / 2, dpr * (view.pad + LAT_MAX * scaleY));
  }

  function latAt(y, h) {
    const view = viewOf(h);
    return LAT_MAX - ((y - view.pad) / view.drawH) * view.latSpan;
  }

  const COLS = 36;
  const ROWS = 18;
  const cellZones = new Array(COLS * ROWS);
  for (let i = 0; i < cellZones.length; i++) cellZones[i] = [];
  zones.forEach(function (zone, index) {
    zone.boxes.forEach(function (box) {
      let c0 = Math.floor(((box[0] + 180) / 360) * COLS);
      let c1 = Math.floor(((box[2] + 180) / 360) * COLS);
      let r0 = Math.floor(((LAT_MAX - box[3]) / (LAT_MAX - LAT_MIN)) * ROWS);
      let r1 = Math.floor(((LAT_MAX - box[1]) / (LAT_MAX - LAT_MIN)) * ROWS);
      if (c0 < 0) c0 = 0;
      if (c1 > COLS - 1) c1 = COLS - 1;
      if (r0 < 0) r0 = 0;
      if (r1 > ROWS - 1) r1 = ROWS - 1;
      if (c0 > c1 || r0 > r1) return;
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const cell = cellZones[r * COLS + c];
          if (cell[cell.length - 1] !== index) cell.push(index);
        }
      }
    });
  });

  function hitZone(lon, lat) {
    if (lat > LAT_MAX || lat < LAT_MIN) return null;
    let col = Math.floor(((lon + 180) / 360) * COLS);
    let row = Math.floor(((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * ROWS);
    if (col < 0) col = 0;
    if (col > COLS - 1) col = COLS - 1;
    if (row < 0) row = 0;
    if (row > ROWS - 1) row = ROWS - 1;
    const list = cellZones[row * COLS + col];
    let best = null;
    for (let i = 0; i < list.length; i++) {
      const zone = zones[list[i]];
      if (!contains(zone, lon, lat)) continue;
      if (!best || zone.area < best.area) best = zone;
    }
    return best;
  }

  function fitCanvas(canvas) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const box = size();
    const w = Math.round(box.w * dpr);
    const h = Math.round(box.h * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return { dpr: dpr, box: box };
  }

  function drawBase() {
    const fitted = fitCanvas(base);
    const dpr = fitted.dpr;
    const box = fitted.box;
    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseCtx.fillStyle = "#c5d8e2";
    baseCtx.fillRect(0, 0, box.w, box.h);

    geoTransform(baseCtx, box.w, box.h, dpr);
    BANDS.forEach(function (band) {
      baseCtx.fillStyle = oceanColor(band.minutes);
      baseCtx.fillRect(band.a, LAT_MIN, band.b - band.a, LAT_MAX - LAT_MIN);
    });

    const pixel = (1.15 * 360) / box.w;
    zones.forEach(function (zone) {
      const color = landColor(zone.offset);
      baseCtx.fillStyle = color;
      baseCtx.fill(zone.path, "evenodd");
      baseCtx.lineWidth = pixel;
      baseCtx.strokeStyle = color;
      baseCtx.stroke(zone.path);
    });

    baseCtx.beginPath();
    for (let lon = -180; lon <= 180; lon += 15) {
      baseCtx.moveTo(lon, LAT_MIN);
      baseCtx.lineTo(lon, LAT_MAX);
    }
    for (let lat = -30; lat <= 60; lat += 30) {
      baseCtx.moveTo(-180, lat);
      baseCtx.lineTo(180, lat);
    }
    baseCtx.strokeStyle = "rgba(28, 43, 54, 0.13)";
    baseCtx.lineWidth = pixel * 0.7;
    baseCtx.stroke();

    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseCtx.font = "11px sans-serif";
    baseCtx.textAlign = "center";
    baseCtx.lineWidth = 3;
    baseCtx.strokeStyle = "rgba(255,253,248,0.85)";
    baseCtx.fillStyle = "#24323d";
    for (let lon = -150; lon <= 150; lon += 30) {
      const x = ((lon + 180) / 360) * box.w;
      const label = lon === 0 ? "0°" : lon > 0 ? lon + "°E" : -lon + "°W";
      baseCtx.strokeText(label, x, box.h - 8);
      baseCtx.fillText(label, x, box.h - 8);
    }
  }

  function drawHi() {
    const fitted = fitCanvas(hi);
    const dpr = fitted.dpr;
    const box = fitted.box;
    hiCtx.setTransform(1, 0, 0, 1, 0, 0);
    hiCtx.clearRect(0, 0, hi.width, hi.height);
    if (!selection) return;

    geoTransform(hiCtx, box.w, box.h, dpr);
    const minutes = selection.minutes;
    if (!selection.ocean) {
      hiCtx.fillStyle = "rgba(20, 32, 43, 0.22)";
      sameOffset(minutes).forEach(function (zone) {
        hiCtx.fill(zone.path, "evenodd");
      });
      return;
    }
    const pixel = (1.4 * 360) / box.w;
    BANDS.forEach(function (band) {
      if (band.minutes !== minutes) return;
      hiCtx.lineWidth = pixel;
      hiCtx.strokeStyle = "#14202b";
      hiCtx.strokeRect(band.a, LAT_MIN, band.b - band.a, LAT_MAX - LAT_MIN);
    });
  }

  function sameOffset(minutes) {
    return zones.filter(function (zone) { return zone.offset === minutes; });
  }

  function renderPanel(now) {
    const utc = clockParts(now, "UTC");
    document.getElementById("utcTime").textContent = timeText(utc);
    document.getElementById("utcDate").textContent = dateText(utc);

    const mine = clockParts(now, myId);
    document.getElementById("mineZone").textContent = zoneLabel(myId);
    document.getElementById("mineTime").textContent = timeText(mine);
    document.getElementById("mineDate").textContent = dateText(mine);

    if (!selection) {
      document.getElementById("zoneName").textContent = "尚未选择";
      document.getElementById("placeTime").textContent = "——:——:——";
      document.getElementById("placeDate").textContent = "";
      readout.classList.remove("is-pinned", "has-selection");
      return;
    }

    const local = partsFromOffset(now, selection.minutes);
    document.getElementById("zoneName").textContent = bandTitle(selection.minutes);
    document.getElementById("placeTime").textContent = timeText(local);
    document.getElementById("placeDate").textContent = dateText(local);
    readout.classList.add("has-selection");
    readout.classList.toggle("is-pinned", pinned);
  }

  function applySelection(next) {
    const changed = !selection || !next || selection.minutes !== next.minutes || !!selection.ocean !== !!next.ocean;
    selection = next;
    const activeMin = next ? next.minutes : null;
    for (let i = 0; i < pillButtons.length; i++) {
      const pill = pillButtons[i];
      const on = activeMin !== null && Number(pill.dataset.min) === activeMin;
      if (pill.classList.contains("active") !== on) pill.classList.toggle("active", on);
    }
    if (changed) drawHi();
    renderPanel(new Date());
  }

  function selectAt(lon, lat) {
    if (pinned) return;
    const zone = hitZone(lon, lat);
    if (zone) {
      applySelection({ minutes: zone.offset, zone: null, ocean: false });
      tag.hidden = false;
      tag.textContent = bandTitle(zone.offset);
      return;
    }
    const minutes = nominalMinutes(lon);
    applySelection({ minutes: minutes, zone: null, ocean: true });
    tag.hidden = false;
    tag.textContent = formatShort(minutes) + "  海洋惯例";
  }

  function layoutPills() {
    const w = size().w;
    const buttons = Array.prototype.slice.call(pillsEl.children);
    const whole = [];
    const extra = [];
    buttons.forEach(function (btn) {
      const minutes = Number(btn.dataset.min);
      const hours = minutes / 60;
      if (minutes % 60 === 0 && hours >= -12 && hours <= 12) whole.push(btn);
      else extra.push(btn);
    });
    whole.forEach(function (btn) {
      const hours = Number(btn.dataset.min) / 60;
      let lon = hours * 15;
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
      const x = ((lon + 180) / 360) * w;
      const half = btn.offsetWidth / 2;
      btn._x = Math.min(w - half - 4, Math.max(half + 4, x));
      btn.style.left = btn._x + "px";
      btn.style.top = "8px";
    });
    extra.forEach(function (btn) {
      const fellows = sameOffset(Number(btn.dataset.min));
      fellows.sort(function (a, b) { return b.area - a.area; });
      const lon = fellows.length ? ((fellows[0].repLon + 180) % 360 + 360) % 360 - 180 : 0;
      const x = ((lon + 180) / 360) * w;
      const half = btn.offsetWidth / 2;
      btn._x = Math.min(w - half - 4, Math.max(half + 4, x));
      btn.style.left = btn._x + "px";
    });
    const placed = [];
    extra.sort(function (a, b) { return a._x - b._x; });
    extra.forEach(function (btn) {
      let top = 34;
      let guard = 0;
      while (guard++ < 6 && placed.some(function (p) { return Math.abs(p.x - btn._x) < 54 && Math.abs(p.top - top) < 22; })) {
        top += 24;
      }
      placed.push({ x: btn._x, top: top });
      btn.style.top = top + "px";
    });
  }

  const pillButtons = [];

  function buildPills() {
    const minutes = Array.from(new Set(zones.map(function (z) { return z.offset; }))).sort(function (a, b) { return a - b; });
    pillsEl.innerHTML = "";
    pillButtons.length = 0;
    minutes.forEach(function (min) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill" + (min % 60 ? " frac" : "");
      btn.dataset.min = String(min);
      btn.textContent = formatShort(min);
      btn.title = formatOffset(min);
      btn.addEventListener("mouseenter", function () {
        tag.hidden = true;
        if (pinned) return;
        applySelection({ minutes: min, zone: null, ocean: false });
      });
      btn.addEventListener("click", function (event) {
        event.stopPropagation();
        pinned = true;
        applySelection({ minutes: min, zone: null, ocean: false });
      });
      pillsEl.appendChild(btn);
      pillButtons.push(btn);
    });
    layoutPills();
  }

  let hoverFrame = 0;
  let hoverEvent = null;
  frame.addEventListener("mousemove", function (event) {
    if (pinned || event.target.closest(".pill")) return;
    hoverEvent = event;
    if (hoverFrame) return;
    hoverFrame = requestAnimationFrame(function () {
      hoverFrame = 0;
      const current = hoverEvent;
      if (!current || pinned) return;
      const rect = frame.getBoundingClientRect();
      const x = current.clientX - rect.left;
      const y = current.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      tag.style.left = current.clientX + "px";
      tag.style.top = current.clientY + "px";
      selectAt((x / rect.width) * 360 - 180, latAt(y, rect.height));
    });
  });

  frame.addEventListener("mouseleave", function () {
    tag.hidden = true;
    if (hoverFrame) {
      cancelAnimationFrame(hoverFrame);
      hoverFrame = 0;
    }
    hoverEvent = null;
    if (!pinned) applySelection(null);
  });

  frame.addEventListener("click", function (event) {
    if (event.target.closest(".pill") || event.target.closest(".readout")) return;
    const rect = frame.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
    if (pinned) {
      pinned = false;
      readout.classList.remove("is-pinned");
      if (inside) selectAt((x / rect.width) * 360 - 180, latAt(y, rect.height));
      return;
    }
    if (!inside) return;
    selectAt((x / rect.width) * 360 - 180, latAt(y, rect.height));
    pinned = true;
    readout.classList.add("is-pinned");
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && pinned) {
      pinned = false;
      applySelection(null);
      tag.hidden = true;
    }
  });

  function revealApp() {
    buildPills();
    layoutPills();
    drawBase();
    drawHi();
    renderPanel(new Date());
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        document.documentElement.classList.add("is-ready");
      });
    });
  }

  revealApp();

  window.addEventListener("resize", function () {
    drawBase();
    drawHi();
    layoutPills();
  });

  setInterval(function () {
    renderPanel(new Date());
  }, 1000);
})();
