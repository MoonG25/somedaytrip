// 여행기 속 사진 편집: 돌리기 · 자르기 · 필터 · 밝기/대비/채도.
// 사진첩 원본은 그대로 두고, 글에 넣은 그 자리의 사진 줄에 편집값을 적는다 (같은 사진을 글마다 다르게 다듬을 수 있다).
//   [[사진:id 센소지 |r=90;c=0.1,0.05,0.8,0.6;f=film;b=1.1;k=0.95;s=1.2]]
// 화면에는 CSS(filter·돌리기·자르기 틀)로 보여 주고, 내려받기(ZIP)에서만 캔버스로 구워 새 JPEG로 만든다.

export type Rot = 0 | 90 | 180 | 270;
export type FilterName = '' | 'vivid' | 'warm' | 'film' | 'mono';
/** 자르기 틀: 돌린 뒤 사진 위에서 왼쪽·위·폭·높이 (0~1) */
export type Crop = [number, number, number, number];

export interface PhotoEdit {
  rot: Rot;
  crop: Crop | null;
  f: FilterName;
  /** 밝기 · 대비 · 채도 (1 = 그대로) */
  b: number;
  k: number;
  s: number;
}

export const NO_EDIT: PhotoEdit = { rot: 0, crop: null, f: '', b: 1, k: 1, s: 1 };

export const FILTERS: { id: FilterName; label: string }[] = [
  { id: '', label: '원본' },
  { id: 'vivid', label: '선명하게' },
  { id: 'warm', label: '따뜻하게' },
  { id: 'film', label: '필름' },
  { id: 'mono', label: '흑백' },
];

/** 보정 손잡이의 범위 (가운데 1 = 그대로) */
export const ADJUST = [
  { key: 'b', label: '밝기', min: 0.6, max: 1.4 },
  { key: 'k', label: '대비', min: 0.6, max: 1.4 },
  { key: 's', label: '채도', min: 0, max: 2 },
] as const;

type Op = ['brightness' | 'contrast' | 'saturate' | 'sepia' | 'grayscale' | 'hue-rotate', number];

const PRESET: Record<FilterName, Op[]> = {
  '': [],
  vivid: [
    ['saturate', 1.35],
    ['contrast', 1.08],
  ],
  warm: [
    ['sepia', 0.22],
    ['saturate', 1.15],
    ['hue-rotate', -6],
  ],
  film: [
    ['contrast', 0.9],
    ['saturate', 0.78],
    ['sepia', 0.14],
    ['brightness', 1.05],
  ],
  mono: [
    ['grayscale', 1],
    ['contrast', 1.1],
  ],
};

/** 색 바꾸기를 차례대로: 필터 다음에 손잡이 보정 */
export function colorOps(e: PhotoEdit): Op[] {
  const ops: Op[] = [...PRESET[e.f]];
  if (e.b !== 1) ops.push(['brightness', e.b]);
  if (e.k !== 1) ops.push(['contrast', e.k]);
  if (e.s !== 1) ops.push(['saturate', e.s]);
  return ops;
}

/** 화면(CSS)과 캔버스(ctx.filter)에 같이 쓰는 filter 글 */
export const cssFilter = (e: PhotoEdit) => colorOps(e).map(([n, v]) => `${n}(${n === 'hue-rotate' ? `${v}deg` : v})`).join(' ');

export const isEdited = (e: PhotoEdit | null | undefined) => !!e && (e.rot !== 0 || !!e.crop || e.f !== '' || e.b !== 1 || e.k !== 1 || e.s !== 1);

/* ---------- 사진 줄에 적기·읽기 ---------- */

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function encodeEdit(e: PhotoEdit): string {
  if (!isEdited(e)) return '';
  const parts: string[] = [];
  if (e.rot) parts.push(`r=${e.rot}`);
  if (e.crop) parts.push(`c=${e.crop.map(r3).join(',')}`);
  if (e.f) parts.push(`f=${e.f}`);
  if (e.b !== 1) parts.push(`b=${r2(e.b)}`);
  if (e.k !== 1) parts.push(`k=${r2(e.k)}`);
  if (e.s !== 1) parts.push(`s=${r2(e.s)}`);
  return parts.join(';');
}

