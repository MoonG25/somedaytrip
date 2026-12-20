// 여행기 쓰기 화면의 조각: 본문 글자를 [글, 덩이, 글, 덩이, …, 글]로 나눠, 쓰는 화면에서 읽는 글과 같은 모양으로 보여 준다.
// 덩이: 사진 · 소제목 · 인용 · 구분선. 저장하는 본문 규칙(review-export.ts)은 글자 그대로다:
//   빈 줄 = 문단, "## " = 소제목("# "도 소제목으로 읽는다), "> " = 인용, "---" = 구분선, [[사진:id 이름]] 한 줄 = 사진.
// 글 조각과 덩이는 늘 번갈아 온다 (덩이 둘이 붙어 있어도 사이에 빈 글 조각이 있어 그 자리에 쓸 수 있다).
import { HEADING_LINE, PHOTO_LINE, QUOTE_LINE, RULE_LINE } from './review-export';

export type Seg =
  | { k: string; t: 'text'; v: string }
  | { k: string; t: 'photo'; id: string; line: string }
  /** 올리는 중인 사진: 다 올라가면 사진 조각으로 바뀐다. 본문에는 들어가지 않는다 */
  | { k: string; t: 'pending'; preview?: string }
  /** 소제목 (한 줄) */
  | { k: string; t: 'h'; v: string }
  /** 인용 (여러 줄) */
  | { k: string; t: 'q'; v: string }
  /** 구분선 */
  | { k: string; t: 'hr' };

export type TextSeg = Extract<Seg, { t: 'text' }>;
/** 글자를 쓰는 덩이 (소제목·인용) */
export type WordSeg = Extract<Seg, { t: 'h' | 'q' }>;
export const isWords = (s?: Seg): s is WordSeg => s?.t === 'h' || s?.t === 'q';

/** 쓰는 자리: 몇 번째 조각(글·소제목·인용)의 몇 번째 글자 */
export interface Caret {
  i: number;
  pos: number;
}

let n = 0;
export const segKey = () => `s${(n = (n + 1) % 1e9)}`;
const text = (v = ''): TextSeg => ({ k: segKey(), t: 'text', v });

/** 본문 → 조각 */
export function toSegs(body: string): Seg[] {
  const out: Seg[] = [];
  let buf: string[] = [];
  /** 이어지는 인용 줄을 한 덩이로 */
  let quote: Extract<Seg, { t: 'q' }> | null = null;
  const flush = () => {
    out.push(text(tidy(buf.join('\n'))));
    buf = [];
  };
  const block = (s: Seg) => {
    flush();
    out.push(s);
  };
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const q = line.match(QUOTE_LINE);
    if (q) {
      if (quote) quote.v += `\n${q[1]}`;
      else block((quote = { k: segKey(), t: 'q', v: q[1] }));
      continue;
    }
    quote = null;
    const m = line.match(PHOTO_LINE);
    const h = line.match(HEADING_LINE);
    if (m) block({ k: segKey(), t: 'photo', id: m[1], line });
    else if (h) block({ k: segKey(), t: 'h', v: h[1] });
    else if (RULE_LINE.test(line)) block({ k: segKey(), t: 'hr' });
    else buf.push(raw);
  }
  flush();
  return out;
}

/** 글 조각의 앞뒤 빈 줄은 조각 경계(=문단 나눔)가 대신한다 */
const tidy = (v: string) => v.replace(/^(?:[ \t]*\n)+/, '').trimEnd();
const oneLine = (v: string) => v.replace(/\s*\n\s*/g, ' ').trim();

/** 조각 → 본문 (올리는 중인 사진, 비어 있는 소제목·인용은 빼고) */
export function fromSegs(segs: Seg[]): string {
  const parts: string[] = [];
  for (const s of segs) {
    if (s.t === 'photo') parts.push(s.line);
    else if (s.t === 'hr') parts.push('---');
    else if (s.t === 'h') {
      const v = oneLine(s.v);
      if (v) parts.push(`## ${v}`);
    } else if (s.t === 'q') {
      const v = s.v.replace(/^\s*\n/, '').trimEnd();
      if (v.trim()) parts.push(v.split('\n').map((l) => (l.trim() ? `> ${l.trimEnd()}` : '>')).join('\n'));
    } else if (s.t === 'text') {
      const v = tidy(s.v);
      if (v) parts.push(v);
    }
  }
  return parts.join('\n\n');
}

