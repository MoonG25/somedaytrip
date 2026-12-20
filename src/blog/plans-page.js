// 떠날 곳 (홈): 상태 전광판 · 출발 전광판 · 다녀온 여행 사진 · 환율 전광판 · 탑승권 그리드 (moon.log pages/plans.js에서 옮김)
// '시간 났다!'(남는 날·달·예산으로 언젠가 계획 고르기)와 골라줘는 2026-12-02에 뺐다: 실제로는 날짜가 정해진 여행을 같이 짜는 데 쓰여 고를 계획이 없었다
// renderPlansPage는 서버에서도 돈다(검색엔진이 읽는 HTML). mountPlansPage는 브라우저에서 움직임을 붙인다.
import { html, esc, fmtDot, reducedMotion } from './util.js';
import { sortPlans, STATUS, daysUntil, tripPhase, shownStatus } from './plans-lib.js';
import { createFlapEngine, createBoard, staticFlaps } from './splitflap.js';
import { ticketHTML, bindTickets } from './ticket.js';
import { bindTilt, bindHolo } from './enhance.js';

const COLUMNS = [
  { key: 'gate', label: 'GATE', ko: '탑승구', len: 2, charset: 'digits', optional: true },
  { key: 'when', label: 'WHEN', ko: '출발', len: 5, charset: 'mixed' },
  { key: 'dest', label: 'DESTINATION', ko: '목적지', len: 13, charset: 'latin' },
  { key: 'code', label: 'CODE', ko: '공항', len: 3, charset: 'latin' },
  { key: 'days', label: 'DAYS', ko: '기간', len: 3, charset: 'digits', optional: true },
  { key: 'status', label: 'STATUS', ko: '상태', len: 4, charset: 'hangul' },
];

const SORTS = { status: '상태순', soon: '출발 빠른 순', priority: '우선순위', budget: '예산 적은 순', distance: '가까운 순', recent: '최근 수정순' };

// 전광판은 영문 대문자 칸이라, 영문 이름이 없는 동네 여행은 공항 코드 자리에 LCL/DOM을 쓴다
const rowOf = (p) => ({
  id: p.id,
  href: p.href,
  tone: shownStatus(p),
  label: `${p.place}, ${STATUS[shownStatus(p)].ko}${p.target ? `, ${p.target} 출발` : ''}`,
  cells: {
    gate: String(p.priority ?? 0).padStart(2, '0'),
    when: p.target ? p.target.slice(2, 7).replace('-', '.') : '언젠가',
    dest: (p.placeEn || p.place).toUpperCase().slice(0, 13),
    code: (p.iata || (p.scope === 'local' ? 'LCL' : p.scope === 'domestic' ? 'DOM' : '---')).toUpperCase(),
    days: `${p.days}일`,
    status: STATUS[shownStatus(p)].flap,
  },
});

const NO_MATCH = { id: '', tone: 'none', cells: { gate: '--', when: '-----', dest: 'NO DEPARTURE', code: '---', days: '--', status: '없음' } };

/** 서버가 그리는 전광판 기본 글자 (JS가 붙기 전에도 읽을 수 있게) */
const staticBoard = (rows) => `
  <div class="sf-cols" role="row">${COLUMNS.map((c) => `<span class="sf-col col-${c.key}" style="--len:${c.len}" role="columnheader">${c.label}<small>${c.ko}</small></span>`).join('')}</div>
  <div class="sf-rows sf-static">${rows
    .map(
      (r) =>
        `<a class="sf-row tone-${r.tone} has-id" role="row" href="${esc(r.href)}" aria-label="${esc(r.label)}">${COLUMNS.map((c) => `<span class="sf-cell col-${c.key}" style="--len:${c.len}" role="cell">${esc(r.cells[c.key])}</span>`).join('')}</a>`
    )
    .join('')}</div>`;

