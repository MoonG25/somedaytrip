// 여행기 본문 읽기와 내보내기 (브라우저·테스트 모두에서 쓰는 순수 함수)
// 본문 규칙: 빈 줄로 문단을 나눈다 · "## "로 시작하는 줄은 소제목 · [[사진:id]] 한 줄은 사진첩 사진
//   (쓰는 사람이 알아보게 [[사진:id 센소지]]처럼 id 뒤에 이름을 붙여도 된다. 읽을 때는 id만 쓴다)
// 내보내기: 글자(사진 자리는 [사진 01]) · HTML(서식째 붙여넣기, 파일) · 마크다운 · ZIP(사진 파일 + 글 파일)
// 2026-12-02 조사: 네이버 블로그·카페는 붙여 넣은 사진이 "미노출될 수 있다"며 사진은 파일로 올리라고 안내하고,
// 사진 파일 이름은 영문·숫자를 권한다. 그래서 사진은 ZIP 안 JPEG 파일(photo-01.jpg)로 주고,
// 복사하는 글에는 사진 대신 [사진 01] 자리 표시를 둔다. 남의 블로그가 우리 저장소 사진 주소를 직접 걸지 않게 한다(무료 전송량).

import { decodeEdit, encodeEdit, type PhotoEdit } from './photo-edit';

/** 사진 블록의 edit: 그 자리에서 다듬은 값 (돌리기·자르기·색, src/lib/photo-edit.ts) */
export type Block = { t: 'p'; text: string } | { t: 'h'; text: string } | { t: 'photo'; id: string; edit?: PhotoEdit };

