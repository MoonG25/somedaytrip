// 공유 썸네일(OG 이미지): 사이트의 탑승권(blog/ticket.js + plans.css .ticket + ticket-foil.css)을 1200×630 그림으로 그대로 옮긴다.
// Satori는 flex·절대 위치만 되고 CSS 마스크·원뿔 그라데이션·세로쓰기가 없어서,
//  - 위조방지 무늬(무지개 인쇄)·홀로그램 필름·씰 은박은 SVG로 그려 겹치고
//  - 절취선 구멍·위아래 반원 홈은 구멍 너머 그늘색·바탕색 원을 덮어서 만들고
//  - 세로 일련번호·씰 테두리 글자는 글자를 돌려서 놓는다.
// 빛은 손을 대지 않은 그대로(가운데)다. 고무도장 잉크 결은 그리지 않는다.
import { ImageResponse } from 'next/og';
import { sceneSvg } from '@/blog/art.js';
import { ARC_PATH, STATUS, SCOPE, barcode, flagOf, guillocheSvg, nights, readiness, ticketKind, totalBudget, travelField, viaText, shownStatus, tripPhase } from '@/blog/plans-lib.js';
import { ddayLabel, security } from '@/blog/ticket.js';
import type { View } from '@/blog/plans-lib.js';

export const OG_SIZE = { width: 1200, height: 630 };
export { OG_REV } from './og-rev'; // 그림을 바꾸면 판을 올린다

// plans.css의 라이트 테마 색
const C = {
  paper: '#f3efe6',
  ticket: '#fbf9f3',
  ink: '#17150f',
  ink2: '#4b473e',
  ink3: '#8c8678',
  line: 'rgba(23,21,15,0.22)',
};
const TONE: Record<string, string> = { booked: '#2e9e58', preparing: '#d68910', planning: '#e5603f', dream: '#4a6fd1', done: '#8d7650', skipped: '#8a8a93' };
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

const svgUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

/** 항로 곡선 위 t 지점과 진행 방향 (탑승권에 마우스를 올렸을 때처럼 비행기가 날아가는 중) */
function arcPoint(t: number) {
  const P = [
    [14, 46],
    [60, -6],
    [140, -6],
    [186, 46],
  ];
  const b = (i: number) => (1 - t) ** 3 * P[0][i] + 3 * (1 - t) ** 2 * t * P[1][i] + 3 * (1 - t) * t ** 2 * P[2][i] + t ** 3 * P[3][i];
  const d = (i: number) => 3 * (1 - t) ** 2 * (P[1][i] - P[0][i]) + 6 * (1 - t) * t * (P[2][i] - P[1][i]) + 3 * t ** 2 * (P[3][i] - P[2][i]);
  return { x: b(0), y: b(1), ang: (Math.atan2(d(1), d(0)) * 180) / Math.PI };
}

function arcSvg(tone: string, icon: string, upright: boolean) {
  const t = 0.6;
  const p = arcPoint(t);
  const g = upright ? `translate(${p.x.toFixed(2)} ${(p.y - 4).toFixed(2)}) scale(0.9)` : `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.ang.toFixed(1)})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -10 200 62" width="400" height="124">
    <path d="${ARC_PATH}" fill="none" stroke="${C.ink3}" stroke-width="1.2" stroke-dasharray="2 4"/>
    <path d="${ARC_PATH}" fill="none" stroke="${tone}" stroke-width="2.2" stroke-linecap="round" pathLength="1" stroke-dasharray="${t} 1"/>
    <g transform="${g}"><path d="${icon}" fill="${tone}" fill-rule="evenodd"/></g>
  </svg>`;
}