/** 모르는 값·틀린 값은 버리고 읽는다 (손으로 고친 줄이어도 글이 깨지지 않게) */
export function decodeEdit(s: string): PhotoEdit | null {
  const e: PhotoEdit = { ...NO_EDIT };
  for (const part of s.split(';')) {
    const [k, v = ''] = part.split('=');
    const n = Number(v);
    if (k === 'r' && [90, 180, 270].includes(n)) e.rot = n as Rot;
    else if (k === 'c') {
      const c = v.split(',').map(Number);
      if (c.length === 4 && c.every((x) => Number.isFinite(x))) e.crop = normCrop(c as Crop);
    } else if (k === 'f' && FILTERS.some((x) => x.id === v)) e.f = v as FilterName;
    else if (k === 'b' && Number.isFinite(n)) e.b = clamp(n, 0.6, 1.4);
    else if (k === 'k' && Number.isFinite(n)) e.k = clamp(n, 0.6, 1.4);
    else if (k === 's' && Number.isFinite(n)) e.s = clamp(n, 0, 2);
  }
  return isEdited(e) ? e : null;
}

/** 자르기 틀을 사진 안으로, 너무 작지 않게. 사진 전체면 자르기 없음 */
export function normCrop(c: Crop): Crop | null {
  const MIN = 0.05;
  const w = clamp(c[2], MIN, 1);
  const h = clamp(c[3], MIN, 1);
  const x = clamp(c[0], 0, 1 - w);
  const y = clamp(c[1], 0, 1 - h);
  if (w > 0.995 && h > 0.995) return null;
  return [r3(x), r3(y), r3(w), r3(h)];
}

/* ---------- 모양: 돌린 크기 · 자른 크기 ---------- */

/** 돌린 뒤 사진 크기 */
export const rotated = (w: number, h: number, rot: Rot) => (rot % 180 ? { w: h, h: w } : { w, h });

/** 편집이 끝난 사진의 크기 (화면 비율·구운 파일 크기) */
export function outSize(w: number, h: number, e: PhotoEdit | null) {
  const r = rotated(w, h, e?.rot ?? 0);
  const c = e?.crop ?? [0, 0, 1, 1];
  return { w: Math.max(1, Math.round(r.w * c[2])), h: Math.max(1, Math.round(r.h * c[3])) };
}

/** 비율에 맞는 가장 큰 가운데 틀 (ratio = 폭/높이, 돌린 사진 기준) */
export function centeredCrop(w: number, h: number, rot: Rot, ratio: number | null): Crop | null {
  if (!ratio) return null;
  const r = rotated(w, h, rot);
  const pr = r.w / r.h;
  return ratio > pr ? normCrop([0, (1 - pr / ratio) / 2, 1, pr / ratio]) : normCrop([(1 - ratio / pr) / 2, 0, ratio / pr, 1]);
}

export type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

/** 자르기 틀 끌기: 가운데는 옮기고, 모서리는 맞은편 모서리를 붙든 채 늘이고 줄인다.
 *  rn: 틀의 비율(정규화한 폭/높이, 자유면 null). 많이 움직인 쪽을 따라 다른 쪽을 맞춘다 */
export function dragCrop(c0: Crop, h: Handle, dx: number, dy: number, rn: number | null): Crop | null {
  const MIN = 0.05;
  const [x, y, w, hh] = c0;
  if (h === 'move') return normCrop([clamp(x + dx, 0, 1 - w), clamp(y + dy, 0, 1 - hh), w, hh]);
  const west = h === 'nw' || h === 'sw';
  const north = h === 'nw' || h === 'ne';
  const ax = west ? x + w : x;
  const ay = north ? y + hh : y;
  const fx = clamp((west ? x : x + w) + dx, 0, 1);
  const fy = clamp((north ? y : y + hh) + dy, 0, 1);
  let nw = Math.max(MIN, west ? ax - fx : fx - ax);
  let nh = Math.max(MIN, north ? ay - fy : fy - ay);
  const maxW = west ? ax : 1 - ax;
  const maxH = north ? ay : 1 - ay;
  if (rn) {
    if (Math.abs(nw - w) / w >= Math.abs(nh - hh) / hh) nh = nw / rn;
    else nw = nh * rn;
    const k = Math.min(1, maxW / nw, maxH / nh);
    nw *= k;
    nh *= k;
  } else {
    nw = Math.min(nw, maxW);
    nh = Math.min(nh, maxH);
  }
  return normCrop([west ? ax - nw : ax, north ? ay - nh : ay, nw, nh]);
}