/* 환율 전광판: 원화로 얼마인지. 내 계획(없으면 목록)이 쓰는 통화는 등이 켜진다 */
const FX_CHARS = ' 0123456789.,';
const fxRate = (r) => r.rate.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function fxBoard(fx, list, mineSet = new Set()) {
  if (!fx?.rows?.length) return '';
  const pool = list.filter((p) => mineSet.has(p.id));
  const used = new Set((pool.length ? pool : list).filter((p) => !['done', 'skipped'].includes(tripPhase(p).phase)).map((p) => p.currency));
  const len = Math.max(...fx.rows.map((r) => fxRate(r).length));
  const at = new Date(fx.at);
  const part = (o) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...o }).formatToParts(at).map((x) => [x.type, x.value]));
  const t = Number.isNaN(at.getTime()) ? null : part({});
  const when = t ? `${t.month}월 ${t.day}일 ${t.hour}:${t.minute}` : '';
  return `<section class="container fx-sec">
  <div class="board fx-board" data-reveal>
    <header class="board-head">
      <div class="board-title"><b>EXCHANGE</b><span>환율 · 원</span></div>
      <small class="fx-at">${when ? `${esc(when)} 기준 · ` : ''}하루 한 번 바뀌어요</small>
    </header>
    <ul class="fx-rows" role="list">${fx.rows
      .map((r) => {
        const rate = fxRate(r).padStart(len, ' ');
        return `<li class="fx-row${used.has(r.code) ? ' is-lit' : ''}"><span class="fx-code" data-fx="${esc(r.code)}" data-cs="latin" aria-hidden="true">${staticFlaps(r.code)}</span><span class="fx-name">${esc(r.ko)}${r.unit > 1 ? ` <small>${r.unit}</small>` : ''}</span><span class="fx-rate" data-fx="${rate}" data-cs="${FX_CHARS}" aria-hidden="true">${staticFlaps(rate)}</span><span class="visually-hidden">${esc(r.ko)} ${r.unit > 1 ? `${r.unit} ` : ''}${fxRate(r)}원</span></li>`;
      })
      .join('')}</ul>
    <footer class="board-foot"><a class="mono fx-src" href="https://www.exchangerate-api.com" target="_blank" rel="noopener">Rates By Exchange Rate API</a></footer>
  </div>
</section>`;
}

