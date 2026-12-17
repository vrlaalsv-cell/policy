/* 국회·행정부 에너지 성향 대시보드 — 프론트 로직 (의원 1인 = 육각형 1개) */
(function () {
  "use strict";
  var D = window.APP_DATA;
  if (!D) { document.body.innerHTML = "<p style='padding:24px'>데이터를 불러오지 못했습니다 (data.js).</p>"; return; }

  var META = D.meta, SIDO = D.sido, MEMBERS = D.members;
  var BIZ = META.businesses.filter(function (b) { return b.id !== "all"; });
  var byId = {}; MEMBERS.forEach(function (m) { byId[m.id] = m; });

  // 이름/순서
  var SIDONAME = {}, SIDOORDER = [];
  SIDO.forEach(function (s) { SIDONAME[s.code] = s.name; SIDOORDER.push(s.code); });
  function regionOf(m) { return m.sido; }

  var state = { view: "assembly", business: "all", region: "ALL", query: "" };

  // ---------- helpers ----------
  function partyColor(p) { return (META.parties[p] && META.parties[p].color) || "#8894A6"; }
  function partyShort(p) { return (META.parties[p] && META.parties[p].short) || p; }
  function stanceInfo(l) { return META.stance[l] || META.stance.unknown; }
  function mode(arr) { var c = {}, o = []; arr.forEach(function (v) { if (c[v] == null) { c[v] = 0; o.push(v); } c[v]++; }); var b = o[0], bn = -1; o.forEach(function (k) { if (c[k] > bn) { bn = c[k]; b = k; } }); return b != null ? b : "unknown"; }
  function overallStance(m) { return mode(BIZ.map(function (b) { return m.stance[b.id] || "unknown"; })); }
  function stanceOf(m, biz) { return biz === "all" ? overallStance(m) : (m.stance[biz] || "unknown"); }
  function hexColor(m) { return state.business === "all" ? partyColor(m.party) : stanceInfo(stanceOf(m, state.business)).color; }
  function bizLabel(id) { var b = META.businesses.find(function (x) { return x.id === id; }); return b ? b.label : id; }
  // 외부(기사) 문자열은 그대로 innerHTML 에 넣지 않는다.
  var ESCMAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ESCMAP[c]; }); }
  function safeUrl(u) { return /^https?:\/\//i.test(String(u || "")) ? String(u) : ""; }
  // 회의록 문자열에서 날짜(YYYY.MM.DD 또는 YYYY-MM-DD) 추출 → 비교용 정수(YYYYMMDD)
  function meetingTime(s) { var m = String(s || "").match(/(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/); return m ? (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]) : 0; }
  // 근거 발언을 회의록 날짜 역순(최신 먼저)으로 정렬한 복사본 반환
  function byMeetingDesc(arr) { return (arr || []).slice().sort(function (a, b) { return meetingTime(b.meeting) - meetingTime(a.meeting); }); }

  // ---------- hex packing (axial, pointy-top) ----------
  var SIZE = 11, DRAW = SIZE * 0.9, PAD = 14;
  function corners(cx, cy) {
    var p = [];
    for (var i = 0; i < 6; i++) { var a = Math.PI / 180 * (60 * i - 30); p.push((cx + DRAW * Math.cos(a)).toFixed(1) + "," + (cy + DRAW * Math.sin(a)).toFixed(1)); }
    return p.join(" ");
  }

  // 정당별 반원(半円) 의석 배치도: 큰 정당부터 좌→우로 이어붙여, 여러 겹의 아치 행(row)에
  // 걸친 "쐐기" 모양으로 뭉치게 배치한다. 육각형 1개 = 의원 1명(비례대표도 동일하게 포함).
  var cellOf = {};      // memberId -> {fx,fy}
  var partySpan = {};   // party -> {mid, count} (라벨 위치용)
  var ARC_LABEL_R = 0;
  (function layout() {
    var ARC_SPACING = SIZE * 1.9;   // 행 안/행 간 최소 중심 간격
    var ARC_R0 = SIZE * 12;         // 안쪽 반지름(가운데 캡션 공간 확보)
    var rows = [], r = ARC_R0, totalCap = 0;
    while (totalCap < MEMBERS.length) {
      var cap = Math.round(Math.PI * r / ARC_SPACING) + 1;
      rows.push({ r: r, cap: cap, count: cap }); totalCap += cap; r += ARC_SPACING;
    }
    // 초과분(shortfall)은 한 행에 몰아서 자르지 않고 모든 행에 골고루 조금씩 나눠서 뺀다.
    // (한 행을 통째로 비우면 그 행의 좌석이 폭 전체에 늘어나며 정당 뭉치가 흐트러짐)
    var shortfall = totalCap - MEMBERS.length, ri = 0;
    while (shortfall > 0) {
      if (rows[ri % rows.length].count > 1) { rows[ri % rows.length].count--; shortfall--; }
      ri++;
    }
    var slots = [];
    rows.forEach(function (row) {
      var step = row.cap > 1 ? Math.PI / (row.cap - 1) : 0;
      for (var j = 0; j < row.count; j++) { slots.push({ r: row.r, angle: Math.round((Math.PI - j * step) * 1e6) / 1e6 }); }
    });
    slots.sort(function (a, b) { return (b.angle - a.angle) || (a.r - b.r); }); // 왼쪽(π) → 오른쪽(0)

    var byParty = {};
    MEMBERS.forEach(function (m) { (byParty[m.party] = byParty[m.party] || []).push(m); });
    var partyOrder = Object.keys(byParty).sort(function (a, b) { return byParty[b].length - byParty[a].length; });
    var k = 0;
    partyOrder.forEach(function (p) {
      var list = byParty[p], angles = [];
      list.forEach(function (m) {
        var s = slots[k++];
        cellOf[m.id] = { fx: s.r * Math.cos(s.angle), fy: -s.r * Math.sin(s.angle) };
        angles.push(s.angle);
      });
      partySpan[p] = { mid: (Math.max.apply(null, angles) + Math.min.apply(null, angles)) / 2, count: list.length };
    });
    ARC_LABEL_R = rows[rows.length - 1].r + SIZE * 2.5;
  })();
  function posOf(m) { var c = cellOf[m.id]; if (!c) return null; return { x: c.fx, y: c.fy }; }

  // ---------- filter chips ----------
  function renderChips() {
    var host = document.getElementById("filterChips"); host.innerHTML = "";
    META.businesses.forEach(function (b) {
      var el = document.createElement("button");
      el.className = "chip" + (state.business === b.id ? " on" : "");
      el.textContent = b.label;
      el.onclick = function () { state.business = b.id; renderAll(); };
      host.appendChild(el);
    });
  }

  // ---------- map ----------
  function currentIds() {
    var s = {}; currentMembers().forEach(function (m) { s[m.id] = true; }); return s;
  }
  function renderMap() {
    var _mapEl = document.getElementById("map");
    if (state.business !== "all") { _mapEl.style.maxWidth = "none"; renderBizBoard(_mapEl); return; }
    _mapEl.style.maxWidth = "";
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    MEMBERS.forEach(function (m) {
      var p = posOf(m); if (!p) return;
      if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y; if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
    });
    var W = (maxX - minX) + PAD * 2 + DRAW * 2, H = (maxY - minY) + PAD * 2 + DRAW * 2;
    var ox = -minX + PAD + DRAW, oy = -minY + PAD + DRAW;
    var filtering = state.region !== "ALL" || state.query.trim() !== "";
    var ids = filtering ? currentIds() : null;

    var svg = '<svg viewBox="0 0 ' + W.toFixed(0) + ' ' + H.toFixed(0) + '" role="img" aria-label="국회의원 육각 지도">';
    MEMBERS.forEach(function (m) {
      var p = posOf(m); if (!p) return;
      var dim = ids && !ids[m.id] ? " dim" : "";
      svg += '<polygon class="hexm' + dim + '" data-id="' + m.id + '" fill="' + hexColor(m) + '" points="' + corners(p.x + ox, p.y + oy) + '">' +
        '<title>' + esc(m.name + " · " + partyShort(m.party) + " · " + m.district) + "</title></polygon>";
    });
    // 정당별 라벨 (해당 정당 쐐기의 바깥쪽)
    Object.keys(partySpan).forEach(function (p) {
      var sp = partySpan[p];
      var lx = ARC_LABEL_R * Math.cos(sp.mid) + ox, ly = -ARC_LABEL_R * Math.sin(sp.mid) + oy;
      svg += '<text class="region-label" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '">' + partyShort(p) + " " + sp.count + "석</text>";
    });
    // 가운데 캡션
    svg += '<text class="region-label" x="' + ox.toFixed(1) + '" y="' + (SIZE * 2 + oy).toFixed(1) + '">국회의원 · 총 ' + MEMBERS.length + "석</text>";
    svg += "</svg>";

    var map = document.getElementById("map");
    map.innerHTML = svg;
    map.querySelector("svg").addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest(".hexm") : null;
      if (t) openModal(byId[t.getAttribute("data-id")]);
    });
    document.getElementById("mapTitle").textContent = "의석 배치도 · " + Object.keys(cellOf).length + "석" + (state.business === "all" ? " (정당)" : " (" + bizLabel(state.business) + " 우호도)");
    renderLegend();
  }

  // 사업 선택 시: 우호/중립/비우호 3열 보드 (발언 많은 의원 TOP5 + 대표 발언)
  function renderBizBoard(mapEl) {
    document.getElementById("legend").innerHTML = "";
    var biz = state.business;
    document.getElementById("mapTitle").textContent = bizLabel(biz) + " 발언 의원 · 우호 / 중립 / 비우호";
    var BOARD = (window.BIZ_BOARD || {})[biz];
    if (!BOARD) { mapEl.innerHTML = '<div class="bb-empty">보드 데이터가 없습니다.</div>'; return; }
    var cols = [["favor", "우호"], ["neutral", "중립"], ["oppose", "비우호"]];
    var html = '<div class="bizboard">';
    cols.forEach(function (c) {
      var s = stanceInfo(c[0]), list = BOARD[c[0]] || [];
      html += '<div class="bbcol"><div class="bbhd" style="background:' + s.bg + ";color:" + s.color + '">' + c[1] + ' <span>' + list.length + '명</span></div>';
      if (!list.length) { html += '<div class="bb-empty">해당 발언 의원 없음</div>'; }
      list.forEach(function (p) {
        var body = p.summary ? '<div class="bbsum">' + esc(p.summary) + "</div>"
          : '<div class="bbq">' + (p.quotes || []).map(function (q) { return '<div class="bbqi">“' + esc(q) + '”</div>'; }).join("") + "</div>";
        html += '<div class="bbcard" data-id="' + p.id + '"><div class="bbtop"><span class="pchip" style="background:' + partyColor(p.party) + '">' + partyShort(p.party) + '</span><span class="bbnm">' + esc(p.name) + '</span><span class="bbcnt">발언 ' + p.count + '건</span></div>' + body + "</div>";
      });
      html += "</div>";
    });
    html += "</div>";
    mapEl.innerHTML = html;
    Array.prototype.forEach.call(mapEl.querySelectorAll(".bbcard"), function (el) {
      el.addEventListener("click", function () { openModal(byId[el.getAttribute("data-id")]); });
    });
  }

  function renderLegend() {
    var host = document.getElementById("legend"); host.innerHTML = "";
    function item(color, label) { return '<span class="lg"><span class="sw" style="background:' + color + '"></span>' + label + "</span>"; }
    var html = "";
    if (state.business === "all") {
      var present = {}; MEMBERS.forEach(function (m) { present[m.party] = true; });
      Object.keys(META.parties).forEach(function (p) { if (present[p]) html += item(META.parties[p].color, partyShort(p)); });
    } else {
      ["favor", "neutral", "oppose", "unknown"].forEach(function (k) { html += item(META.stance[k].color, META.stance[k].label); });
    }
    host.innerHTML = html;
  }

  // ---------- stats ----------
  function renderStats() {
    // '자료없음'을 중립에 합산하면 안 된다 — 분석 전(unknown) 의원까지 중립으로 읽혀 수치가 왜곡된다.
    var list = currentMembers(), f = 0, n = 0, o = 0, u = 0;
    list.forEach(function (m) {
      var s = stanceOf(m, state.business);
      if (s === "favor") f++; else if (s === "oppose") o++; else if (s === "neutral") n++; else u++;
    });
    document.getElementById("stats").innerHTML =
      stat(list.length, "표시 의원") + stat(f, "우호", META.stance.favor.color) + stat(n, "중립", META.stance.neutral.color) +
      stat(o, "비우호", META.stance.oppose.color) + stat(u, "자료없음", META.stance.unknown.color);
  }
  function stat(n, l, c) { return '<div class="stat"><div class="n"' + (c ? ' style="color:' + c + '"' : "") + ">" + n + '</div><div class="l">' + l + "</div></div>"; }

  // ---------- list ----------
  // 성향이 밝혀진 사업 수(0~6). 카드에 '-'(자료없음)가 적을수록 큰 값 = 정보가 많은 의원.
  function knownCount(m) {
    var n = 0;
    BIZ.forEach(function (b) { var s = m.stance[b.id]; if (s && s !== "unknown") n++; });
    return n;
  }
  function currentMembers() {
    var q = state.query.trim();
    var list = MEMBERS.filter(function (m) {
      if (state.region !== "ALL" && regionOf(m) !== state.region) return false;
      if (q && (m.name + " " + m.party + " " + m.district).indexOf(q) < 0) return false;
      return true;
    });
    // 정보가 많은 의원부터: 성향이 밝혀진 사업 수 → 근거 발언 수 → 이름(가나다).
    // 사업 필터가 켜져 있으면 그 사업의 성향(우호→중립→비우호→자료없음)을 먼저 본다.
    var ord = { favor: 0, neutral: 1, oppose: 2, unknown: 3 };
    list.sort(function (a, b) {
      if (state.business !== "all") {
        var d = ord[stanceOf(a, state.business)] - ord[stanceOf(b, state.business)];
        if (d) return d;
      }
      var ka = knownCount(a), kb = knownCount(b);
      if (ka !== kb) return kb - ka;
      var qa = (a.quotes || []).length, qb = (b.quotes || []).length;
      if (qa !== qb) return qb - qa;
      return a.name.localeCompare(b.name, "ko");
    });
    return list;
  }
  function badge(bizId, level) {
    var s = stanceInfo(level);
    return '<span class="badge" style="background:' + s.bg + ";color:" + s.color + ";border-color:" + s.color + '33"><span class="bl">' + bizLabel(bizId) + "</span>" + s.label + "</span>";
  }
  function renderRegionSelect() {
    var sel = document.getElementById("regionSel");
    if (sel.options.length) { sel.value = state.region; return; }
    var counts = {}; MEMBERS.forEach(function (m) { counts[regionOf(m)] = (counts[regionOf(m)] || 0) + 1; });
    var html = '<option value="ALL">전체 지역 (' + MEMBERS.length + ")</option>";
    SIDOORDER.forEach(function (code) { if (counts[code]) html += '<option value="' + code + '">' + SIDONAME[code] + " (" + counts[code] + ")</option>"; });
    sel.innerHTML = html; sel.value = state.region;
    sel.onchange = function () { state.region = sel.value; renderMap(); renderStats(); renderCards(); };
  }
  function renderCards() {
    var list = currentMembers(), host = document.getElementById("cards"); host.innerHTML = "";
    document.getElementById("listCount").textContent = list.length + "명";
    document.getElementById("listTitle").textContent = "의원 목록" + (state.business !== "all" ? " · " + bizLabel(state.business) : "");
    var frag = document.createDocumentFragment();
    list.forEach(function (m) {
      var card = document.createElement("div"); card.className = "mcard";
      var pc = partyColor(m.party);
      var html = '<div class="row1"><span class="pchip" style="background:' + pc + '">' + esc(partyShort(m.party)) + '</span><span class="nm">' + esc(m.name) + "</span></div>";
      html += '<div class="meta">' + esc(m.district + " · " + (m.committee[0] || "")) + "</div>";
      if (state.business === "all") {
        html += '<div class="badges">' + BIZ.map(function (b) { return badge(b.id, m.stance[b.id] || "unknown"); }).join("") + "</div>";
      } else {
        var s = stanceInfo(m.stance[state.business] || "unknown");
        html += '<div class="bigstance"><span class="lv" style="background:' + s.bg + ";color:" + s.color + '">' + s.label + '</span><span style="font-size:12px;color:var(--muted)">' + bizLabel(state.business) + "</span></div>";
      }
      card.innerHTML = html;
      card.onclick = function () { openModal(m); };
      frag.appendChild(card);
    });
    host.appendChild(frag);
  }

  // ---------- 최근 기사 (window.NEWS_DATA — pipeline/5_collect_news.mjs 산출물) ----------
  var NEWS = window.NEWS_DATA || null;
  var NEWSMETA = (NEWS && NEWS.meta) || { days: 90, source: "", collectedAt: "" };
  var NEWSLAB = {};
  ((NEWS && NEWS.labels) || []).forEach(function (l) { NEWSLAB[l.id] = l; });
  function newsOf(m) { return (NEWS && NEWS.byMember && NEWS.byMember[m.id]) || m.news || []; }
  function newsChip(id) {
    var l = NEWSLAB[id] || { label: id, color: "#5c6b82", bg: "#eef3fb" };
    return '<span class="nlab" style="background:' + l.bg + ";color:" + l.color + '">' + esc(l.label) + "</span>";
  }
  // 발췌문에서 걸린 키워드만 굵게. (기사 텍스트는 외부 문자열이라 반드시 esc 먼저)
  function markKeyword(text, kw) {
    var out = esc(text);
    if (!kw) return out;
    var k = esc(kw), i = out.indexOf(k);
    if (i < 0) return out;
    return out.slice(0, i) + "<b>" + k + "</b>" + out.slice(i + k.length);
  }
  // 사업 필터가 켜져 있으면 그 에너지원 기사를 위로. (원전은 사업 목록에 없어 필터 대상 아님)
  function newsDate(a) { var d = new Date(a.date || 0).getTime(); return isNaN(d) ? 0 : d; }
  function newsSorted(m) {
    var list = newsOf(m).slice();
    // 항상 최신순. 사업 필터가 켜져 있어도 순서를 바꾸지 않고, 해당 기사에 강조 테두리만 준다
    // (오래된 기사가 위로 올라오면 "최신 소식"으로 안 읽히기 때문).
    list.sort(function (a, b) { return newsDate(b) - newsDate(a); });
    return list;
  }
  function newsHTML(m) {
    var list = newsSorted(m), days = NEWSMETA.days || 90;
    var h = '<div style="display:flex;align-items:baseline;gap:8px;margin:16px 0 4px">' +
      '<span style="font-size:13px;font-weight:800;color:var(--brand)">최근 기사</span>' +
      '<span style="font-size:11.5px;color:var(--muted)">최근 ' + days + "일 · " + list.length + "건</span></div>";
    if (!list.length) {
      return h + '<div class="nwempty">최근 ' + days + "일 내 에너지(LNG·수소·원전·재생E·도시가스·전력) 관련 기사가 없습니다." +
        (NEWS ? "" : " <b>news.js 미생성</b> — <code>npm run collect:news</code> 실행 후 표시됩니다.") + "</div>";
    }
    h += list.map(function (a) {
      var hl = state.business !== "all" && (a.labels || []).indexOf(state.business) >= 0;
      var url = safeUrl(a.url || a.link);      // url = 복원된 언론사 원문, link = Google 뉴스 경유
      var t = esc(a.title);
      return '<div class="nw' + (hl ? " hl" : "") + '">' +
        '<div class="nlabs">' + (a.labels || []).map(newsChip).join("") + "</div>" +
        (url ? '<a class="nwt" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + t + "</a>"
             : '<span class="nwt">' + t + "</span>") +
        (a.excerpt ? '<div class="nwx">' + markKeyword(a.excerpt, a.hl) + "</div>" : "") +
        '<div class="nwm">' + esc(a.press || "") + (a.press && a.date ? " · " : "") + esc(a.date || "") + "</div></div>";
    }).join("");
    h += '<div class="nwsrc">출처: ' + esc(NEWSMETA.source === "naver" ? "네이버 뉴스 검색" : "Google 뉴스") +
      (NEWSMETA.collectedAt ? " · 수집 " + esc(NEWSMETA.collectedAt) : "") +
      " · 이름·에너지 키워드로 자동 수집한 목록이라 <b>동명이인·무관 기사</b>가 섞일 수 있습니다.</div>";
    return h;
  }

  // ---------- modal ----------
  function openModal(m) {
    if (!m) return;
    var pc = partyColor(m.party);
    var termsTxt = m.terms ? m.terms + "선" : "-";
    var commTxt = (m.committee && m.committee.length) ? m.committee.join(", ") : "-";
    var h = '<div class="mhd"><div><div style="display:flex;align-items:center;gap:8px"><span class="pchip" style="background:' + pc + '">' + esc(partyShort(m.party)) + '</span><span style="font-size:19px;font-weight:800">' + esc(m.name) + '</span></div></div>' +
      '<button class="x" aria-label="닫기">×</button></div><div class="mbd">';
    h += '<div class="mprofile-wrap">' +
      // 화면용 썸네일(320px, 장당 25KB 안쪽)을 쓴다 — 원본(parliament_photos, 최대 22MB)은 그대로 둔다.
      // 썸네일은 scripts/make_thumbs.sh 로 만든다. 없으면 사진 칸을 숨긴다(깨진 이미지 아이콘 방지).
      '<div class="mprofile-photo"><img src="images/parliament_thumbs/' + esc(m.name) + '.jpg"' +
      ' loading="lazy" onerror="this.parentNode.style.display=\'none\'"' +
      ' alt="' + esc(m.name) + '"></div>' +
      '<div class="mprofile">' +
      '<div><span class="pl">정당</span><span class="pv">' + esc(m.party) + '</span></div>' +
      '<div><span class="pl">선거구</span><span class="pv">' + esc(m.district) + '</span></div>' +
      '<div><span class="pl">선수</span><span class="pv">' + esc(termsTxt) + '</span></div>' +
      '<div><span class="pl">소속위원회</span><span class="pv">' + esc(commTxt) + '</span></div>' +
      '</div></div>';
    h += '<div style="font-size:13px;font-weight:800;color:var(--brand);margin:4px 0 2px">사업별 우호도</div><div class="stancegrid">' +
      BIZ.map(function (b) { var s = stanceInfo(m.stance[b.id] || "unknown"); return '<div class="sg"><div class="b">' + b.label + '</div><div class="v" style="background:' + s.bg + ";color:" + s.color + '">' + s.label + "</div></div>"; }).join("") + "</div>";
    h += aiHTML(m.ai);
    h += '<div style="font-size:13px;font-weight:800;color:var(--brand);margin:6px 0 2px">근거 발언</div>';
    if (m.quotes && m.quotes.length) {
      h += byMeetingDesc(m.quotes).map(function (q) {
        var hl = (state.business !== "all" && q.biz === state.business);
        var src = q.meeting ? "📄 " + q.meeting : ((q.confer || "") + (q.date ? " · " + q.date : ""));
        var body = (q.core != null)
          ? (q.pre ? esc(q.pre) + " " : "") + "<b>" + esc(q.core) + "</b>" + (q.post ? " " + esc(q.post) : "")
          : esc(q.text || "");
        return '<div class="qt" style="' + (hl ? "border-left-color:#0f7a4d;background:#eefaf3" : "") + '"><span class="badge" style="background:#eef3fb;color:#264a7d;border-color:#d7e2f4;margin-right:6px">' + bizLabel(q.biz) + "</span>" + body +
          '<div class="qmeta"><a href="https://record.assembly.go.kr/assembly/" target="_blank">' + esc(src || "출처 미상") + "</a></div></div>";
      }).join("");
    } else { h += '<div style="font-size:13px;color:var(--muted)">등록된 발언이 없습니다.</div>'; }
    var disc = META.stancePending
      ? "ℹ 명단·지역구·정당은 <b>실제 22대 국회의원</b>(위키백과 기준)입니다. 에너지 성향은 <b>아직 분석 전(자료부족)</b> — 회의록 분석(파이프라인) 후 채워집니다."
      : "⚠ 성향 라벨은 회의록 발언을 AI가 요약·분류한 <b>참고용</b> 정보입니다. 반드시 근거 원문·출처와 함께 확인하세요." + (META.isSample ? " 현재 화면은 <b>가상 샘플 데이터</b>입니다." : "");
    h += '<div class="disc">' + disc + '</div>';
    h += newsHTML(m);            // 최하단: 최근 3개월 에너지 기사 (에너지원 라벨 포함)
    h += '</div>';
    var modal = document.getElementById("modal"); modal.innerHTML = h;
    modal.querySelector(".x").onclick = closeModal;
    document.getElementById("overlay").classList.add("on");
  }
  function closeModal(){ document.getElementById("overlay").classList.remove("on"); }
  // AI 종합 분석 섹션 (사전 생성된 요약: 발언+기사+성향 종합)
  function aiHTML(o) {
    if (!o || !o.analysis) return "";
    return '<div class="aibox"><div class="aihd"><span class="aiic">🧠</span> AI 종합 분석<span class="aitag">AI 생성 · 참고용</span></div>' +
      (o.headline ? '<div class="aihl">' + esc(o.headline) + "</div>" : "") +
      '<div class="aitx">' + esc(o.analysis) + "</div></div>";
  }

  // ---------- view toggle ----------
  function renderViewToggle() {
    Array.prototype.forEach.call(document.querySelectorAll("#viewToggle button"), function (b) {
      b.classList.toggle("on", b.getAttribute("data-view") === state.view);
      b.onclick = function () { state.view = b.getAttribute("data-view"); applyView(); };
    });
  }
  function applyView() {
    var asm = state.view === "assembly";
    document.getElementById("assemblyView").classList.toggle("hidden", !asm);
    document.getElementById("cabinetView").classList.toggle("hidden", asm);
    document.getElementById("filterbarWrap").classList.toggle("hidden", !asm);
    renderViewToggle();
  }

  function renderAll() { renderChips(); renderRegionSelect(); renderMap(); renderStats(); renderCards(); }

  // ---------- init ----------
  var badgeEl = document.getElementById("sampleBadge");
  if (META.isSample) { badgeEl.textContent = "샘플 데이터"; badgeEl.classList.remove("hidden"); }
  else if (META.stancePending) { badgeEl.textContent = "실명단 · 성향 분석 전"; badgeEl.classList.remove("hidden"); }
  else badgeEl.classList.add("hidden");
  document.getElementById("foot").innerHTML = "데이터 갱신: " + META.updatedAt +
    (META.isSample ? " · 현재 <b>샘플</b> 데이터 (실데이터는 파이프라인 실행 후 반영)"
      : META.stancePending ? " · 실제 22대 국회의원 명단(위키백과 기준). <b>에너지 성향은 회의록 분석 후</b> 채워집니다."
        : "");
  document.getElementById("overlay").onclick = function (e) { if (e.target.id === "overlay") closeModal(); };
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeModal(); });
  var search = document.getElementById("search");
  search.oninput = function () { state.query = search.value; renderMap(); renderStats(); renderCards(); };

  // 청와대 조직도 — 장관 렌더 (2026-12-17 기준, 임명이 끝난 사람만 — 후보자는 안 넣는다. 근거는 data/cabinet_roles.json sources)
  var CABINET = [
    { pos: "교육부장관", who: "공석", vacant: true }, { pos: "외교부장관", who: "임웅순" },
    { pos: "통일부장관", who: "정동영", concurrent: true }, { pos: "법무부장관", who: "이용철" },
    { pos: "국방부장관", who: "강신철" }, { pos: "행정안전부장관", who: "한준호", concurrent: true },
    { pos: "국가보훈부장관", who: "권오을" }, { pos: "문화체육관광부장관", who: "강유정" },
    { pos: "농림축산식품부장관", who: "송미령" }, { pos: "산업통상부장관", who: "김정관", energy: true },
    { pos: "보건복지부장관", who: "정은경" }, { pos: "기후에너지환경부장관", who: "김성환", concurrent: true, energy: true },
    { pos: "고용노동부장관", who: "김영훈" }, { pos: "성평등가족부장관", who: "원민경" },
    { pos: "국토교통부장관", who: "홍지선" }, { pos: "해양수산부장관", who: "황종우" },
    { pos: "중소벤처기업부장관", who: "이소영", concurrent: true }, { pos: "기획예산처장관", who: "박홍근", concurrent: true }
  ];
  (function renderCabinet() {
    var host = document.getElementById("ministers"); if (!host) return;
    host.innerHTML = CABINET.map(function (m) {
      var cls = "org-box" + (m.energy ? " energy" : "") + (m.concurrent ? " concurrent" : "") + (m.vacant ? " vacant" : "");
      return '<div class="' + cls + '"><span class="pos">' + m.pos + '</span><span class="who">' + m.who + "</span></div>";
    }).join("");
  })();

  // ── 청와대 회의록 분석 (window.CABINET_DATA) ──
  var CAB = window.CABINET_DATA || null;
  function bizLabelC(id) { return bizLabel(id); } // META.businesses 기반(bizLabel)과 동일 — 하드코딩 중복 제거
  function stmtHTML(q) {
    var s = stanceInfo(q.stance);
    var biz = (q.businesses || []).map(bizLabelC).join(", ");
    return '<div class="stmt"><div class="sh">' +
      (q.speaker ? '<span class="sp">' + esc(q.speaker) + '</span><span class="rl">' + esc(q.role || "") + "</span>" : "") +
      '<span class="slv" style="background:' + s.color + '">' + s.label + "</span>" +
      (biz ? '<span class="rl">[' + esc(biz) + "]</span>" : "") +
      '<span class="mt">' + esc(q.meeting || "") + "</span></div>" +
      // 회의록 원문에 '<2급비밀>' 같은 꺾쇠가 있어 그대로 넣으면 태그로 먹혀 사라진다 → esc. hwpx 찌꺼기 태그는 지운다.
      '<div class="qt">“' + esc(String(q.quote || "").replace(/<hp:[^>]*>/g, " ")) + '”</div>' + (q.note ? '<div class="nt">→ ' + esc(q.note) + "</div>" : "") + "</div>";
  }
  function enrichCabinet() {
    if (!CAB) return;
    var byName = {}; CAB.speakers.forEach(function (s) { byName[s.name] = s; });
    // 대통령(이재명): 명패엔 색점을 표시하지 않되, 클릭하면 사업별 성향·근거발언 모달을 연다
    var plate = document.querySelector("#cabinetView .president-plate");
    var pres = byName["이재명"];
    if (plate && pres && !plate.getAttribute("data-enriched")) {
      plate.setAttribute("data-enriched", "1");
      plate.classList.add("clickable");
      plate.setAttribute("title", "이재명 대통령 · 사업별 성향·근거발언 보기");
      plate.addEventListener("click", function () { openCabinetModal(pres); });
    }
    Array.prototype.forEach.call(document.querySelectorAll("#cabinetView .org-box"), function (box) {
      var whoEl = box.querySelector(".who"); if (!whoEl) return;
      var sp = byName[whoEl.textContent.trim()]; if (!sp) return;
      var chips = BIZ.filter(function (b) { return sp.stance[b.id] && sp.stance[b.id] !== "unknown"; })
        .map(function (b) { var s = stanceInfo(sp.stance[b.id]); return '<span class="ob" style="background:' + s.color + '" title="' + b.label + " " + s.label + '">' + b.label + "</span>"; }).join("");
      if (chips) { var row = document.createElement("div"); row.className = "obadges"; row.innerHTML = chips; box.appendChild(row); }
      box.classList.add("clickable");
      box.addEventListener("click", function () { openCabinetModal(sp); });
    });
  }
  function openCabinetModal(sp) {
    var h = '<div class="mhd"><div><div style="font-size:19px;font-weight:800">' + esc(sp.name) + '</div><div style="font-size:12.5px;color:var(--muted);margin-top:5px">' + esc(sp.role || "") + " · 회의록 발언 " + sp.count + '건</div></div><button class="x" aria-label="닫기">×</button></div><div class="mbd">';
    h += '<div style="display:flex;gap:14px;margin-bottom:16px">' +
      '<div style="flex:0 0 140px;width:140px;height:160px;border-radius:12px;overflow:hidden;background:#f8fafd;border:1px solid var(--line);flex-shrink:0"><img src="images/bluehouse_photos/' + esc(sp.name) + '.jpg" style="width:100%;height:100%;object-fit:cover" onerror="this.parentElement.style.display=\'none\'"></div>' +
      '<div style="flex:1">' +
      '<div style="font-size:13px;font-weight:800;color:var(--brand);margin-bottom:8px">사업별 성향</div><div class="stancegrid">' +
      BIZ.map(function (b) { var s = stanceInfo(sp.stance[b.id] || "unknown"); return '<div class="sg"><div class="b">' + b.label + '</div><div class="v" style="background:' + s.bg + ";color:" + s.color + '">' + s.label + "</div></div>"; }).join("") + "</div>" +
      '</div></div>';
    h += aiHTML(sp.ai);
    h += '<div style="font-size:13px;font-weight:800;color:var(--brand);margin:6px 0 4px">근거 발언 (' + sp.quotes.length + ")</div>";
    h += byMeetingDesc(sp.quotes).map(stmtHTML).join("");
    h += '<div class="disc">회의록 원문 발췌 기반. 성향은 SK E&amp;S 사업 관점(우호/중립/비우호) 해석입니다.</div>';
    h += newsHTML({ id: "CAB:" + sp.name, name: sp.name });
    h += "</div>";
    var modal = document.getElementById("modal"); modal.innerHTML = h;
    modal.querySelector(".x").onclick = closeModal;
    document.getElementById("overlay").classList.add("on");
  }
  // 조직도 각주의 회의 수·반영 기간은 데이터에서 채운다 (하드코딩하면 갱신할 때마다 낡는다)
  function renderOrgNote() {
    if (!CAB) return;
    var dates = [];
    CAB.speakers.forEach(function (sp) {
      (sp.quotes || []).forEach(function (q) {
        var m = String(q.meeting || "").match(/(\d{4}-\d{2})-\d{2}/);
        if (m) dates.push(m[1]);
      });
    });
    dates.sort();
    var meetings = {};
    CAB.speakers.forEach(function (sp) { (sp.quotes || []).forEach(function (q) { if (q.meeting) meetings[q.meeting] = 1; }); });
    var n = Object.keys(meetings).length;
    var el = document.getElementById("orgMeetingCount");
    if (el && n) el.textContent = "(" + n + "회)";
    var er = document.getElementById("orgMeetingRange");
    if (er && dates.length) er.textContent = " 현재 반영: " + dates[0] + " ~ " + dates[dates.length - 1] + " 회의.";
  }
  function renderCabinetSummary() {
    if (!CAB) return; var host = document.getElementById("cabSummary"); if (!host) return;
    function cs(n, l, c) { return '<div class="cs"><div class="n"' + (c ? ' style="color:' + c + '"' : "") + ">" + n + '</div><div class="l">' + l + "</div></div>"; }
    host.innerHTML = cs(CAB.totalStatements, "발췌 발언") + cs(CAB.speakers.length, "발언자") +
      cs(CAB.stanceCount.favor || 0, "우호", META.stance.favor.color) + cs(CAB.stanceCount.neutral || 0, "중립", META.stance.neutral.color) + cs(CAB.stanceCount.oppose || 0, "비우호", META.stance.oppose.color);
  }
  var cabBiz = "all";
  function renderCabChips() {
    if (!CAB) return; var host = document.getElementById("cabBizChips"); if (!host) return; host.innerHTML = "";
    META.businesses.forEach(function (b) {
      var cnt = b.id === "all" ? CAB.totalStatements : (CAB.bizCount[b.id] || 0);
      var el = document.createElement("button"); el.className = "chip" + (cabBiz === b.id ? " on" : "");
      el.textContent = b.label + " " + cnt; el.onclick = function () { cabBiz = b.id; renderCabChips(); renderCabStatements(); };
      host.appendChild(el);
    });
  }
  function renderCabStatements() {
    if (!CAB) return; var host = document.getElementById("cabStatements"); if (!host) return;
    var list;
    if (cabBiz === "all") { var seen = {}; list = []; BIZ.forEach(function (b) { (CAB.byBusiness[b.id] || []).forEach(function (q) { var k = q.speaker + "|" + (q.quote || "").slice(0, 30); if (!seen[k]) { seen[k] = 1; list.push(q); } }); }); }
    else list = (CAB.byBusiness[cabBiz] || []).slice();
    // 성향(비우호 먼저) → 최신 회의 순.
    // ⚠ 예전엔 2차 정렬이 meeting **문자열** 비교였다. "제7회…" > "제48회…" > "제27회…" 처럼
    //   '제' 다음 글자(7>4>2)로 비교돼 사실상 회차 번호 첫 자리 내림차순이었다 — 날짜와 무관.
    var ord = { oppose: 0, favor: 1, neutral: 2 };
    list.sort(function (a, b) { return (ord[a.stance] - ord[b.stance]) || (meetingTime(b.meeting) - meetingTime(a.meeting)); });
    var cntEl = document.getElementById("cabStmtCount"); if (cntEl) cntEl.textContent = list.length + "건";
    host.innerHTML = list.map(stmtHTML).join("") || '<div style="color:var(--muted);font-size:13px">해당 사업 발언이 없습니다.</div>';
  }

  // 처음(랜딩) 화면 + ?view 딥링크
  var landing = document.getElementById("landing");
  function enterView(v) { state.view = v; if (landing) landing.classList.add("hidden"); applyView(); }
  Array.prototype.forEach.call(document.querySelectorAll("#landing .navcard"), function (c) {
    c.onclick = function () { enterView(c.getAttribute("data-view")); };
  });
  var initialView = new URLSearchParams(location.search).get("view");
  if (initialView === "cabinet" || initialView === "assembly") { state.view = initialView; if (landing) landing.classList.add("hidden"); }
  document.getElementById("homeBtn").onclick = function () { if (landing) landing.classList.remove("hidden"); };
  var brandLogo = document.querySelector(".brandwrap");
  if (brandLogo) { brandLogo.style.cursor = "pointer"; brandLogo.onclick = function () { if (landing) landing.classList.remove("hidden"); }; }

  // 최근 기사 갱신 시각 표시 — 뉴스 자동 수집(하루 1회 07시 KST — 2026-10-30 하루 5회에서 줄임)의 실측 시각.
  //  ⚠ 예전엔 🔄 업데이트 버튼을 누른 시각(localStorage)을 보여줬다. 그 버튼은 성공 여부와 무관하게
  //  항상 "✓ 완료"를 찍고(UPDATE_GUIDE.md 참고) 이 시각도 같이 갱신했기 때문에, 실제로는 아무것도
  //  안 바뀌었어도 "방금 업데이트됨"으로 보이는 착시가 있었다. 뉴스는 실제로 자동 갱신되므로
  //  그 실측 시각(news.json meta.collectedAt)을 그대로 보여준다 — 버튼 클릭과는 무관하게 항상 사실과 일치한다.
  function updateLastUpdateTime() {
    var el = document.getElementById("lastUpdate");
    if (!el) return;
    var collectedAt = NEWSMETA.collectedAt; // "YYYY-MM-DD HH:mm:ss" (KST)
    if (!collectedAt) { el.textContent = ""; return; }
    var date = new Date(collectedAt.replace(" ", "T") + "+09:00");
    if (isNaN(date.getTime())) { el.textContent = ""; return; }
    var diffMs = Date.now() - date.getTime();
    var diffMins = Math.floor(diffMs / 60000);
    var diffHours = Math.floor(diffMs / 3600000);
    var diffDays = Math.floor(diffMs / 86400000);
    var timeStr;
    if (diffMins < 1) timeStr = "방금";
    else if (diffMins < 60) timeStr = diffMins + "분 전";
    else if (diffHours < 24) timeStr = diffHours + "시간 전";
    else timeStr = diffDays + "일 전";
    el.textContent = "최근 기사 갱신: " + timeStr;
    el.title = "실제 수집 " + collectedAt + " (KST) · 매일 오전 7시 자동 갱신";
  }
  updateLastUpdateTime();

  // 업데이트 버튼 핸들러
  var updateBtn = document.getElementById("updateBtn");
  if (updateBtn) {
    updateBtn.onclick = function () {
      if (updateBtn.classList.contains("loading")) return;
      updateBtn.classList.add("loading");
      updateBtn.textContent = "🔄 업데이트 중…";
      updateBtn.disabled = true;

      // ⚠ "최근 기사 갱신" 표시는 이제 news.json 실측 시각 기준이라 이 버튼과 무관하게 항상 정확하다
      // (버튼 성공/실패와 무관하게 그대로 재계산될 뿐 이 요청으로 값이 바뀌지 않는다).
      var endpoint = state.view === "cabinet" ? "/api/update-cabinet" : "/api/update";
      fetch(endpoint, { method: "POST", headers: { "X-Policy-Update": "1" } })  // serve.mjs 가 이 헤더 없는 요청은 거절
        .then(function (res) { return res.json(); })
        .then(function (data) {
          if (!data || data.success === false) {
            // 공개 주소에서는 서버가 거절한다(자동 수집만 돈다). '✓ 완료' 로 속이지 않는다.
            updateBtn.classList.remove("loading");
            updateBtn.disabled = false;
            updateBtn.textContent = "자동 갱신만 됩니다";
            setTimeout(function () { updateBtn.textContent = "🔄 업데이트"; }, 2500);
            return;
          }
          setTimeout(function () {
            updateBtn.classList.remove("loading");
            updateBtn.disabled = false;
            updateBtn.textContent = "✓ 완료";
            setTimeout(function () {
              updateBtn.textContent = "🔄 업데이트";
            }, 1500);
          }, 3000);
        })
        .catch(function (err) {
          updateBtn.classList.remove("loading");
          updateBtn.disabled = false;
          updateBtn.textContent = "🔄 업데이트";
          console.error("Update request error:", err);
        });
    };
  }

  renderViewToggle(); applyView(); renderAll();
  if (CAB) { enrichCabinet(); renderOrgNote(); renderCabinetSummary(); renderCabChips(); renderCabStatements(); }
})();