function ringSvg(pct: number) {
  const r = 15.9155;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" width="72" height="72">
    <circle cx="18" cy="18" r="${r}" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="3"/>
    ${pct > 0 ? `<circle cx="18" cy="18" r="${r}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 18 18)"/>` : ''}
  </svg>`;
}

/* ---------- 색: CSS의 oklch(from 색 l c h+80) 무지개 인쇄를 서버에서 같게 계산한다 ---------- */
type RGB = [number, number, number];
const hexRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
const rgbHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
function oklch(hex: string) {
  const [r, g, b] = hexRgb(hex).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), H: Math.atan2(B, A) };
}
function fromOklch(L: number, C: number, H: number) {
  const A = C * Math.cos(H);
  const B = C * Math.sin(H);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return rgbHex([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(toSrgb) as RGB);
}
/** 색상을 dh도, 밝기를 dl만큼 옮긴 색 */
function shiftHue(hex: string, dh: number, dl = 0) {
  const { L, C, H } = oklch(hex);
  return fromOklch(L + dl, C, H + (dh * Math.PI) / 180);
}
/** 다녀온 표의 씰(sepia 0.35 · saturate 0.8), 안 간 표의 씰(grayscale) */
function sealTint(hex: string, kind: 'done' | 'skipped' | '') {
  if (!kind) return hex;
  const [r, g, b] = hexRgb(hex);
  if (kind === 'skipped') {
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return rgbHex([y, y, y]);
  }
  const k = 0.35;
  const sep: RGB = [0.393 * r + 0.769 * g + 0.189 * b, 0.349 * r + 0.686 * g + 0.168 * b, 0.272 * r + 0.534 * g + 0.131 * b];
  const c = [r, g, b].map((v, i) => v * (1 - k) + sep[i] * k) as RGB;
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return rgbHex(c.map((v) => y + (v - y) * 0.8) as RGB);
}

/** 무지개 인쇄 위조방지 무늬: 상태 색에서 이웃 색으로 번진다 (ticket-foil.css .guilloche와 같은 세 색) */
function irisGuilloche(seed: string, tone: string) {
  const stops = `<stop offset=".12" stop-color="${tone}"/><stop offset=".52" stop-color="${shiftHue(tone, 80)}"/><stop offset=".92" stop-color="${shiftHue(tone, -50, -0.04)}"/>`;
  return guillocheSvg(seed)
    .replace('<g fill="none" stroke="#000"', `<defs><linearGradient id="ir" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="400" y2="70">${stops}</linearGradient></defs><g fill="none" stroke="url(#ir)"`);
}

/** 홀로그램 필름: 지구·물결·별·비행기 무늬가 늘 옅게 깔리고, 가운데로 지나가는 빛줄기 안에서만 무지개 (ticket-foil.css .tk-lam) */
function filmSvg(w: number, h: number, k: number, opacity: number) {
  const tile = `<g fill="none" stroke="#fff" stroke-width="1.1"><circle cx="30" cy="28" r="6.5"/><ellipse cx="30" cy="28" rx="2.8" ry="6.5"/><path d="M23.5 28h13M24.6 24.8h10.8M24.6 31.2h10.8"/><path d="M0 64q21-6 42 0t42 0 42 0 42 0" stroke-width=".8"/></g><path fill="#fff" d="M114 13l1.3 3.7 3.7 1.3-3.7 1.3-1.3 3.7-1.3-3.7-3.7-1.3 3.7-1.3z"/><path fill="#fff" transform="translate(122 90) rotate(-28) scale(.72)" d="M8 0 L2 -1.2 L-2 -7 L-4 -7 L-2.2 -1.2 L-6 -1 L-7.6 -3 L-8.6 -3 L-7.8 0 L-8.6 3 L-7.6 3 L-6 1 L-2.2 1.2 L-4 7 L-2 7 L2 1.2 Z"/>`;
  // CSS linear-gradient(105deg …)를 가로 세 배 너비(inset 0 -100%) 상자에 깐 것과 같은 선
  const a = (105 * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = 3 * w * Math.abs(dx) + h * Math.abs(dy);
  const [cx, cy] = [w / 2, h / 2];
  const band = [
    [0.455, 'transparent'],
    [0.47, '#ff8fcf'],
    [0.49, '#8fd8ff'],
    [0.51, '#fff18a'],
    [0.53, '#9ff5b0'],
    [0.55, '#c9a3ff'],
    [0.565, 'transparent'],
  ]
    .map(([o, c]) => (c === 'transparent' ? `<stop offset="${o}" stop-color="#fff" stop-opacity="0"/>` : `<stop offset="${o}" stop-color="${c}"/>`))
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <pattern id="t" width="${168 * k}" height="${108 * k}" patternUnits="userSpaceOnUse"><g transform="scale(${k})">${tile}</g></pattern>
      <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="url(#t)"/></mask>
      <linearGradient id="b" gradientUnits="userSpaceOnUse" x1="${(cx - (dx * len) / 2).toFixed(1)}" y1="${(cy - (dy * len) / 2).toFixed(1)}" x2="${(cx + (dx * len) / 2).toFixed(1)}" y2="${(cy + (dy * len) / 2).toFixed(1)}">${band}</linearGradient>
    </defs>
    <g mask="url(#m)" opacity="${opacity}"><rect width="${w}" height="${h}" fill="${C.ink}" fill-opacity=".05"/><rect width="${w}" height="${h}" fill="url(#b)"/></g>
  </svg>`;
}