/** 쓰는 자리에 덩이들(사진·구분선)을 끼운다. 글은 그 자리에서 둘로 나뉘고, 쓰는 자리는 마지막 덩이 바로 뒤 글 조각 맨 앞으로 */
export function insertAt(segs: Seg[], caret: Caret | null, add: Seg[]): { segs: Seg[]; caret: Caret } {
  const c = fixCaret(segs, caret);
  const cur = segs[c.i] as TextSeg;
  const before = cur.v.slice(0, c.pos).trimEnd();
  const after = cur.v.slice(c.pos).replace(/^[ \t]*\n+/, '');
  const mid: Seg[] = [];
  add.forEach((a, j) => {
    if (j) mid.push(text());
    mid.push(a);
  });
  const next = [...segs.slice(0, c.i), { ...cur, v: before }, ...mid, text(after), ...segs.slice(c.i + 1)];
  return { segs: next, caret: { i: c.i + mid.length + 1, pos: 0 } };
}

/** 덩이를 뺀다: 앞뒤 글 조각을 한 문단 띄워 잇고, 쓰는 자리는 이은 곳으로 */
export function removeAt(segs: Seg[], k: string): { segs: Seg[]; caret: Caret | null } {
  const i = segs.findIndex((s) => s.k === k);
  if (i < 0) return { segs, caret: null };
  const prev = segs[i - 1];
  const next = segs[i + 1];
  if (prev?.t !== 'text' || next?.t !== 'text') return { segs: segs.filter((s) => s.k !== k), caret: null };
  const a = tidy(prev.v);
  const b = next.v.replace(/^(?:[ \t]*\n)+/, '');
  const joint = a && b ? '\n\n' : '';
  return { segs: [...segs.slice(0, i - 1), { ...prev, v: a + joint + b }, ...segs.slice(i + 2)], caret: { i: i - 1, pos: a.length + joint.length } };
}

/** 올리는 중이던 조각을 사진으로 바꾸거나(성공) 빼거나(실패) */
export function settle(segs: Seg[], k: string, photo: { id: string; line: string } | null): Seg[] {
  if (photo) return segs.map((s) => (s.k === k ? { k, t: 'photo', ...photo } : s));
  return removeAt(segs, k).segs;
}

/** 쓰는 자리가 글 조각이 아니면: 소제목·인용 안이면 그 바로 뒤 글 조각 맨 앞, 없으면 맨 끝 글 조각의 끝 */
export function fixCaret(segs: Seg[], caret: Caret | null): Caret {
  const s = caret ? segs[caret.i] : undefined;
  if (caret && s?.t === 'text') return { i: caret.i, pos: Math.max(0, Math.min(caret.pos, s.v.length)) };
  if (caret && s && segs[caret.i + 1]?.t === 'text') return { i: caret.i + 1, pos: 0 };
  const last = segs.length - 1;
  const ls = segs[last];
  return { i: last, pos: ls?.t === 'text' ? ls.v.length : 0 };
}