export function renderPlansPage({ list, mine = [], sort = 'status', status = 'all', open = {}, fx = null }) {
  const sorted = sortPlans(list, sort);
  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, sorted.filter((p) => shownStatus(p) === k).length]));
  const next = sorted.filter((p) => tripPhase(p).phase === 'before').sort((a, b) => a.target.localeCompare(b.target))[0];
  const mineSet = new Set(mine);
  // 전광판: 다녀왔거나 안 간 여행은 빼고
  const departing = sorted.filter((p) => !['done', 'skipped'].includes(tripPhase(p).phase));
  // 계획이 하나도 없으면(첫 방문) 빈 전광판·0 숫자 대신 첫 탑승권 안내. 요소는 남겨 두고 숨긴다 (움직임 코드가 찾는다)
  const empty = !list.length;
  // 첫 화면: 제목은 위에 길게, 그 아래 [소개·버튼 | 상태 전광판].
  // (예전에는 제목 옆에 숫자판을 두려 했는데, 제목이 커서 숫자판이 늘 아래 왼쪽으로 밀려 화면이 왼쪽에 몰렸다)
  // 상태 숫자판(작은 전광판): 숫자는 두 자리 플랩, 100개가 넘으면 그만큼 칸을 늘린다
  const digits = Math.max(2, ...Object.values(counts).map((n) => String(n).length));
  return html`
<section class="container page-head plans-head">
  <p class="eyebrow" data-reveal>Departures · 떠날 곳</p>
  <h1 class="display" data-split>Someday, <em>soon.</em></h1>
  <div class="plans-hero-foot">
    <div class="plans-hero-text">
      <p class="lede" data-reveal>언젠가 갈 여행을 미리 짜 두고, 시간이 생기면 떠나요. 링크를 보내면 친구가 일정을 <b>제안</b>하고, 기장이 <b>수락</b>하면 반영돼요. 해외여행이 아니어도, 동네 한 바퀴도 좋아요.</p>
      <div class="hero-cta" data-reveal><a class="btn btn--solid" href="/new" data-magnetic>+ 계획 쓰기</a><a class="btn btn--ghost" href="#how">어떻게 같이 짜나요?</a></div>
    </div>
    <dl class="plans-stats" data-reveal aria-label="상태별 계획 수" ${empty ? 'hidden' : ''}>
      ${Object.entries(STATUS).map(([k, s]) => `<div class="tone-${k}${counts[k] ? ' is-lit' : ''}"><dt>${s.ko}</dt><dd><span class="ps-flaps" data-n="${counts[k]}" data-len="${digits}" aria-hidden="true">${staticFlaps(String(counts[k]).padStart(digits, '0'))}</span><span class="visually-hidden">${counts[k]}개</span></dd></div>`)}
    </dl>
  </div>
</section>

<section class="container first-trip" ${empty ? '' : 'hidden'}>
  <a class="ft-card" href="/new" data-reveal>
    <div class="ft-pass" aria-hidden="true">
      <span class="eyebrow">Someday Air · Boarding pass</span>
      <div class="ft-route"><b>SEL</b><i class="ft-arc"></i><b class="ft-q">???</b></div>
      <span class="ft-dash"></span>
      <span class="mono ft-gate">GATE 01 · 언젠가</span>
    </div>
    <div class="ft-text">
      <p class="eyebrow">Your first boarding pass</p>
      <h2>어디로 <em>떠날까요?</em></h2>
      <p class="muted">목적지만 고르면 탑승권이 나와요. 날짜는 몰라도 괜찮아요. 링크를 보내면 친구들이 가 볼 곳을 같이 채워요.</p>
      <span class="btn btn--solid">+ 첫 탑승권 만들기</span>
    </div>
  </a>
</section>

<section class="container board-sec" ${empty ? 'hidden' : ''}>
  <div class="board" data-reveal>
    <header class="board-head">
      <div class="board-title"><svg viewBox="-10 -8 20 16" aria-hidden="true"><path d="M8 0 L2 -1.2 L-2 -7 L-4 -7 L-2.2 -1.2 L-6 -1 L-7.6 -3 L-8.6 -3 L-7.8 0 L-8.6 3 L-7.6 3 L-6 1 L-2.2 1.2 L-4 7 L-2 7 L2 1.2 Z"/></svg><b>DEPARTURES</b><span>떠날 곳</span></div>
      <div class="board-clock"><span class="board-clock-flaps" aria-label="서울 현재 시각"></span><small>SEOUL</small></div>
      <button type="button" class="board-sound" aria-pressed="false" aria-label="전광판 소리 켜기">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path class="wave" d="M16.5 8.5a5 5 0 0 1 0 7"/><path class="mute" d="m16 9 5 6m0-6-5 6"/></svg>
      </button>
    </header>
    <div class="board-body" role="table" aria-label="여행 계획 전광판">${staticBoard((departing.length ? departing : []).slice(0, 12).map(rowOf))}</div>
    <footer class="board-foot"><span class="board-ticker mono">${next ? `NEXT ▸ ${esc((next.placeEn || next.place).toUpperCase())} · D-${daysUntil(next.target)}` : 'ALL GATES OPEN'} · ${departing.length} PLANS · ARRIVED ${counts.done || 0}</span></footer>
  </div>
</section>

<section class="container trips-album" hidden>
  <header class="sec-head"><div><p class="eyebrow">Arrived · 다녀온 여행</p><h2>Photo <em>album</em></h2></div></header>
  <div class="ta-list"></div>
</section>

${fxBoard(fx, list, mineSet)}

<section class="container plans-list" ${empty ? 'hidden' : ''}>
  <header class="sec-head" data-reveal>
    <div><p class="eyebrow">Boarding passes</p><h2>All <em>plans</em></h2></div>
    <a class="btn btn--solid btn--sm" href="/new" data-magnetic>+ 계획 쓰기</a>
  </header>
  <div class="plans-tools" data-reveal>
    <div class="chips" role="group" aria-label="상태">
      ${mine.length ? `<button type="button" class="chip chip-mine" data-mine aria-pressed="false">내 계획 <span class="count">${mine.length}</span></button>` : ''}
      <button type="button" class="chip" data-status="all" aria-pressed="${status === 'all'}">전체 <span class="count">${sorted.length}</span></button>
      ${Object.entries(STATUS).map(([k, s]) => `<button type="button" class="chip" data-status="${k}" aria-pressed="${status === k}">${s.ko} <span class="count">${counts[k]}</span></button>`)}
    </div>
    <label class="field sort-field"><select aria-label="정렬">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === sort ? 'selected' : ''}>${v}</option>`)}</select></label>
  </div>
  <div class="tickets" data-stagger="70">${sorted.map((p) => ticketHTML(p, { mine: mineSet.has(p.id), open: open[p.id] || 0 }))}</div>
  <div class="empty" ${sorted.length ? 'hidden' : ''}><b>텅.</b>${sorted.length ? '이 조건에 맞는 계획이 없어요.' : '아직 계획이 없어요. 첫 계획을 써 보세요.'}</div>