const FOIL = ['#ffb0dc', '#a8e6ff', '#fff3a3', '#b9f7c4', '#d6bcff'];
/** 스텁의 홀로그램 씰 바탕(글자 빼고): 무지개 부채꼴 은박 + 가는 동심원 + 테두리 선 + 반사광 (ticket-foil.css .tk-seal) */
function sealSvg(size: number, kind: 'done' | 'skipped' | '', star: boolean) {
  const foil = FOIL.map((c) => sealTint(c, kind));
  const mix = (a: string, b: string, t: number) => rgbHex(hexRgb(a).map((v, i) => v + (hexRgb(b)[i] - v) * t) as RGB);
  // 원뿔 그라데이션(두 바퀴 무지개)을 가는 부채꼴 120장으로. 빛이 가운데일 때 은박은 110도 돌아 있다
  const N = 120;
  const R = 75;
  const rot = (110 * Math.PI) / 180;
  let wedges = '';
  for (let i = 0; i < N; i++) {
    const t = (i / N) * 10;
    const c = mix(foil[Math.floor(t) % 5], foil[(Math.floor(t) + 1) % 5], t - Math.floor(t));
    const a0 = (i / N) * 2 * Math.PI + rot - Math.PI / 2;
    const a1 = ((i + 1.15) / N) * 2 * Math.PI + rot - Math.PI / 2;
    wedges += `<path d="M50 50L${(50 + R * Math.cos(a0)).toFixed(2)} ${(50 + R * Math.sin(a0)).toFixed(2)}L${(50 + R * Math.cos(a1)).toFixed(2)} ${(50 + R * Math.sin(a1)).toFixed(2)}Z" fill="${c}"/>`;
  }
  let rings = '';
  for (let r = 4.35; r < R; r += 4.8) rings += `<circle cx="50" cy="50" r="${r.toFixed(2)}"/>`;
  const starPath = star ? `<path d="M50 40l2.6 7.4 7.4 2.6-7.4 2.6L50 60l-2.6-7.4L40 50l7.4-2.6z" fill="rgb(22,24,34)" fill-opacity=".72"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
    <defs>
      <clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath>
      <radialGradient id="g" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".48" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset=".75" stop-color="#000" stop-opacity=".1"/></linearGradient>
    </defs>
    <g clip-path="url(#c)">
      <rect width="100" height="100" fill="#dfe3ea"/>
      ${wedges}
      <g fill="none" stroke="#fff" stroke-opacity=".42" stroke-width=".93">${rings}</g>
      <g fill="none" stroke="#000" stroke-opacity=".45"><circle cx="50" cy="50" r="47.5"/><circle cx="50" cy="50" r="31" stroke-width=".8"/></g>
      <rect width="100" height="100" fill="url(#g)"/>
      <rect width="100" height="100" fill="url(#s)"/>
      ${starPath}
    </g>
  </svg>`;
}

/** 다녀온 표를 붙인 마스킹테이프: 손으로 찢은 지그재그 양 끝 + 옅은 세로 결 (ticket-foil.css .tk-tape) */
function tapeSvg(w: number, h: number, color: string) {
  const z = 9; // 이 하나의 높이 (CSS --z 5px를 키운 값)
  const d = 4.5; // 이 깊이
  const n = Math.max(2, Math.round(h / (z / 2)));
  const ys = Array.from({ length: n + 1 }, (_, i) => (i * h) / n);
  // 오른쪽 끝은 위에서 아래로, 왼쪽 끝은 아래에서 위로: 봉우리와 골이 번갈아
  const right = ys.map((y, i) => `${i % 2 ? w : w - d} ${y.toFixed(1)}`);
  const left = ys.map((y, i) => `${i % 2 ? 0 : d} ${y.toFixed(1)}`).reverse();
  const shape = `M${[...right, ...left].join('L')}Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <clipPath id="c"><path d="${shape}"/></clipPath>
      <pattern id="p" width="18" height="${h}" patternUnits="userSpaceOnUse"><rect width="5.4" height="${h}" fill="#fff" fill-opacity=".3"/></pattern>
    </defs>
    <g clip-path="url(#c)" opacity=".88"><rect width="${w}" height="${h}" fill="${color}"/><rect width="${w}" height="${h}" fill="url(#p)"/></g>
  </svg>`;
}

