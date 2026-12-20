// 탑승권 카드: 위조방지 무늬, 항로 위를 나는 비행기, 홀로그램, 찢어지는 스텁 (moon.log ui/ticket.js에서 옮김)
// 2026-12-03: 여권·공연 티켓의 보안 인쇄를 더했다 — 무지개 인쇄, 홀로그램 필름·씰, 미세 문자, 빨간 일련번호, 다녀온 표의 마스킹테이프 (ticket-foil.css)
// ticketHTML 등 문자열 함수는 서버에서도 돈다. bindTickets만 브라우저 전용.
import { esc, fmtDot, fmtWon, clamp, easeOutCubic, reducedMotion, seoulMonth, hashStr, rng } from './util.js';
import { STATUS, SCOPE, totalBudget, travelField, daysUntil, tripPhase, shownStatus, flagOf, nights, readiness, guilloche, barcode, ARC_PATH, sceneUrl, ticketKind, viaText } from './plans-lib.js';

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

export const planCover = (p) => sceneUrl(p);

export function ddayLabel(p) {
  const t = tripPhase(p);
  if (t.phase === 'done') return { big: '✓', small: '다녀왔어요' };
  if (t.phase === 'skipped') return { big: '—', small: '안 갔어요' };
  if (t.phase === 'someday') return { big: '∞', small: '시간 나면' };
  if (t.phase === 'before') return { big: `D-${t.d}`, small: '출발까지' };
  return { big: `DAY ${t.day}`, small: t.day === 1 ? '오늘 출발!' : `여행 중 · ${t.days}일 중` };
}

/** 탑승권에 찍는 도장: 여행 중이면 출국 도장, 다녀왔으면 도착 도장, 예약만 했으면 예약 도장 */
function stampHTML(p) {
  const t = tripPhase(p);
  if (t.phase === 'done') return `<span class="tk-stamp tk-stamp--arrived" aria-hidden="true">ARRIVED<small>도착 · 다녀옴</small></span>`;
  if (t.phase === 'skipped') return `<span class="tk-stamp tk-stamp--skipped" aria-hidden="true">CANCELED<small>안 감</small></span>`;
  if (t.phase === 'during')
    return `<span class="tk-stamp tk-stamp--trip" aria-hidden="true"><em>DEPARTED</em><b class="mono">${fmtDot(p.target).slice(5)}</b><small>여행 중 · DAY ${String(t.day).padStart(2, '0')}</small></span>`;
  if (p.status === 'booked') return `<span class="tk-stamp" aria-hidden="true">CONFIRMED<small>예약 완료</small></span>`;
  return '';
}

export function monthsStrip(months = [], { big = false } = {}) {
  const now = seoulMonth();
  return `<ol class="months${big ? ' months--big' : ''}" role="list" aria-label="가기 좋은 달: ${months.length ? months.join(', ') + '월' : '아무 때나'}">${MONTHS.map(
    (m, i) => `<li class="${months.includes(i + 1) ? 'best' : ''}${now === i + 1 ? ' now' : ''}"><span>${big ? i + 1 : m}</span></li>`
  ).join('')}</ol>`;
}

export function readyRing(pct, size = 44) {
  return `<span class="ready-ring" style="--size:${size}px;--v:${pct}" role="img" aria-label="준비 ${pct}%">
    <svg viewBox="0 0 36 36" aria-hidden="true"><circle class="track" cx="18" cy="18" r="15.9155"/><circle class="bar" pathLength="100" cx="18" cy="18" r="15.9155"/></svg>
    <b>${pct}<small>%</small></b></span>`;
}


// 다녀온 표를 다이어리에 붙이는 마스킹테이프 색 (장마다 하나)
const TAPES = ['#efc3c0', '#bfdccb', '#c6d3ef', '#efdc9f', '#d9c9ec'];

