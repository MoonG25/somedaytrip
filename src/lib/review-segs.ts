// 여행기 쓰기 화면의 조각: 본문 글자를 [글, 사진, 글, 사진, …, 글]로 나눠 사진을 글 사이에 그림으로 보여 준다.
// 저장하는 본문 규칙은 그대로다 (review-export.ts): 빈 줄 = 문단, "## " = 소제목, [[사진:id 이름]] 한 줄 = 사진.
// 글 조각과 사진 조각은 늘 번갈아 온다 (사진 둘이 붙어 있어도 사이에 빈 글 조각이 있어 그 자리에 쓸 수 있다).
import { PHOTO_LINE } from './review-export';

export type Seg =
  | { k: string; t: 'text'; v: string }
  | { k: string; t: 'photo'; id: string; line: string }
  /** 올리는 중인 사진: 다 올라가면 사진 조각으로 바뀐다. 본문에는 들어가지 않는다 */
  | { k: string; t: 'pending'; preview?: string };

/** 쓰는 자리: 몇 번째 조각(글)의 몇 번째 글자 */
export interface Caret {
  i: number;
  pos: number;
}

let n = 0;
export const segKey = () => `s${(n = (n + 1) % 1e9)}`;
const text = (v = ''): Seg => ({ k: segKey(), t: 'text', v });

/** 본문 → 조각 */
export function toSegs(body: string): Seg[] {
  const out: Seg[] = [];
  let buf: string[] = [];
  const flush = () => {
    out.push(text(tidy(buf.join('\n'))));
    buf = [];
  };
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const m = raw.trim().match(PHOTO_LINE);
    if (!m) {
      buf.push(raw);
      continue;
    }
    flush();
    out.push({ k: segKey(), t: 'photo', id: m[1], line: raw.trim() });
  }
  flush();
  return out;
}

/** 글 조각의 앞뒤 빈 줄은 조각 경계(=문단 나눔)가 대신한다 */
const tidy = (v: string) => v.replace(/^(?:[ \t]*\n)+/, '').trimEnd();

/** 조각 → 본문 (올리는 중인 사진은 빼고) */
export function fromSegs(segs: Seg[]): string {
  const parts: string[] = [];
  for (const s of segs) {
    if (s.t === 'photo') parts.push(s.line);
    else if (s.t === 'text') {
      const v = tidy(s.v);
      if (v) parts.push(v);
    }
  }
  return parts.join('\n\n');
}

/** 쓰는 자리에 사진 조각들을 끼운다. 글은 그 자리에서 둘로 나뉘고, 쓰는 자리는 마지막 사진 바로 뒤 글 조각 맨 앞으로 */
export function insertAt(segs: Seg[], caret: Caret | null, add: Seg[]): { segs: Seg[]; caret: Caret } {
  const c = fixCaret(segs, caret);
  const cur = segs[c.i] as Extract<Seg, { t: 'text' }>;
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

/** 사진 조각을 뺀다: 앞뒤 글 조각을 한 문단 띄워 잇고, 쓰는 자리는 이은 곳으로 */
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

/** 쓰는 자리가 없거나 글 조각이 아니면 맨 끝 글 조각의 끝으로 */
export function fixCaret(segs: Seg[], caret: Caret | null): Caret {
  const s = caret ? segs[caret.i] : undefined;
  if (caret && s?.t === 'text') return { i: caret.i, pos: Math.max(0, Math.min(caret.pos, s.v.length)) };
  const last = segs.length - 1;
  const ls = segs[last];
  return { i: last, pos: ls?.t === 'text' ? ls.v.length : 0 };
}