</section>

<section class="container how" id="how">
  <header class="sec-head" data-reveal><div><p class="eyebrow">How it works</p><h2>Plan it <em>together</em></h2></div></header>
  <ol class="how-steps" role="list" data-stagger="80">
    <li data-reveal><span class="mono">01</span><b>계획 쓰기</b><p>어디로, 언제, 얼마나. 날짜가 없어도 괜찮아요. 계획을 만든 <b>계정</b>이 기장이에요.</p></li>
    <li data-reveal><span class="mono">02</span><b>링크 보내기</b><p>링크를 받은 친구는 누구나 볼 수 있고, 섬데트에 가입하면 참가해 일정을 고쳐요. 바로 바뀌지 않고 <b>제안</b>으로 쌓여요.</p></li>
    <li data-reveal><span class="mono">03</span><b>수락 · 거절</b><p>기장이 제안을 보고 골라서 반영해요. 겹치는 변경은 알려 줘요. 원하면 <b>전체 공개</b>로 누구나 보게 할 수도 있어요.</p></li>
  </ol>
</section>`;
}

export function mountPlansPage(root, { list, mine = [], navigate, open = {} }) {
  const cleanups = [];
  let sort = root.querySelector('.sort-field select').value || 'status';
  let all = sortPlans(list, sort);
  let status = 'all';
  let onlyMine = false;
  const mineSet = new Set(mine);

  /* 전광판: 서버가 그린 정적 글자를 플랩 엔진으로 바꾼다 */
  const engine = createFlapEngine();
  cleanups.push(() => engine.destroy());
  const visible = () => all.filter((p) => (status === 'all' || shownStatus(p) === status) && (!onlyMine || mineSet.has(p.id)));
  const departing = (rows) => rows.filter((p) => !['done', 'skipped'].includes(tripPhase(p).phase));
  const board = createBoard(root.querySelector('.board-body'), { columns: COLUMNS, rows: Math.max(6, Math.min(12, departing(all).length)), engine });
  cleanups.push(() => board.destroy());
  const clock = engine.line(root.querySelector('.board-clock-flaps'), 5, 'digits');
  // 상태 전광판: 처음 보일 때 숫자가 촤르륵 넘어가 멈춘다
  const statsBox = root.querySelector('.plans-stats');
  if (statsBox && !statsBox.hidden) {
    const lines = [...statsBox.querySelectorAll('.ps-flaps')].map((el) => {
      const text = String(el.dataset.n).padStart(Number(el.dataset.len), '0');
      el.textContent = '';
      return { line: engine.line(el, text.length, 'digits'), text };
    });
    const sio = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      sio.disconnect();
      lines.forEach(({ line, text }, i) => line.set(text, { delay: 350 + i * 90, spins: [5, 11], stagger: 60 }));
    });
    sio.observe(statsBox);
    cleanups.push(() => sio.disconnect());
  }
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
  const tickClock = () => clock.set(fmt.format(new Date()), { spins: [1, 3], stagger: 40 });
  tickClock();
  const iv = setInterval(tickClock, 15000);
  cleanups.push(() => clearInterval(iv));

  const showBoard = (rows, opts) => {
    const r = departing(rows).slice(0, 12);
    board.setRows(r.length ? r.map(rowOf) : [NO_MATCH], opts);
  };
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    showBoard(visible(), { delay: 200 });
  });
  io.observe(root.querySelector('.board'));
  cleanups.push(() => io.disconnect());

  const boardBody = root.querySelector('.board-body');
  const tickets = root.querySelector('.tickets');
  const openPlan = (id) => {
    const t = tickets.querySelector(`.ticket[data-slug="${CSS.escape(id)}"] .ticket-link`);
    if (t) t.click();
    else {
      const p = all.find((x) => x.id === id);
      if (p) navigate(p.href);
    }
  };
  boardBody.addEventListener('click', (e) => {
    const row = e.target.closest('.sf-row.has-id');
    if (row) openPlan(row.dataset.id);
  });
  boardBody.addEventListener('keydown', (e) => {
    const row = e.target.closest('.sf-row.has-id');
    if (row && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openPlan(row.dataset.id);
    }
  });
  boardBody.addEventListener('pointerover', (e) => {
    const id = e.target.closest('.sf-row')?.dataset.id;
    tickets.querySelectorAll('.ticket').forEach((t) => t.classList.toggle('lit', !!id && t.dataset.slug === id));
  });
  boardBody.addEventListener('pointerleave', () => tickets.querySelectorAll('.ticket.lit').forEach((t) => t.classList.remove('lit')));

  /* 소리 */
  const soundBtn = root.querySelector('.board-sound');
  soundBtn.addEventListener('click', () => {
    const on = soundBtn.getAttribute('aria-pressed') !== 'true';
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? '전광판 소리 끄기' : '전광판 소리 켜기');
    engine.setSound(on);
    if (on) showBoard(visible(), { force: true });
  });

  /* 탑승권 그리드: 필터·정렬·적합도 (FLIP) */
  cleanups.push(bindTickets(root, navigate));
  let alive = true;
  cleanups.push(() => (alive = false));
  const flip = (mutate) => {
    const before = new Map([...tickets.children].filter((c) => !c.hidden).map((c) => [c.dataset.slug, c.getBoundingClientRect()]));
    mutate();
    if (reducedMotion()) return;
    [...tickets.children].forEach((c) => {
      if (c.hidden) return;
      const b = before.get(c.dataset.slug);
      const a = c.getBoundingClientRect();
      if (b) {
        const dx = b.left - a.left;
        const dy = b.top - a.top;
        if (dx || dy) c.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.16,1,.3,1)' });
      } else c.animate([{ opacity: 0, transform: 'translateY(20px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.16,1,.3,1)' });
    });
  };

  const renderTickets = () => {
    flip(() => {
      const order = visible().map((p) => ({ p, f: null }));
      const shown = new Set(order.map((x) => x.p.id));
      const existing = new Map([...tickets.children].map((c) => [c.dataset.slug, c]));
      order.forEach(({ p, f }) => {
        const holder = document.createElement('div');
        holder.innerHTML = ticketHTML(p, { fit: f, mine: mineSet.has(p.id), open: open[p.id] || 0 });
        const next = holder.firstElementChild;
        next.classList.add('is-in');
        existing.get(p.id)?.remove();
        tickets.append(next);
      });
      [...tickets.children].forEach((c) => (c.hidden = !shown.has(c.dataset.slug)));
      const empty = root.querySelector('.plans-list .empty');
      empty.hidden = shown.size > 0;
      empty.innerHTML = '<b>텅.</b>이 조건에 맞는 계획이 없어요.';
    });
    bindTilt(tickets);
    bindHolo(tickets);
  };

  root.querySelector('.plans-tools .chips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    if (b.hasAttribute('data-mine')) {
      onlyMine = !onlyMine;
      b.setAttribute('aria-pressed', String(onlyMine));
    } else {
      status = b.dataset.status;
      root.querySelectorAll('.plans-tools .chip[data-status]').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    }
    renderTickets();
    showBoard(visible());
  });
  root.querySelector('.sort-field select').addEventListener('change', (e) => {
    sort = e.target.value;
    all = sortPlans(list, sort);
    renderTickets();
    showBoard(visible());
  });

  /* 환율 전광판: 보일 때 통화·값이 넘어가 멈춘다 (새로 고칠 때마다 다시) */
  const fxBox = root.querySelector('.fx-board');
  if (fxBox) {
    const lines = [...fxBox.querySelectorAll('[data-fx]')].map((el) => {
      const text = el.dataset.fx;
      el.textContent = '';
      return { line: engine.line(el, text.length, el.dataset.cs === 'latin' ? 'latin' : el.dataset.cs), text };
    });
    const fio = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      fio.disconnect();
      lines.forEach(({ line, text }, i) => line.set(text, { delay: 150 + Math.floor(i / 2) * 70, spins: [4, 10], stagger: 30 }));
    });
    fio.observe(fxBox);
    cleanups.push(() => fio.disconnect());
  }

  /* 다녀온 내 여행: 사진 몇 장과 사진첩·여행기로 가는 길 (내 계획만, 최근 두 개). 사진첩·여행기는 회원만이라 로그인했을 때만 */
  const albumSec = document.documentElement.dataset.authed ? root.querySelector('.trips-album') : null;
  const doneMine = all
    .filter((p) => mineSet.has(p.id) && tripPhase(p).phase === 'done')
    .sort((a, b) => String(b.target || '').localeCompare(String(a.target || '')))
    .slice(0, 2);
  if (albumSec && doneMine.length) {
    const ctrl = new AbortController();
    cleanups.push(() => ctrl.abort());
    Promise.all(
      doneMine.map((p) =>
        fetch(`/api/p/${encodeURIComponent(p.id)}/photos`, { signal: ctrl.signal })
          .then((r) => (r.ok ? r.json() : { photos: [] }))
          .then((d) => ({ p, photos: d.photos || [] }))
          .catch(() => ({ p, photos: [] }))
      )
    ).then((trips) => {
      if (!alive) return;
      albumSec.querySelector('.ta-list').innerHTML = trips
        .map(({ p, photos }) => {
          const shown = photos.slice(0, 6);
          const more = photos.length - shown.length;
          return `<article class="ta-trip">
            <header class="ta-head">
              <div><b>${esc(p.title || p.place)}</b><span class="faint">${esc(p.place)}${p.target ? ` · ${fmtDot(p.target)}` : ''}</span></div>
              <div class="ta-links"><a class="btn btn--sm" href="${esc(p.href)}#review">여행기 쓰기</a><a class="btn btn--sm btn--solid" href="${esc(p.href)}#album">사진첩 →</a></div>
            </header>
            ${
              shown.length
                ? `<a class="ta-strip" href="${esc(p.href)}#album" aria-label="${esc(p.title || p.place)} 사진 ${photos.length}장">${shown
                    .map((ph, i) => `<span class="ta-ph${i === shown.length - 1 && more > 0 ? ' has-more' : ''}"><img src="${esc(ph.thumb)}" alt="" loading="lazy" decoding="async">${i === shown.length - 1 && more > 0 ? `<b>+${more}</b>` : ''}</span>`)
                    .join('')}</a>`
                : `<a class="ta-empty" href="${esc(p.href)}#album">아직 사진이 없어요. 여행 사진을 올려 보세요 →</a>`
            }
          </article>`;
        })
        .join('');
      albumSec.hidden = false;
    });
  }

  // 처음 보는 '다녀옴' 탑승권엔 도착 도장이 쾅 찍힌다
  try {
    const seen = new Set(JSON.parse(localStorage.getItem('sdt:arrivedSeen') || '[]'));
    all
      .filter((p) => tripPhase(p).phase === 'done' && !seen.has(p.id))
      .forEach((p) => {
        tickets.querySelector(`.ticket[data-slug="${CSS.escape(p.id)}"]`)?.classList.add('stamp-in');
        seen.add(p.id);
      });
    localStorage.setItem('sdt:arrivedSeen', JSON.stringify([...seen]));
  } catch {}

  return () => cleanups.forEach((fn) => fn());
}