/** 보안 인쇄 조각: 빨간 일련번호(계획 주소가 드러나지 않게 해시로), 미세 문자, 테이프 색 */
export function security(p, tk) {
  const h = hashStr('sdt-no:' + (p.id || p.slug || p.title || ''));
  const head = /^[A-Z]{2}/.test(tk.to) ? tk.to.slice(0, 2) : 'SD';
  const line = `SOMEDAYTRIP·${tk.from[0]}→${tk.to}·${p.target ? fmtDot(p.target) : 'SOMEDAY'}·`;
  return {
    serial: `${head} ${String(h % 1000000).padStart(6, '0')}`,
    micro: line.repeat(12),
    tape: TAPES[(h >>> 4) % TAPES.length],
  };
}

export function ticketHTML(p, { big = false, fit = null, mine = false, preview = false, open = 0 } = {}) {
  // 일정이 다 지났으면 저장된 상태와 상관없이 다녀옴으로 보인다
  const shown = shownStatus(p);
  const st = STATUS[shown] || STATUS.dream;
  const dd = ddayLabel(p);
  const stamp = stampHTML(p);
  const ready = readiness(p);
  const tf = travelField(p);
  // 여행 중에는 저장된 상태(예약 완료 등) 대신 '여행 중'
  const chip = `${p.sample ? '예시 · ' : ''}${p.scope !== 'abroad' ? `${SCOPE[p.scope].ko} · ` : ''}${tripPhase(p).phase === 'during' ? '여행 중' : st.ko}`;
  const tk = ticketKind(p);
  const via = viaText(p);
  const sec = security(p, tk);
  // 다녀온 표는 다이어리에 붙인 것처럼 마스킹테이프 (큰 표는 두 장)
  const tape = shown === 'done' ? `<span class="tk-tape" style="--tape:${sec.tape}" aria-hidden="true"></span>${big ? `<span class="tk-tape tk-tape--b" style="--tape:${sec.tape}" aria-hidden="true"></span>` : ''}` : '';
  return `<article class="ticket tone-${shown}${big ? ' ticket--big' : ''}${mine ? ' is-mine' : ''}" data-slug="${esc(p.id)}"${big ? '' : ' data-reveal'}>
    <a ${preview ? 'tabindex="-1" aria-hidden="true"' : `href="${esc(p.href)}"`} class="ticket-link" data-tilt="6" data-holo data-cursor="${big || preview ? '' : shown === 'done' ? '추억' : '탑승'}" aria-label="${esc(p.title)} 계획 보기${shown === 'done' ? ' (다녀옴)' : shown === 'skipped' ? ' (안 감)' : ''}">
      <div class="tk-main">
        ${guilloche(p.id)}
        <span class="tk-lam" aria-hidden="true"><i></i></span>
        <header class="tk-head">
          <span class="tk-brand mono">${tk.brand}</span>
          ${fit ? `<span class="tk-fit${fit.fit ? ' ok' : ''}">${fit.fit ? '딱 맞아요 ' : '적합 '}${fit.score}%</span>` : ''}
          ${open ? `<span class="tk-open" title="검토를 기다리는 제안">📮 제안 ${open}</span>` : ''}
          <span class="tk-chip">${esc(chip)}</span>
        </header>
        <div class="tk-route">
          <div class="tk-port"><b>${tk.from[0]}</b><span>${tk.from[1]}</span></div>
          <svg class="tk-arc" viewBox="0 0 200 52" aria-hidden="true">
            <path class="tk-arc-base" d="${ARC_PATH}"/>
            <path class="tk-arc-trail" d="${ARC_PATH}" pathLength="1"/>
            <g class="tk-plane${tk.upright ? ' upright' : ''}" transform="translate(14 46)${tk.upright ? ' scale(0.9)' : ' rotate(-48)'}"><path d="${tk.icon}" fill-rule="evenodd"/></g>
          </svg>
          <div class="tk-port to"><b>${esc(tk.to)}</b><span>${esc(p.place)}</span></div>
          ${via ? `<p class="tk-via" title="${esc(via)}"><em>via</em> ${esc(via)}</p>` : ''}
        </div>
        <${big ? 'h1' : 'h3'} class="tk-title"><span class="tk-flag" aria-hidden="true">${p.scope === 'abroad' || p.countryCode ? flagOf(p.countryCode) : SCOPE[p.scope].icon}</span><span class="tk-name">${esc(p.title)}</span>${big ? '' : stamp}</${big ? 'h1' : 'h3'}>
        <dl class="tk-fields" data-micro="${esc(sec.micro)}">
          <div><dt>출발</dt><dd>${p.target ? fmtDot(p.target) : '언젠가'}</dd></div>
          <div><dt>기간${(p.travelers || 1) > 1 ? ` · ${p.travelers}명` : ''}</dt><dd>${nights(p.days)}</dd></div>
          <div><dt>예산${(p.travelers || 1) > 1 ? ' · 1인' : ''}</dt><dd class="num">${fmtWon(totalBudget(p))}</dd></div>
          <div><dt>${tf.dt}</dt><dd>${tf.dd}</dd></div>
        </dl>
        ${big ? stamp : ''}
        <span class="tk-serial mono" aria-hidden="true">No. ${sec.serial}</span>
      </div>
      <div class="tk-stub">
        <img class="tk-photo" src="${planCover(p)}" alt="" loading="lazy" decoding="async">
        <i class="tk-thread" aria-hidden="true"></i>
        <div class="tk-gate"><span class="eyebrow">Gate</span><b class="mono">${String(p.priority ?? 0).padStart(2, '0')}</b></div>
        <div class="tk-dday"><b class="h-serif">${dd.big}</b><span>${dd.small}</span></div>
        <div class="tk-ready">${readyRing(ready.pct)}<span>준비</span></div>
        ${barcode(p.id)}
        <span class="tk-seal" aria-hidden="true"><i class="tk-seal-foil"></i><b>${/^[A-Z]{3}$/.test(tk.to) ? tk.to : '✦'}</b></span>
      </div>
      <span class="glare"></span>
      <span class="tk-holo" aria-hidden="true"></span>
    </a>
    ${tape}
  </article>`;
}