const RING = 'SOMEDAYTRIP • BOARDING PASS • ';
let ringCache: string | undefined;
/** 씰 테두리 글자 (ticket-foil.css --seal-ring의 textPath와 같은 자리: 왼쪽에서 시작해 시계 방향).
 *  작은 크기로 글자를 하나씩 돌려 놓으면 픽셀에 맞춰 자리가 튀어서, 4배로 그린 그림을 줄여 붙인다. 문구가 늘 같아 한 번만 그린다 */
async function ringImage(mono: ArrayBuffer | null) {
  if (ringCache || !mono) return ringCache;
  const S = 400;
  const u = S / 100;
  const chars = [...RING].map((ch, i) => {
    const s = i * (8.4 * 0.6 + 2.3) + (8.4 * 0.6) / 2;
    const th = s / 37;
    return (
      <span key={i} style={{ position: 'absolute', left: (50 - 37 * Math.cos(th)) * u - 20, top: (50 - 37 * Math.sin(th)) * u - 20, width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'Mono', fontWeight: 700, fontSize: 8.4 * u, lineHeight: 1, color: 'rgba(0,0,0,0.5)', transform: `rotate(${((th * 180) / Math.PI - 90).toFixed(2)}deg)` }}>
        {ch}
      </span>
    );
  });
  try {
    const png = await new ImageResponse(<div style={{ position: 'relative', display: 'flex', width: S, height: S }}>{chars}</div>, { width: S, height: S, fonts: [{ name: 'Mono', data: mono, weight: 700, style: 'normal' }] }).arrayBuffer();
    ringCache = `data:image/png;base64,${Buffer.from(png).toString('base64')}`;
  } catch {
    // 테두리 글자 없이 그린다
  }
  return ringCache;
}