/** 쓰는 자리의 글을 소제목(그 줄)이나 인용(그 문단, 빈 줄이면 그 줄)으로. 쓰는 자리는 새 덩이 안, 같은 글자 앞 */
export function toWords(segs: Seg[], caret: Caret | null, kind: 'h' | 'q'): { segs: Seg[]; caret: Caret } {
  const c = fixCaret(segs, caret);
  const cur = segs[c.i] as TextSeg;
  const v = cur.v;
  let start = v.lastIndexOf('\n', c.pos - 1) + 1;
  let end = v.indexOf('\n', c.pos);
  if (end < 0) end = v.length;
  if (kind === 'q' && v.slice(start, end).trim()) {
    // 문단: 빈 줄과 빈 줄 사이
    const gap = /\n[ \t]*\n/g;
    const head = v.slice(0, c.pos);
    start = 0;
    for (let m = gap.exec(head); m; m = gap.exec(head)) start = m.index + m[0].length;
    const rest = v.slice(c.pos).search(/\n[ \t]*\n/);
    end = rest < 0 ? v.length : c.pos + rest;
  }
  const raw = v.slice(start, end);
  const words = kind === 'h' ? oneLine(raw) : raw.replace(/^\n+|\n+$/g, '');
  const lead = raw.length - raw.trimStart().length;
  const pos = Math.max(0, Math.min(words.length, c.pos - start - (kind === 'h' ? lead : 0)));
  const block: WordSeg = { k: segKey(), t: kind, v: words };
  const next = [...segs.slice(0, c.i), { ...cur, v: v.slice(0, start).trimEnd() }, block, text(v.slice(end).replace(/^[ \t]*\n+/, '')), ...segs.slice(c.i + 1)];
  return { segs: next, caret: { i: c.i + 1, pos } };
}

/** 소제목·인용을 보통 글로 되돌린다: 앞뒤 글 조각과 문단으로 잇고, 쓰는 자리는 되돌린 글의 같은 글자 */
export function toText(segs: Seg[], k: string, pos = 0): { segs: Seg[]; caret: Caret } {
  const i = segs.findIndex((s) => s.k === k);
  const s = segs[i];
  const prev = segs[i - 1];
  const next = segs[i + 1];
  if (!isWords(s) || prev?.t !== 'text' || next?.t !== 'text') return { segs, caret: fixCaret(segs, null) };
  const a = tidy(prev.v);
  const mid = s.v.trimEnd();
  const b = next.v.replace(/^(?:[ \t]*\n)+/, '');
  const j1 = a && (mid || b) ? '\n\n' : '';
  const j2 = mid && b ? '\n\n' : '';
  return { segs: [...segs.slice(0, i - 1), { ...prev, v: a + j1 + mid + j2 + b }, ...segs.slice(i + 2)], caret: { i: i - 1, pos: a.length + j1.length + Math.min(pos, mid.length) } };
}

/** 소제목·인용에서 빠져나와 그 아래에 새 문단을 쓴다 (아래 글이 있으면 한 문단 띄워 앞에) */
export function exitWords(segs: Seg[], k: string): { segs: Seg[]; caret: Caret } {
  const i = segs.findIndex((s) => s.k === k);
  const next = segs[i + 1];
  if (i < 0 || next?.t !== 'text') return { segs, caret: fixCaret(segs, null) };
  const v = next.v.replace(/^(?:[ \t]*\n)+/, '');
  return { segs: segs.map((s, j) => (j === i + 1 ? { ...next, v: v ? `\n\n${v}` : '' } : s)), caret: { i: i + 1, pos: 0 } };
}

/** 쓰는 화면에서 그릴 차례: 사이 글 조각이 비어 있는 사진(올리는 중 포함) 둘 이상은 한 줄 슬라이드로 묶는다.
 *  읽는 글(groupPhotos)과 같은 규칙: 저장하면 빈 글 조각은 빠지고 사진 줄이 붙어서 읽을 때도 한 줄로 묶인다.
 *  묶음 사이의 빈 글 조각은 그리지 않는다 */
export type SegItem = { t: 'one'; s: Seg; i: number } | { t: 'run'; list: { s: Extract<Seg, { t: 'photo' | 'pending' }>; i: number }[] };
export function segRuns(segs: Seg[]): SegItem[] {
  const out: SegItem[] = [];
  const pic = (s?: Seg): s is Extract<Seg, { t: 'photo' | 'pending' }> => s?.t === 'photo' || s?.t === 'pending';
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (!pic(s)) {
      out.push({ t: 'one', s, i });
      continue;
    }
    const list = [{ s, i }];
    while (segs[i + 1]?.t === 'text' && !(segs[i + 1] as TextSeg).v.trim() && pic(segs[i + 2])) {
      list.push({ s: segs[i + 2] as Extract<Seg, { t: 'photo' | 'pending' }>, i: i + 2 });
      i += 2;
    }
    out.push(list.length > 1 ? { t: 'run', list } : { t: 'one', s, i: list[0].i });
  }
  return out;
}