/** 호버하면 비행기가 항로를 따라 날고, 누르면 스텁이 찢어진 뒤 이동 */
export function bindTickets(root, navigate) {
  const anims = new WeakMap();
  const fly = (ticket, to) => {
    const path = ticket.querySelector('.tk-arc-base');
    const trail = ticket.querySelector('.tk-arc-trail');
    const plane = ticket.querySelector('.tk-plane');
    if (!path || !plane) return;
    const len = path.getTotalLength();
    const st = anims.get(ticket) || { p: 0, raf: 0 };
    cancelAnimationFrame(st.raf);
    const from = st.p;
    const t0 = performance.now();
    const dur = reducedMotion() ? 1 : 1300 * Math.abs(to - from) + 1;
    const step = (now) => {
      const k = clamp((now - t0) / dur, 0, 1);
      st.p = from + (to - from) * easeOutCubic(k);
      const a = path.getPointAtLength(st.p * len);
      const b = path.getPointAtLength(Math.min(len, st.p * len + 1));
      const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      // 기차·걷는 사람은 기울이지 않고 똑바로 (비행기만 항로 방향으로 돈다)
      plane.setAttribute('transform', plane.classList.contains('upright') ? `translate(${a.x.toFixed(2)} ${(a.y - 4).toFixed(2)}) scale(0.9)` : `translate(${a.x.toFixed(2)} ${a.y.toFixed(2)}) rotate(${ang.toFixed(1)})`);
      trail.style.strokeDashoffset = String(1 - st.p);
      if (k < 1) st.raf = requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
    anims.set(ticket, st);
  };

  const over = (e) => {
    const t = e.target.closest?.('.ticket');
    if (t && !t.contains(e.relatedTarget)) fly(t, 1);
  };
  const out = (e) => {
    const t = e.target.closest?.('.ticket');
    if (t && !t.contains(e.relatedTarget)) fly(t, 0);
  };
  const click = (e) => {
    const a = e.target.closest('.ticket-link');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const ticket = a.closest('.ticket');
    e.preventDefault();
    e.stopPropagation();
    if (ticket.classList.contains('ticket--big') || !a.getAttribute('href')) return;
    const href = a.getAttribute('href');
    // 홈에서 탑승권을 뜯고 들어가면 계획 화면의 탑승 수속(게이트)은 건너뛴다
    try {
      sessionStorage.setItem('sdt:tore', ticket.dataset.slug || '');
    } catch {}
    if (reducedMotion() || !Element.prototype.animate) return navigate(href);
    tearStub(ticket).then(() => ticket.isConnected && navigate(href));
  };
  root.addEventListener('pointerover', over);
  root.addEventListener('pointerout', out);
  root.addEventListener('click', click);
  return () => {
    root.removeEventListener('pointerover', over);
    root.removeEventListener('pointerout', out);
    root.removeEventListener('click', click);
  };
}

// ---------- 스텁 뜯기 ----------
// 진짜 탑승권처럼 뜯긴다. 당기면 절취선 구멍 사이의 종이가 한쪽 끝부터 하나씩 끊어지고, 끊어진 데까지만
// 스텁이 벌어져 들린다. 나머지는 아직 붙어 있다. 끝까지 끊어지면 손에 들린 채 떨어져 나간다.
// 중간에 놓아도 끊어진 데는 다시 붙지 않는다. 끊어진 단면에는 종이 속 흰 섬유가 드러난다.
// 가로 탑승권은 스텁이 오른쪽에 있어 절취선이 세로이고, 좁아서 세로가 된 탑승권은 스텁이 아래에 있어 절취선이 가로다.
// 들리는 조각(스텁 복제본)은 탑승권(.ticket) 안에 둔다. 그래야 좁은 탑승권의 컨테이너 쿼리와 색을 그대로 받는다.
// 다 뜯긴 뒤에만 맨 위 층으로 옮겨 다른 카드 위로 날아가게 한다.
const PERF = 9; // 절취선 구멍 간격(px). CSS .ticket의 --perf와 같게
const HOLE = 2.2; // 구멍 반지름(px). CSS --hole과 같게
const PULL = 110; // 끝까지 뜯는 데 드는 당김(px)
const FIBER = 2.4; // 찢긴 단면 섬유의 깊이(px)

const buzz = (ms) => {
  try {
    navigator.vibrate?.(ms);
  } catch {}
};

/** 찢긴 단면: 구멍 사이 다리마다 들쭉날쭉한 섬유 띠(SVG). side가 'stub'이면 선에서 스텁 쪽으로, 'main'이면 본문 쪽으로 */
function fiber(L, vertical, side, skip, seed) {
  const R = rng(seed);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', side === 'stub' ? 'tk-fiber' : 'tk-scar');
  svg.setAttribute('aria-hidden', 'true');
  const [w, h] = vertical ? [L, FIBER] : [FIBER, L];
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const at = (u, v) => {
    const d = side === 'stub' ? v : FIBER - v; // 선(v=0)에서 안쪽으로
    return vertical ? `${u.toFixed(2)} ${d.toFixed(2)}` : `${d.toFixed(2)} ${u.toFixed(2)}`;
  };
  let d = '';
  // 구멍은 가운데를 기준으로 PERF마다 (CSS 마스크 위치 50%와 같다)
  for (let c = L / 2 - Math.ceil(L / 2 / PERF) * PERF; c < L; c += PERF) {
    const a0 = Math.max(skip, c + HOLE * 0.8);
    const a1 = Math.min(L - skip, c + PERF - HOLE * 0.8);
    if (a1 - a0 < 1.5) continue;
    const n = R.int(3, 4);
    const pts = [at(a0, 0)];
    for (let i = 1; i < n; i++) pts.push(at(a0 + ((a1 - a0) * i) / n + R.range(-0.5, 0.5), R.range(0.5, FIBER)));
    pts.push(at(a1, 0));
    d += `M${pts.join('L')}Z`;
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** 뜯기 시작: 들릴 조각(스텁 복제본)과 본문 쪽 단면을 만든다. 이미 시작했으면 그대로 */
function tearState(ticket) {
  if (ticket._tear) return ticket._tear;
  const stub = ticket.querySelector('.tk-stub');
  // 기울기·광택을 멈추고 잰다 (탑승권이 기울어 있으면 조각과 어긋난다)
  ticket.classList.add('tearing');
  stub.style.animation = 'none';
  const tr = ticket.getBoundingClientRect();
  const r = stub.getBoundingClientRect();
  const vertical = r.width > tr.width * 0.8;
  const box = { x: r.left - tr.left, y: r.top - tr.top, w: r.width, h: r.height };
  const L = vertical ? box.w : box.h;
  // 가로 탑승권은 절취선 양 끝이 반원 홈이라 그 안에는 단면이 없다
  const notch = vertical ? 0 : parseFloat(getComputedStyle(ticket).getPropertyValue('--notch')) || 13;
  const seed = `${ticket.dataset.slug || ''}:${Date.now()}`;

  const flap = document.createElement('div');
  flap.className = 'tk-flap';
  Object.assign(flap.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
  const face = stub.cloneNode(true);
  face.setAttribute('aria-hidden', 'true');
  face.style.borderRadius = vertical ? '0 0 22px 22px' : '0 22px 22px 0';
  face.style.animation = 'none';
  // 홈에서 마우스를 올려 사진이 커져 있었으면 그 크기 그대로
  const ph = stub.querySelector('.tk-photo');
  const fph = face.querySelector('.tk-photo');
  if (ph && fph) fph.style.transform = getComputedStyle(ph).transform;
  const shade = document.createElement('i');
  shade.className = 'tk-flap-shade';
  face.append(shade, fiber(L, vertical, 'stub', 0, seed));
  flap.append(face);

  const scar = fiber(L, vertical, 'main', notch, seed + ':m');
  Object.assign(scar.style, vertical ? { left: `${box.x}px`, top: `${box.y - FIBER}px` } : { left: `${box.x - FIBER}px`, top: `${box.y}px` });
  ticket.append(flap, scar);

  const st = { ticket, stub, flap, face, scar, vertical, box, L, dir: 0, f: 0, gap: 0, rest: 0, done: false, gx: box.w / 2, gy: box.h / 2, layer: null, anim: 0 };
  ticket._tear = st;
  pose(st);
  return st;
}

/** 지금 상태를 그린다. f: 끊어진 길이, dir: 1이면 위(왼쪽) 끝부터, -1이면 아래(오른쪽) 끝부터, gap: 시작 끝이 벌어진 정도 */
function pose(st) {
  const { f, L, vertical, dir } = st;
  const sign = dir || 1;
  const aF = sign > 0 ? f : L - f; // 아직 붙은 곳의 시작(찢김의 앞머리)
  // 끊어진 부분만 앞머리를 축으로 비스듬히 밀려 벌어진다(전단). 앞머리 선은 제자리라 붙은 부분과 이어진다.
  // 조금 들린 만큼 짧아 보이고(s) 그늘이 진다
  const c = f ? clamp(st.gap / Math.max(f, 36), 0, 0.45) : 0;
  const s = 1 - 0.07 * (c / 0.45);
  st.flap.style.transform = vertical
    ? `matrix(${s}, ${-sign * c}, 0, 1, ${aF * (1 - s)}, ${sign * c * aF})`
    : `matrix(1, 0, ${-sign * c}, ${s}, ${sign * c * aF}, ${aF * (1 - s)})`;
  st.flap.style.setProperty('--bend', (c / 0.45).toFixed(3));
  const rest = L - f;
  // 조각은 끊어진 부분만, 원래 스텁은 붙은 부분만 보인다
  const torn = vertical ? (sign > 0 ? `inset(0 ${rest}px 0 0)` : `inset(0 0 0 ${rest}px)`) : sign > 0 ? `inset(0 0 ${rest}px 0)` : `inset(${rest}px 0 0 0)`;
  st.face.style.clipPath = torn;
  st.scar.style.clipPath = torn;
  st.stub.style.clipPath = vertical ? (sign > 0 ? `inset(0 0 0 ${f}px)` : `inset(0 ${f}px 0 0)`) : sign > 0 ? `inset(${f}px 0 0 0)` : `inset(0 0 ${f}px 0)`;
}

/** 당긴 만큼 절취선을 끊는다. 구멍 하나씩 툭툭 끊어지고(휴대폰은 짧게 떨린다), 끊어진 길이는 줄지 않는다 */
function advance(st, pull) {
  const raw = clamp((pull - 6) / PULL, 0, 1) * st.L;
  // 앞머리는 구멍 자리에만 선다. 구멍은 가운데 기준 PERF마다라 양 끝에서 첫 구멍까지 거리(off)가 같다
  const off = (st.L / 2) % PERF;
  const f = raw >= st.L ? st.L : raw < off ? 0 : off + Math.floor((raw - off) / PERF) * PERF;
  if (f > st.f) {
    if (Math.floor(f / (PERF * 2)) > Math.floor(st.f / (PERF * 2)) && f < st.L) buzz(5);
    st.f = f;
  }
}

/** 조각을 맨 위 층(화면 고정)으로 옮긴다. 다른 카드 위로도 날고, 모달·수속 화면 안에서 가로 스크롤을 만들지 않는다 */
function float(st) {
  if (st.layer) return;
  const { ticket, flap } = st;
  const tr = ticket.getBoundingClientRect();
  const layer = document.createElement('div');
  // 같은 탑승권 꾸밈(색·컨테이너 쿼리)을 받게 탑승권 이름표를 그대로 단다
  layer.className = `${[...ticket.classList].filter((c) => c === 'ticket' || c === 'ticket--big' || c.startsWith('tone-')).join(' ')} tk-tear-layer`;
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, { left: `${tr.left}px`, top: `${tr.top}px`, width: `${tr.width}px`, height: `${tr.height}px` });
  // 모달(dialog) 안의 탑승권이면 모달 층 안에 띄운다 (body에 두면 모달 뒤로 숨는다)
  (ticket.closest('dialog[open]') || document.body).append(layer);
  layer.append(flap);
  st.layer = layer;
}

/** 다 뜯겼다: 조각이 통째로 떨어져 나오고, 본문에는 반쪽 구멍과 찢긴 단면이 남는다 */
function detach(st) {
  if (st.done) return;
  st.done = true;
  float(st);
  st.face.style.clipPath = '';
  st.scar.style.clipPath = '';
  st.stub.style.visibility = 'hidden';
  // 남은 본문만큼만 그림자를 깐다
  st.ticket.style.setProperty('--plate', st.vertical ? `2px 4px ${st.box.h}px` : `2px ${st.box.w + 4}px 0 4px`);
  st.ticket.classList.add('torn');
  buzz(14);
}

/** 손에 든 조각: 쥔 곳을 축으로, 당기는 쪽으로 살짝 기울어 매달린다 */
function held(st, dx, dy) {
  const r = clamp((st.vertical ? -dx : dy) / 6, -18, 18);
  return { r, t: `translate(${st.gx + dx}px, ${st.gy + dy}px) rotate(${r}deg) translate(${-st.gx}px, ${-st.gy}px)` };
}

/** 손을 떠난 조각이 떨어지며 사라진다 */
function flyAway(st, dx, dy) {
  const { r } = held(st, dx, dy);
  const len = Math.hypot(dx, dy) || 1;
  const to = `translate(${st.gx + dx + (dx / len) * 240}px, ${st.gy + dy + (dy / len) * 240 + 90}px) rotate(${r * 2 + 14}deg) translate(${-st.gx}px, ${-st.gy}px)`;
  const done = () => st.layer?.remove();
  if (reducedMotion() || !st.flap.animate) return Promise.resolve(done());
  return st.flap
    .animate([{ transform: st.flap.style.transform || 'none', opacity: 1 }, { transform: to, opacity: 0 }], { duration: 380, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' })
    .finished.then(done, done);
}

/** 스텁을 뜯어 날린다(단추·카드를 누를 때). 손으로 반쯤 뜯어 둔 것이면 거기서 이어서 */
export function tearStub(ticket) {
  if (reducedMotion() || !Element.prototype.animate) {
    ticket.classList.add('tearing', 'torn');
    const stub = ticket.querySelector('.tk-stub');
    if (stub) stub.style.visibility = 'hidden';
    ticket._tear?.flap.remove();
    return Promise.resolve();
  }
  const st = tearState(ticket);
  if (st.done) return Promise.resolve();
  if (!st.dir) st.dir = 1;
  float(st);
  cancelAnimationFrame(st.anim);
  const from = 6 + (st.f / st.L) * PULL;
  const g0 = st.gap;
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = (now) => {
      const k = clamp((now - t0) / 260, 0, 1);
      const e = k * k; // 처음엔 버티다가 점점 빨리
      advance(st, from + (6 + PULL - from) * e);
      st.gap = g0 + (st.L * 0.16 - g0) * e;
      pose(st);
      if (k < 1) return void (st.anim = requestAnimationFrame(step));
      const cur = st.flap.style.transform;
      detach(st);
      st.flap.style.transform = cur;
      flyAway(st, st.vertical ? 30 : 90, st.vertical ? 90 : 40).then(resolve);
    };
    st.anim = requestAnimationFrame(step);
  });
}

/** 스텁을 손으로 잡아 뜯기. 끝까지 뜯으면 onTear, 덜 뜯고 놓으면 뜯긴 데까지만 남는다 */
export function grabStub(ticket, onTear) {
  let g = null;
  const down = (e) => {
    if (e.button !== 0 || g || ticket._tear?.done) return;
    if (!e.target.closest?.('.tk-stub, .tk-flap')) return;
    e.preventDefault();
    e.target.setPointerCapture?.(e.pointerId);
    const st = tearState(ticket);
    cancelAnimationFrame(st.anim);
    const tr = ticket.getBoundingClientRect();
    st.gx = clamp(e.clientX - tr.left - st.box.x, 0, st.box.w);
    st.gy = clamp(e.clientY - tr.top - st.box.y, 0, st.box.h);
    // 다시 잡으면 뜯긴 데서 이어 뜯는다
    g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, base: st.f ? 6 + (st.f / st.L) * PULL : 0, gap0: st.gap, dx: 0, dy: 0 };
    ticket.classList.add('grabbing');
  };
  const move = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const st = ticket._tear;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    g.dx = dx;
    g.dy = dy;
    if (st.done) {
      st.flap.style.transform = held(st, dx, dy).t;
      return;
    }
    // 스텁 쪽(절취선에서 멀어지는 쪽)으로 당긴 만큼. 옆으로 끄는 것은 조금만 친다
    const out = st.vertical ? dy : dx;
    const side = st.vertical ? dx : dy;
    const pull = Math.max(0, out + 0.4 * Math.abs(side));
    // 아래로(가로 탑승권)·오른쪽으로(세로 탑승권) 끌면 반대쪽 끝부터 벌어진다. 곧게 당기면 쥔 곳에 가까운 끝부터
    if (!st.dir && pull > 6) st.dir = side > 4 ? 1 : side < -4 ? -1 : (st.vertical ? st.gx : st.gy) < st.L / 2 ? 1 : -1;
    advance(st, g.base + pull);
    st.gap = Math.max(g.gap0, g.gap0 + 0.8 * pull);
    if (st.f < st.L) return pose(st);
    // 마지막 다리가 끊어지는 순간 조각이 손 쪽으로 튕긴다
    pose(st);
    const cur = st.flap.style.transform;
    detach(st);
    const next = held(st, dx, dy).t;
    st.flap.style.transform = next;
    if (!reducedMotion()) st.flap.animate([{ transform: cur }, { transform: next }], { duration: 140, easing: 'cubic-bezier(.2,.9,.3,1.25)' });
  };
  const up = (e) => {
    if (!g || e.pointerId !== g.id) return;
    const cur = g;
    g = null;
    ticket.classList.remove('grabbing');
    const st = ticket._tear;
    if (!st) return;
    if (st.done) {
      flyAway(st, cur.dx || 40, cur.dy || 40).then(onTear);
      return;
    }
    // 덜 뜯고 놓으면 종이가 거의 제자리로 눕되, 끊어진 틈은 남는다
    const g0 = st.gap;
    const g1 = st.f ? Math.max(1.6, g0 * 0.18) : 0;
    const t0 = performance.now();
    const step = (now) => {
      const k = clamp((now - t0) / 240, 0, 1);
      st.gap = g0 + (g1 - g0) * easeOutCubic(k);
      pose(st);
      if (k < 1) st.anim = requestAnimationFrame(step);
    };
    st.anim = requestAnimationFrame(step);
  };
  ticket.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  return () => {
    ticket.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
  };
}

/** 예산 도넛 (moon.log ui/parts.js) */
export function donut(budget) {
  const entries = Object.entries(budget).filter(([, v]) => Number(v) > 0);
  const total = entries.reduce((s, [, v]) => s + Number(v), 0);
  if (!total) return `<div class="donut-empty muted">아직 예산을 적지 않았어요.</div>`;
  let acc = 0;
  const gap = 0.6;
  const segs = entries.map(([, v], i) => {
    const pct = (v / total) * 100;
    const seg = `<circle class="dn-seg" data-i="${i}" cx="21" cy="21" r="15.9155" pathLength="100" style="--c:var(--c${(i % 5) + 1});--len:${Math.max(0, pct - gap)};--off:${-acc}"/>`;
    acc += pct;
    return seg;
  });
  const legend = entries
    .map(
      ([k, v], i) =>
        `<li data-i="${i}"><i style="background:var(--c${(i % 5) + 1})"></i><span>${esc(k)}</span><b class="num">${fmtWon(v)}</b><em class="num">${Math.round((v / total) * 100)}%</em></li>`
    )
    .join('');
  return `<div class="donut" data-total="${total}">
    <div class="donut-chart">
      <svg viewBox="0 0 42 42" role="img" aria-label="총 경비 ${fmtWon(total)}">${segs.join('')}</svg>
      <div class="donut-center"><span class="dn-label eyebrow">Total</span><strong class="dn-value num">${fmtWon(total)}</strong></div>
    </div>
    <ul class="donut-legend" role="list">${legend}</ul>
  </div>`;
}

export function bindDonut(root) {
  root.querySelectorAll('.donut').forEach((d) => {
    if (d.dataset.bound) return;
    d.dataset.bound = '1';
    const label = d.querySelector('.dn-label');
    const value = d.querySelector('.dn-value');
    const items = [...d.querySelectorAll('.donut-legend li')];
    const segs = [...d.querySelectorAll('.dn-seg')];
    const total = Number(d.dataset.total);
    const set = (i) => {
      d.classList.toggle('focus', i != null);
      segs.forEach((s, k) => s.classList.toggle('on', k === i));
      items.forEach((s, k) => s.classList.toggle('on', k === i));
      if (i == null) {
        label.textContent = 'Total';
        value.textContent = fmtWon(total);
      } else {
        label.textContent = items[i].querySelector('span').textContent;
        value.textContent = items[i].querySelector('b').textContent;
      }
    };
    [...segs, ...items].forEach((el) => {
      el.addEventListener('pointerenter', () => set(Number(el.dataset.i)));
      el.addEventListener('pointerleave', () => set(null));
    });
  });
}