export const PHOTO_LINE = /^\[\[사진:([A-Za-z0-9_-]{1,40})(?:\s([^\]\n]*))?\]\]$/;
const cleanLabel = (s: string) => s.replace(/[[\]\n|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);
/** 사진 줄: [[사진:id 이름 |편집값]] (이름·편집값은 없어도 된다) */
export const photoLine = (id: string, label = '', edit?: PhotoEdit | null) => {
  const l = cleanLabel(label);
  const e = edit ? encodeEdit(edit) : '';
  return `[[사진:${id}${l ? ` ${l}` : ''}${e ? ` |${e}` : ''}]]`;
};
/** 사진 줄 읽기: 줄 끝의 " |r=90;…"만 편집값으로 (이름에 |가 섞인 옛 줄도 깨지지 않게) */
export function parsePhotoLine(line: string): { id: string; label: string; edit: PhotoEdit | null } | null {
  const m = line.trim().match(PHOTO_LINE);
  if (!m) return null;
  const rest = m[2] ?? '';
  const em = rest.match(/(?:^|\s)\|([a-z]=[^|]*)$/);
  return { id: m[1], label: (em ? rest.slice(0, em.index) : rest).trim(), edit: em ? decodeEdit(em[1]) : null };
}
/** 같은 사진·같은 편집이면 같은 사진으로 센다 */
const photoKey = (b: { id: string; edit?: PhotoEdit | null }) => `${b.id}|${b.edit ? encodeEdit(b.edit) : ''}`;

export function parseBody(body: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    const text = para.join('\n').trim();
    if (text) out.push({ t: 'p', text });
    para = [];
  };
  for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const ph = parsePhotoLine(line);
    if (ph) {
      flush();
      out.push(ph.edit ? { t: 'photo', id: ph.id, edit: ph.edit } : { t: 'photo', id: ph.id });
    } else if (/^##\s+\S/.test(line)) {
      flush();
      out.push({ t: 'h', text: line.replace(/^##\s+/, '') });
    } else if (!line) flush();
    else para.push(raw.trimEnd());
  }
  flush();
  return out;
}

export interface ExportPhoto {
  id: string;
  src: string;
  caption?: string;
  place?: string;
}

/** 글에 넣은 사진을 나온 차례대로 (같은 사진을 같은 모양으로 두 번 넣으면 번호는 하나, 다르게 다듬었으면 따로), 사진첩에 없는 것은 뺀다 */
export function photosInOrder(blocks: Block[], photos: ExportPhoto[]) {
  const byId = new Map(photos.map((p) => [p.id, p]));
  const seen = new Map<string, number>();
  const list: (ExportPhoto & { n: number; edit?: PhotoEdit })[] = [];
  for (const b of blocks) {
    if (b.t !== 'photo' || seen.has(photoKey(b)) || !byId.has(b.id)) continue;
    seen.set(photoKey(b), list.length + 1);
    list.push({ ...byId.get(b.id)!, n: list.length + 1, ...(b.edit ? { edit: b.edit } : {}) });
  }
  return { list, numberOf: (b: { id: string; edit?: PhotoEdit | null }) => seen.get(photoKey(b)) ?? 0 };
}

export const pad2 = (n: number) => String(n).padStart(2, '0');
export const photoFileName = (n: number) => `photo-${pad2(n)}.jpg`;
const capOf = (p?: ExportPhoto) => (p ? [p.caption, p.place].filter(Boolean).join(' · ') : '');

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface ExportDoc {
  title: string;
  /** 제목 아래 한 줄 (여행 이름 · 날짜 · 쓴 사람) */
  byline?: string;
  blocks: Block[];
  photos: ExportPhoto[];
}

/** 글자만: 사진 자리는 [사진 01] (ZIP의 사진-01.jpg와 같은 번호) */
export function toPlainText(d: ExportDoc) {
  const { numberOf } = photosInOrder(d.blocks, d.photos);
  const parts = [d.title, d.byline || ''].filter(Boolean);
  for (const b of d.blocks) {
    if (b.t === 'photo') {
      const n = numberOf(b);
      if (n) parts.push(`[사진 ${pad2(n)}]`);
    } else if (b.t === 'h') parts.push(`■ ${b.text}`);
    else parts.push(b.text);
  }
  return parts.join('\n\n') + '\n';
}

/** HTML 조각. src가 있으면 사진(HTML 파일: ZIP 안 파일 이름), 없으면 사진 자리에 [사진 01] (서식째 복사) */
export function toHtmlFragment(d: ExportDoc, src?: (p: ExportPhoto & { n: number }) => string) {
  const { list, numberOf } = photosInOrder(d.blocks, d.photos);
  const out = [`<h1>${escHtml(d.title)}</h1>`];
  if (d.byline) out.push(`<p><small>${escHtml(d.byline)}</small></p>`);
  for (const b of d.blocks) {
    if (b.t === 'h') out.push(`<h2>${escHtml(b.text)}</h2>`);
    else if (b.t === 'p') out.push(`<p>${escHtml(b.text).replace(/\n/g, '<br>')}</p>`);
    else {
      const p = list[numberOf(b) - 1];
      if (!p) continue;
      const cap = capOf(p);
      if (!src) {
        out.push(`<p><b>[사진 ${pad2(p.n)}]</b>${cap ? ` ${escHtml(cap)}` : ''}</p>`);
        continue;
      }
      out.push(`<figure><img src="${escHtml(src(p))}" alt="${escHtml(cap || `사진 ${pad2(p.n)}`)}">${cap ? `<figcaption>${escHtml(cap)}</figcaption>` : ''}</figure>`);
    }
  }
  return out.join('\n');
}

/** 혼자 열리는 HTML 파일 (ZIP 안 사진 파일을 가리킨다) */
export function toHtmlFile(d: ExportDoc) {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(d.title)}</title>
<style>body{max-width:720px;margin:40px auto;padding:0 16px;font:17px/1.75 -apple-system,'Apple SD Gothic Neo','Pretendard',sans-serif;color:#222}img{max-width:100%;height:auto;border-radius:8px}figure{margin:28px 0}figcaption{font-size:14px;color:#777;margin-top:6px}h1{line-height:1.3}</style>
</head>
<body>
${toHtmlFragment(d, (p) => photoFileName(p.n))}
</body>
</html>
`;
}

/** 마크다운 (src는 사진 주소) */
export function toMarkdown(d: ExportDoc, src: (p: ExportPhoto & { n: number }) => string) {
  const { list, numberOf } = photosInOrder(d.blocks, d.photos);
  const parts = [`# ${d.title}`];
  if (d.byline) parts.push(`_${d.byline}_`);
  for (const b of d.blocks) {
    if (b.t === 'h') parts.push(`## ${b.text}`);
    else if (b.t === 'p') parts.push(b.text.replace(/\n/g, '  \n'));
    else {
      const p = list[numberOf(b) - 1];
      if (p) parts.push(`![${capOf(p) || `사진 ${pad2(p.n)}`}](${src(p)})`);
    }
  }
  return parts.join('\n\n') + '\n';
}

/* ---------- ZIP (압축 없이 묶기만: 사진은 이미 압축돼 있다) ---------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function makeZip(files: { name: string; data: Uint8Array }[], when = new Date()) {
  const enc = new TextEncoder();
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | Math.floor(when.getSeconds() / 2);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const head = new Uint8Array(30 + name.length);
    const v = new DataView(head.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true); // 이름이 UTF-8 (한글 파일 이름)
    v.setUint16(8, 0, true); // 압축 없음
    v.setUint16(10, time, true);
    v.setUint16(12, date, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, f.data.length, true);
    v.setUint32(22, f.data.length, true);
    v.setUint16(26, name.length, true);
    head.set(name, 30);
    chunks.push(head, f.data);

    const c = new Uint8Array(46 + name.length);
    const w = new DataView(c.buffer);
    w.setUint32(0, 0x02014b50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(8, 0x0800, true);
    w.setUint16(10, 0, true);
    w.setUint16(12, time, true);
    w.setUint16(14, date, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, f.data.length, true);
    w.setUint32(24, f.data.length, true);
    w.setUint16(28, name.length, true);
    w.setUint32(42, offset, true);
    c.set(name, 46);
    central.push(c);
    offset += head.length + f.data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true);
  e.setUint32(16, offset, true);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0;
  for (const c of all) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** 파일 이름에 못 쓰는 글자 빼기 */
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').trim().slice(0, 60) || '여행기';