/** 쓰는 글자만 Google Fonts에서 받아 온다 (모르는 브라우저로 요청하면 ttf를 준다) */
async function font(family: string, weight: number, text: string) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`)).text();
    const url = css.match(/src: url\((.+?)\) format/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}
async function serif(text: string) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Instrument+Serif&text=${encodeURIComponent(text)}`)).text();
    const url = css.match(/src: url\((.+?)\) format/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

const dot = (iso: string) => iso.replace(/-/g, '.');
const won = (n: number) => `₩${n.toLocaleString('ko-KR')}`;

/** 탑승권 미리보기 그림. p는 toView()로 만든 계획 (예시가 아니어도 됨) */
export async function ticketImage(p: View, { brand = false }: { brand?: boolean } = {}) {
  const shown = shownStatus(p);
  const tone = TONE[shown] ?? TONE.dream;
  const st = STATUS[shown];
  const dd = ddayLabel(p);
  const ready = readiness(p);
  const tf = travelField(p);
  const chip = brand ? '섬데트' : `${p.sample ? '예시 · ' : ''}${p.scope !== 'abroad' ? `${SCOPE[p.scope].ko} · ` : ''}${tripPhase(p).phase === 'during' ? '여행 중' : st.ko}`;
  const tk = ticketKind(p);
  const code = tk.to;
  const sec = security(p, tk);
  const sealKind = shown === 'done' ? 'done' : shown === 'skipped' ? 'skipped' : '';
  const sealCode = /^[A-Z]{3}$/.test(code) ? code : '';
  // 함께 들르는 도시 (여러 도시 여행). 대표 탑승권엔 없다
  const via = brand ? '' : viaText(p);
  const flag = brand ? '✈️' : p.scope === 'abroad' || p.countryCode ? flagOf(p.countryCode) : SCOPE[p.scope].icon;
  const fields = brand
    ? [
        ['출발', '언젠가'],
        ['공유', '링크 하나로'],
        ['제안', '누구나'],
        ['반영', '기장만'],
      ]
    : [
        ['출발', p.target ? dot(p.target) : '언젠가'],
        [(p.travelers || 1) > 1 ? `기간 · ${p.travelers}명` : '기간', nights(p.days)],
        [(p.travelers || 1) > 1 ? '예산 · 1인' : '예산', totalBudget(p) ? won(totalBudget(p)) : '₩0'],
        [tf.dt, tf.dd],
      ];
  // ∞·✓는 세리프 글꼴에 없어서 고딕으로
  const ddFont = /^[∞✓]$/.test(dd.big) ? 'Sans' : 'Serif';
  const now = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', month: 'numeric' }).format(new Date()));

  const sans = `∞✓${tk.from[0]}${tk.from[1]}명인·${p.place}${via}${p.title}${chip}${fields.flat().join('')}준비출발까지시간 나면다녀왔어요다녀왔나요?오늘 출발!예약 완료도착 · 다녀옴섬데트여행 중`;
  const mono = `${tk.brand} GATE CONFIRMED ARRIVED ${code} JFMASOND 0123456789%·No. ${sec.serial}${sec.micro.slice(0, 60)}${RING}`;
  const big = `${tk.from[0]}${code}0123456789`;
  const [s5, s7, s8, m4, m7, sf] = await Promise.all([
    font('Noto+Sans+KR', 500, sans),
    font('Noto+Sans+KR', 700, sans),
    font('Noto+Sans+KR', 800, sans + big),
    font('JetBrains+Mono', 400, mono),
    font('JetBrains+Mono', 700, mono),
    serif(`${dd.big}∞✓D-+via0123456789%`),
  ]);
  const fonts = [
    s5 && { name: 'Sans', data: s5, weight: 500 as const, style: 'normal' as const },
    s7 && { name: 'Sans', data: s7, weight: 700 as const, style: 'normal' as const },
    s8 && { name: 'Sans', data: s8, weight: 800 as const, style: 'normal' as const },
    m4 && { name: 'Mono', data: m4, weight: 400 as const, style: 'normal' as const },
    m7 && { name: 'Mono', data: m7, weight: 700 as const, style: 'normal' as const },
    sf && { name: 'Serif', data: sf, weight: 400 as const, style: 'normal' as const },
  ].filter(Boolean) as { name: string; data: ArrayBuffer; weight: 400 | 500 | 700 | 800; style: 'normal' }[];

  const W = 1100;
  const H = 500;
  const STUB = 280;
  const MAIN = W - STUB;
  const NOTCH = 22;
  // 사이트 큰 탑승권보다 1.7배쯤 크다: 구멍·씰·실·글자 크기를 같은 비율로
  const K = 1.7;
  const PERF = 9 * 1.4;
  const HOLE = 2.2 * 1.4;
  const SEAL = 104;
  const guilloche = svgUri(irisGuilloche(p.id, tone));
  const film = svgUri(filmSvg(MAIN, H, 1.6, shown === 'done' ? 0.5 : shown === 'skipped' ? 0.3 : 0.75));
  const seal = svgUri(sealSvg(SEAL, sealKind, !sealCode));
  const holes = Array.from({ length: Math.floor((H / 2) / PERF) * 2 + 1 }, (_, i) => H / 2 + (i - Math.floor((H / 2) / PERF)) * PERF).filter((y) => y > NOTCH && y < H - NOTCH);
  const ring = await ringImage(m7);
  const tapes = shown === 'done' ? [svgUri(tapeSvg(Math.round(96 * K), Math.round(26 * K), sec.tape))] : [];
  const arrived = shown === 'done';
  const scene = svgUri(sceneSvg(p.cover?.scene || 'mountain', p.cover?.time || 'day', p.id));
  const bars = svgUri(barcode(p.id).replace('currentColor', '#fff').replace('<svg class="barcode"', '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="56"'));

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: C.paper, fontFamily: 'Sans' }}>
        <div style={{ position: 'relative', display: 'flex', width: W, height: H }}>
          <div style={{ position: 'relative', display: 'flex', width: W, height: H, borderRadius: 38, background: C.ticket, color: C.ink, overflow: 'hidden', boxShadow: '0 28px 46px rgba(40,28,5,0.16), 0 3px 6px rgba(40,28,5,0.1)' }}>
            {/* 왼쪽: 탑승권 본문 */}
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: MAIN, height: H, padding: '38px 46px 34px' }}>
              <img src={guilloche} width={MAIN} height={H} style={{ position: 'absolute', left: 0, top: 0, width: MAIN, height: H, objectFit: 'cover', opacity: arrived ? 0.18 : 0.28 }} />
              <img src={film} width={MAIN} height={H} style={{ position: 'absolute', left: 0, top: 0, width: MAIN, height: H }} />
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={{ fontFamily: 'Mono', fontSize: 17, letterSpacing: 3, color: C.ink3, marginRight: 'auto' }}>{tk.brand}</span>
                <span style={{ padding: '5px 18px', borderRadius: 999, fontSize: 20, fontWeight: 700, color: tone, background: `${tone}24` }}>{chip}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: 82, fontWeight: 800, letterSpacing: -2.5, lineHeight: 1 }}>{tk.from[0]}</span>
                  <span style={{ marginTop: 10, fontSize: 21, color: C.ink3 }}>{tk.from[1]}</span>
                </div>
                <img src={svgUri(arcSvg(tone, tk.icon, tk.upright))} width={300} height={93} style={{ flex: 1, margin: '0 18px 30px', height: 93 }} />
                <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                  <span style={{ fontSize: 82, fontWeight: 800, letterSpacing: -2.5, lineHeight: 1 }}>{code}</span>
                  <span style={{ marginTop: 10, fontSize: 21, color: C.ink3 }}>{p.place}</span>
                  {via ? (
                    <span style={{ position: 'absolute', right: 0, top: '100%', display: 'flex', alignItems: 'baseline', marginTop: 4, width: 520, justifyContent: 'flex-end', fontSize: 18, color: C.ink2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <span style={{ fontFamily: 'Serif', fontSize: 21, color: C.ink3, marginRight: 6 }}>via</span>
                      <span style={{ display: 'flex', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{via}</span>
                    </span>
                  ) : null}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 34, fontWeight: 800, letterSpacing: -1.2, lineHeight: 1.25 }}>
                <span style={{ fontSize: 36 }}>{flag}</span>
                <span style={{ display: 'flex', maxWidth: 650, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{p.title}</span>
              </div>
              {/* 필드 위 구분선은 미세 문자: 멀리서는 선, 가까이서는 글자 */}
              <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', paddingTop: 20 }}>
                <span style={{ position: 'absolute', left: 0, right: 0, top: -5, height: 9, display: 'flex', overflow: 'hidden', whiteSpace: 'nowrap', fontFamily: 'Mono', fontWeight: 700, fontSize: 6.8, lineHeight: 1.3, letterSpacing: 0.55, color: C.ink3, opacity: 0.6 }}>{sec.micro}</span>
                {fields.map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontFamily: 'Mono', fontSize: 16, letterSpacing: 1.6, color: C.ink3 }}>{k}</span>
                    <span style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{v}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 5 }}>
                {MONTHS.map((m, i) => {
                  const best = p.months?.includes(i + 1);
                  return (
                    <div
                      key={i}
                      style={{
                        flex: 1,
                        height: 30,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 7,
                        fontFamily: 'Mono',
                        fontSize: 15,
                        fontWeight: best ? 700 : 400,
                        background: best ? tone : 'rgba(23,21,15,0.06)',
                        color: best ? C.ticket : C.ink3,
                        border: now === i + 1 ? `2.5px solid ${C.ink}` : '2.5px solid transparent',
                      }}
                    >
                      {m}
                    </div>
                  );
                })}
              </div>
              {shown === 'booked' ? (
                <div style={{ position: 'absolute', right: 52, bottom: via ? 150 : 168, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '8px 20px 7px', border: `4px solid ${tone}`, borderRadius: 12, color: tone, transform: 'rotate(-11deg)', opacity: 0.8 }}>
                  <span style={{ fontFamily: 'Mono', fontWeight: 700, fontSize: 26, letterSpacing: 4, lineHeight: 1.1 }}>CONFIRMED</span>
                  <span style={{ fontSize: 16, letterSpacing: 6, fontWeight: 700 }}>예약 완료</span>
                </div>
              ) : null}
              {/* 다녀온 표의 도착 도장: 사이트 큰 탑승권처럼 항로 위에, 예약 완료 색으로 */}
              {arrived ? (
                <div style={{ position: 'absolute', left: Math.round(MAIN * 0.4), top: Math.round(H * 0.3), display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '8px 20px 7px', border: `4px solid ${TONE.booked}`, borderRadius: 12, color: TONE.booked, transform: 'rotate(8deg)', opacity: 0.8 }}>
                  <span style={{ fontFamily: 'Mono', fontWeight: 700, fontSize: 30, letterSpacing: 4, lineHeight: 1.1 }}>ARRIVED</span>
                  <span style={{ fontSize: 17, letterSpacing: 6, fontWeight: 700 }}>도착 · 다녀옴</span>
                </div>
              ) : null}
              {/* 절취선 옆 빨간 일련번호 (세로) */}
              <span style={{ position: 'absolute', left: MAIN - 19 - 150, top: H / 2 - 10, width: 300, height: 20, display: 'flex', justifyContent: 'center', alignItems: 'center', fontFamily: 'Mono', fontWeight: 700, fontSize: 17, letterSpacing: 2.7, color: '#c2402f', opacity: 0.85, transform: 'rotate(90deg)', whiteSpace: 'nowrap' }}>No. {sec.serial}</span>
            </div>

            {/* 오른쪽: 스텁 (풍경 위에 흰 글씨) */}
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: STUB, height: H, padding: '36px 30px 32px 40px', color: '#fff' }}>
              <img src={scene} width={STUB} height={H} style={{ position: 'absolute', left: 0, top: 0, width: STUB, height: H, objectFit: 'cover' }} />
              {/* 다녀온 표는 바랜 사진 (사이트: saturate .45 · sepia .35) */}
              {arrived ? <div style={{ position: 'absolute', left: 0, top: 0, width: STUB, height: H, background: 'rgba(128,112,88,0.42)' }} /> : null}
              <div style={{ position: 'absolute', left: 0, top: 0, width: STUB, height: H, background: 'linear-gradient(180deg, rgba(8,8,12,0.2), rgba(8,8,12,0.62))' }} />
              {/* 은박 보안선: 절취선 옆에 박힌 가는 무지개 실 */}
              <div style={{ position: 'absolute', left: 15, top: 0, width: 7, height: H, opacity: sealKind === 'skipped' ? 0.6 : 0.85, background: `linear-gradient(180deg, ${['#a8e6ff', '#fff3a3', '#b9f7c4', '#d6bcff', '#ffb0dc', '#a8e6ff', '#fff3a3'].map((c) => sealTint(c, sealKind === 'skipped' ? 'skipped' : '')).join(', ')})`, boxShadow: '0 0 0 1px rgba(255,255,255,0.35)' }} />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontFamily: 'Mono', fontSize: 17, letterSpacing: 2, color: 'rgba(255,255,255,0.75)' }}>GATE</span>
                <span style={{ fontFamily: 'Mono', fontWeight: 700, fontSize: 46, lineHeight: 1 }}>{String(p.priority ?? 0).padStart(2, '0')}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontFamily: ddFont, fontSize: ddFont === 'Sans' ? 64 : 70, fontWeight: 500, lineHeight: 0.95, letterSpacing: -1.5 }}>{dd.big}</span>
                <span style={{ fontSize: 20, color: 'rgba(255,255,255,0.8)', marginTop: 6 }}>{dd.small}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ position: 'relative', display: 'flex', width: 72, height: 72, alignItems: 'center', justifyContent: 'center' }}>
                  <img src={svgUri(ringSvg(ready.pct))} width={72} height={72} style={{ position: 'absolute', left: 0, top: 0 }} />
                  {/* 세 자리(100%)는 고리 안쪽(지름 약 58px)을 넘지 않게 작게 */}
                  <span style={{ fontFamily: 'Serif', fontSize: ready.pct >= 100 ? 22 : 28 }}>
                    {ready.pct}
                    <span style={{ fontSize: ready.pct >= 100 ? 12 : 15 }}>%</span>
                  </span>
                </div>
                <span style={{ fontSize: 20, color: 'rgba(255,255,255,0.8)' }}>준비</span>
              </div>
              <img src={bars} width={210} height={52} style={{ opacity: 0.88 }} />
              {/* 홀로그램 씰: 둥근 은박 스티커, 가운데 도착지 코드 */}
              <div style={{ position: 'absolute', top: 32, right: 28, width: SEAL, height: SEAL, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999, opacity: sealKind === 'skipped' ? 0.75 : 1, boxShadow: '0 0 0 2px rgba(255,255,255,0.6), 0 5px 14px rgba(0,0,0,0.38)' }}>
                <img src={seal} width={SEAL} height={SEAL} style={{ position: 'absolute', left: 0, top: 0 }} />
                {ring ? <img src={ring} width={SEAL} height={SEAL} style={{ position: 'absolute', left: 0, top: 0 }} /> : null}
                {sealCode ? <span style={{ fontFamily: 'Mono', fontWeight: 700, fontSize: 23, letterSpacing: 0.5, lineHeight: 1, color: 'rgba(22,24,34,0.72)', textShadow: '0 1px 0 rgba(255,255,255,0.6)' }}>{sealCode}</span> : null}
              </div>
            </div>

            {/* 절취선: 종이를 뚫은 구멍 줄. 구멍 너머로 탑승권이 바닥에 드리운 그늘이 보인다 */}
            {holes.map((y, i) => (
              <div key={i} style={{ position: 'absolute', left: MAIN - HOLE, top: y - HOLE, width: HOLE * 2, height: HOLE * 2, borderRadius: 999, background: 'linear-gradient(90deg, #e6e0d5, #cfc6b7 35%, #cfc6b7 65%, #e6e0d5)' }} />
            ))}
            {/* 절취선 위·아래 반원 홈 */}
            <div style={{ position: 'absolute', left: MAIN - NOTCH, top: -NOTCH, width: NOTCH * 2, height: NOTCH * 2, borderRadius: 999, background: C.paper }} />
            <div style={{ position: 'absolute', left: MAIN - NOTCH, bottom: -NOTCH, width: NOTCH * 2, height: NOTCH * 2, borderRadius: 999, background: C.paper }} />
          </div>
          {/* 다녀온 표: 다이어리에 마스킹테이프로 붙인 것처럼 (큰 표는 두 장) */}
          {tapes.length ? <img src={tapes[0]} width={Math.round(96 * K)} height={Math.round(26 * K)} style={{ position: 'absolute', left: Math.round(30 * K), top: Math.round(-11 * K), transform: 'rotate(-6deg)' }} /> : null}
          {tapes.length ? <img src={tapes[0]} width={Math.round(96 * K)} height={Math.round(26 * K)} style={{ position: 'absolute', right: STUB + Math.round(40 * K), bottom: Math.round(-10 * K), transform: 'rotate(4deg)' }} /> : null}
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts,
      emoji: 'twemoji',
      // 주소에 버전이 붙어 있어서 같은 주소면 늘 같은 그림이다 → CDN에 오래 둔다
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=86400' },
    }
  );
}

/** 홈·계획 쓰기 공유용 대표 탑승권 */
export const BRAND_VIEW = {
  id: 'somedaytrip-brand',
  slug: 'brand',
  href: '/',
  title: '언젠가 갈 여행을, 같이.',
  place: '어디든',
  placeEn: 'SOMEDAY',
  country: '',
  countryCode: '',
  iata: '???',
  scope: 'abroad',
  status: 'dream',
  priority: 1,
  target: null,
  days: 5,
  months: [4, 5, 9, 10],
  tz: 'Asia/Seoul',
  currency: 'KRW',
  cover: { scene: 'mountain', time: 'dusk' },
  why: '',
  tags: [],
  intro: '',
  coords: [41.0, 29.0],
  budget: {},
  checklist: [
    ['링크 보내기', true],
    ['제안 받기', true],
    ['떠나기', false],
  ],
  ownerName: '섬데트',
  visibility: 'public',
  version: 1,
  createdAt: 0,
  updatedAt: 0,
  items: [],
  stops: [],
} as unknown as View;