/** 오른쪽으로 90° 돌리면 자르기 틀도 같이 돈다 (같은 부분을 계속 남긴다) */
export function rotateRight(e: PhotoEdit): PhotoEdit {
  const rot = ((e.rot + 90) % 360) as Rot;
  const c = e.crop;
  return { ...e, rot, crop: c ? normCrop([1 - c[1] - c[3], c[0], c[3], c[2]]) : null };
}

/* ---------- 색: 캔버스가 filter를 못 쓰는 브라우저(옛 사파리)를 위한 같은 계산 ---------- */

type M = number[]; // 3×3, 줄 차례
const mat = (op: Op): M | null => {
  const [n, v] = op;
  if (n === 'saturate') {
    const s = v;
    return [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
  }
  if (n === 'grayscale') {
    const a = 1 - clamp(v, 0, 1);
    return [0.2126 + 0.7874 * a, 0.7152 - 0.7152 * a, 0.0722 - 0.0722 * a, 0.2126 - 0.2126 * a, 0.7152 + 0.2848 * a, 0.0722 - 0.0722 * a, 0.2126 - 0.2126 * a, 0.7152 - 0.7152 * a, 0.0722 + 0.9278 * a];
  }
  if (n === 'sepia') {
    const a = 1 - clamp(v, 0, 1);
    return [0.393 + 0.607 * a, 0.769 - 0.769 * a, 0.189 - 0.189 * a, 0.349 - 0.349 * a, 0.686 + 0.314 * a, 0.168 - 0.168 * a, 0.272 - 0.272 * a, 0.534 - 0.534 * a, 0.131 + 0.869 * a];
  }
  if (n === 'hue-rotate') {
    const t = (v * Math.PI) / 180;
    const c = Math.cos(t);
    const s = Math.sin(t);
    return [
      0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
      0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
      0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
    ];
  }
  return null;
};

/** RGBA 바이트에 색 바꾸기를 차례대로 (CSS filter 정의와 같은 식, 단계마다 0~255로 자른다) */
export function applyOps(px: Uint8ClampedArray, ops: Op[]) {
  if (!ops.length) return px;
  const steps = ops.map((op) => ({ op, m: mat(op) }));
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i];
    let g = px[i + 1];
    let b = px[i + 2];
    for (const { op, m } of steps) {
      if (m) {
        const nr = m[0] * r + m[1] * g + m[2] * b;
        const ng = m[3] * r + m[4] * g + m[5] * b;
        const nb = m[6] * r + m[7] * g + m[8] * b;
        r = nr;
        g = ng;
        b = nb;
      } else if (op[0] === 'brightness') {
        r *= op[1];
        g *= op[1];
        b *= op[1];
      } else {
        const k = op[1];
        r = (r - 127.5) * k + 127.5;
        g = (g - 127.5) * k + 127.5;
        b = (b - 127.5) * k + 127.5;
      }
      r = clamp(r, 0, 255);
      g = clamp(g, 0, 255);
      b = clamp(b, 0, 255);
    }
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
  }
  return px;
}

/** 내려받기용: 원본 사진에 편집을 구워 새 캔버스로 (브라우저에서만) */
export function bake(img: CanvasImageSource & { width: number; height: number }, e: PhotoEdit): HTMLCanvasElement {
  const W = img.width;
  const H = img.height;
  const R = rotated(W, H, e.rot);
  const c = e.crop ?? [0, 0, 1, 1];
  const out = outSize(W, H, e);
  const cv = document.createElement('canvas');
  cv.width = out.w;
  cv.height = out.h;
  const g = cv.getContext('2d')!;
  const filter = cssFilter(e);
  const native = typeof g.filter === 'string';
  if (native && filter) g.filter = filter;
  g.translate(-c[0] * R.w, -c[1] * R.h);
  g.translate(R.w / 2, R.h / 2);
  g.rotate((e.rot * Math.PI) / 180);
  g.drawImage(img, -W / 2, -H / 2);
  if (!native && filter) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    const d = g.getImageData(0, 0, out.w, out.h);
    applyOps(d.data, colorOps(e));
    g.putImageData(d, 0, 0);
  }
  return cv;
}
