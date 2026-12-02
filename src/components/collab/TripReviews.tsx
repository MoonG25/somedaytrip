'use client';
// 여행기: 같이 간 사람이 각자 한 편씩 쓴다. 사진첩 사진을 글 사이에 넣고, 다른 블로그·커뮤니티로 내보낸다.
// 본문은 글자 그대로 저장한다: 빈 줄 = 문단, "## " = 소제목, [[사진:id]] 한 줄 = 사진 (src/lib/review-export.ts)
// 쓰는 중인 글은 이 브라우저에 계속 보관한다 (저장 전에 창을 닫아도 남게)
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Photo, Plan, Review } from '@/lib/types';
import { makeZip, parseBody, photoFileName, photoLine, photosInOrder, safeName, toHtmlFile, toHtmlFragment, toMarkdown, toPlainText, type Block, type ExportDoc } from '@/lib/review-export';
import { fmtDot } from '@/blog/util.js';
import { toast } from './util';
import { myName } from './MetaPanel';

const draftKey = (id: string) => `sdt:review-draft:${id}`;
/** 글 속 사진 줄에 붙일 이름: 장소, 없으면 찍은 날짜·시각 */
const photoLabel = (p: Photo) =>
  p.place ||
  (p.takenAt ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(p.takenAt) : '');
const readDraft = (id: string): { title: string; body: string } | null => {
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(id)) || 'null');
    return v && typeof v.body === 'string' ? v : null;
  } catch {
    return null;
  }
};
const day = (ms: number) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms).replace(/\.\s?/g, '.').replace(/\.$/, '');

export default function TripReviews({ plan, owner, initial, photos: initialPhotos }: { plan: Plan; owner: boolean; initial: Review[]; photos: Photo[] }) {
  const [reviews, setReviews] = useState<Review[]>(initial);
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  const [editing, setEditing] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const mineReview = reviews.find((r) => r.mine);

  // 사진첩에 새로 올린 사진도 고를 수 있게
  const refreshPhotos = async () => {
    const r = await fetch(`/api/p/${plan.id}/photos`).catch(() => null);
    if (r?.ok) setPhotos((await r.json()).photos || []);
  };

  return (
    <section className="container trip-reviews" id="review" aria-label="여행기">
      <header className="sec-head">
        <div>
          <p className="eyebrow">여행기 · {reviews.length}편</p>
          <h2>
            Trip <em>notes</em>
          </h2>
        </div>
        {!editing ? (
          <button
            type="button"
            className="btn btn--sm btn--solid"
            onClick={() => {
              setEditing(true);
              void refreshPhotos();
            }}
          >
            {mineReview ? '내 여행기 고치기' : '✍️ 여행기 쓰기'}
          </button>
        ) : null}
      </header>

      {editing ? (
        <Editor
          plan={plan}
          owner={owner}
          photos={photos}
          initial={mineReview}
          onClose={() => setEditing(false)}
          onSaved={(r) => {
            setReviews((cur) => [r, ...cur.filter((x) => x.id !== r.id)]);
            setEditing(false);
            setReading(r.id);
          }}
        />
      ) : null}

      {!reviews.length && !editing ? (
        <p className="rv-empty">
          <b>여행은 어땠나요?</b> 사진첩 사진을 글 사이에 넣어 한 편 써 두면, 블로그나 커뮤니티로 그대로 옮길 수 있어요.
        </p>
      ) : null}

      <ul className="rv-list" role="list">
        {reviews.map((r) => {
          const open = reading === r.id;
          return (
            <li key={r.id} className={`rv-card${open ? ' is-open' : ''}`}>
              <button type="button" className="rv-head" aria-expanded={open} onClick={() => setReading(open ? null : r.id)}>
                <span className="rv-title">{r.title || '제목 없는 여행기'}</span>
                <span className="rv-by faint">
                  {r.authorName}
                  {r.mine ? ' (나)' : ''} · {day(r.updatedAt)}
                </span>
                {!open ? <span className="rv-excerpt">{excerpt(r.body)}</span> : null}
              </button>
              {open ? (
                <>
                  <Article blocks={parseBody(r.body)} photos={photos} />
                  <div className="rv-acts">
                    {r.mine ? (
                      <>
                        <button type="button" className="btn btn--sm btn--solid" onClick={() => setExporting(exporting === r.id ? null : r.id)} aria-expanded={exporting === r.id}>
                          ⇪ 내보내기
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => {
                            setEditing(true);
                            void refreshPhotos();
                            scrollTo({ top: (document.getElementById('review')?.offsetTop ?? 0) - 80, behavior: 'smooth' });
                          }}
                        >
                          고치기
                        </button>
                      </>
                    ) : null}
                    {r.mine || owner ? (
                      <button
                        type="button"
                        className="link-u faint"
                        onClick={async () => {
                          if (!confirm(`'${r.title || '여행기'}'를 지울까요? 되돌릴 수 없어요.`)) return;
                          const res = await fetch(`/api/p/${plan.id}/reviews?rid=${encodeURIComponent(r.id)}`, { method: 'DELETE' });
                          if (!res.ok) return toast((await res.json().catch(() => ({}))).error || '지우지 못했어요', '!');
                          setReviews((cur) => cur.filter((x) => x.id !== r.id));
                          toast('여행기를 지웠어요');
                        }}
                      >
                        지우기
                      </button>
                    ) : null}
                  </div>
                  {exporting === r.id ? <ExportPanel plan={plan} review={r} photos={photos} /> : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const excerpt = (body: string) => {
  const t = parseBody(body)
    .filter((b) => b.t !== 'photo')
    .map((b) => (b as { text: string }).text)
    .join(' ')
    .replace(/\s+/g, ' ');
  return t.length > 140 ? `${t.slice(0, 140)}…` : t;
};

/** 읽기·미리 보기: 문단 · 소제목 · 사진 (사진첩에서 지운 사진은 건너뛴다) */
function Article({ blocks, photos }: { blocks: Block[]; photos: Photo[] }) {
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  return (
    <div className="rv-article">
      {blocks.map((b, i) => {
        if (b.t === 'h') return <h3 key={i}>{b.text}</h3>;
        if (b.t === 'p') return <p key={i}>{b.text}</p>;
        const p = byId.get(b.id);
        if (!p) return null;
        const cap = [p.caption, p.place].filter(Boolean).join(' · ');
        return (
          <figure key={i}>
            <img src={p.src} alt={cap || ''} loading="lazy" width={p.w} height={p.h} />
            {cap ? <figcaption>{cap}</figcaption> : null}
          </figure>
        );
      })}
    </div>
  );
}

function Editor({ plan, owner, photos, initial, onClose, onSaved }: { plan: Plan; owner: boolean; photos: Photo[]; initial?: Review; onClose: () => void; onSaved: (r: Review) => void }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [name, setName] = useState('');
  const [needName, setNeedName] = useState(false);
  const [picking, setPicking] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const loaded = useRef(false);

  // 쓰던 글 되살리기 (저장한 글과 다를 때만)
  useEffect(() => {
    const d = readDraft(plan.id);
    if (d && (d.body !== (initial?.body ?? '') || d.title !== (initial?.title ?? ''))) {
      setTitle(d.title);
      setBody(d.body);
      toast('쓰던 글을 불러왔어요');
    }
    setNeedName(!owner && !myName());
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(draftKey(plan.id), JSON.stringify({ title, body }));
    } catch {}
  }, [title, body, plan.id]);

  /** 커서 자리에 한 줄 끼우기 (앞뒤로 빈 줄을 맞춰 문단이 나뉘게) */
  const insertLine = (line: string) => {
    const el = area.current;
    const at = el ? el.selectionStart : body.length;
    const before = body.slice(0, at);
    const after = body.slice(at);
    const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const post = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    const next = `${before}${pre}${line}${post}${after}`;
    setBody(next);
    requestAnimationFrame(() => {
      if (!el) return;
      const pos = before.length + pre.length + line.length + post.length;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const used = useMemo(() => new Set(parseBody(body).flatMap((b) => (b.t === 'photo' ? [b.id] : []))), [body]);

  const save = async () => {
    if (!title.trim() && !body.trim()) return toast('제목이나 본문을 적어 주세요', '!');
    const who = owner ? plan.ownerName : name.trim() || myName();
    if (!owner && !who) return toast('이름을 적어 주세요', '!');
    setBusy(true);
    try {
      if (!owner && name.trim()) localStorage.setItem('sdt:name', name.trim());
    } catch {}
    const r = await fetch(`/api/p/${plan.id}/reviews`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, body, authorName: who }) }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) return toast(d?.error || '저장하지 못했어요. 쓰던 글은 이 브라우저에 남아 있어요', '!');
    try {
      localStorage.removeItem(draftKey(plan.id));
    } catch {}
    toast('여행기를 저장했어요');
    onSaved(d.review);
  };

  return (
    <div className="rv-editor">
      {needName ? (
        <label className="lbl">
          <span>내 이름</span>
          <input className="inp" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="예: 민지" />
        </label>
      ) : null}
      <input className="inp rv-title-in" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="제목 (예: 비 오는 도쿄 3박 4일)" aria-label="제목" />
      <div className="rv-tools" role="toolbar" aria-label="여행기 쓰기 도구">
        <button type="button" className="chip" aria-pressed={picking} onClick={() => setPicking(!picking)} disabled={preview}>
          📷 사진 넣기
        </button>
        <button type="button" className="chip" onClick={() => insertLine('## ')} disabled={preview}>
          소제목
        </button>
        <button type="button" className="chip" aria-pressed={preview} onClick={() => setPreview(!preview)}>
          미리 보기
        </button>
        <span className="rv-count faint">{body.length.toLocaleString()}자</span>
      </div>
      {picking && !preview ? (
        <div className="rv-picker">
          {photos.length ? (
            <>
              <p className="faint">누르면 글의 커서 자리에 들어가요. 넣은 사진에는 ✓</p>
              <ul role="list">
                {photos.map((p) => (
                  <li key={p.id}>
                    <button type="button" className={used.has(p.id) ? 'is-used' : ''} onClick={() => insertLine(photoLine(p.id, photoLabel(p)))} aria-label={`${p.place || '사진'} 넣기${used.has(p.id) ? ' (넣음)' : ''}`}>
                      <img src={p.thumb} alt="" loading="lazy" />
                      {used.has(p.id) ? <i aria-hidden="true">✓</i> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="faint">
              사진첩에 사진이 아직 없어요. <a href="#album">사진첩에서 먼저 올려 주세요 ↑</a>
            </p>
          )}
        </div>
      ) : null}
      {preview ? (
        <div className="rv-preview">
          <h3 className="rv-preview-title">{title || '제목 없는 여행기'}</h3>
          <Article blocks={parseBody(body)} photos={photos} />
        </div>
      ) : (
        <textarea
          ref={area}
          className="textarea rv-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={'여행 이야기를 자유롭게 적어 주세요.\n\n빈 줄로 문단을 나누고, 사진은 "사진 넣기"로 글 사이에 넣어요.'}
          aria-label="본문"
          maxLength={30000}
        />
      )}
      <div className="rv-foot">
        <button type="button" className="btn btn--solid" onClick={save} disabled={busy}>
          {busy ? '저장하는 중…' : '저장'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          닫기
        </button>
        <small className="faint">저장 전 글은 이 브라우저에 보관돼요</small>
      </div>
    </div>
  );
}

/** 내보내기: 사진과 글 ZIP(사진은 파일로 올려야 어디서나 보인다) · 서식째 글 복사 · 글자만 복사
 *  복사하는 글에는 사진 대신 [사진 01] 자리 표시: 같은 번호의 photo-01.jpg를 그 자리에 올린다 */
function ExportPanel({ plan, review, photos }: { plan: Plan; review: Review; photos: Photo[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const abs = (u: string) => new URL(u, location.origin).href;
  const photoCount = (d: ExportDoc) => photosInOrder(d.blocks, d.photos).list.length;
  const doc = (): ExportDoc => ({
    title: review.title || '여행기',
    byline: [plan.title, plan.target ? fmtDot(plan.target) : '', review.authorName].filter(Boolean).join(' · '),
    blocks: parseBody(review.body),
    photos: photos.map((p) => ({ id: p.id, src: p.src, caption: p.caption, place: p.place })),
  });
  const n = photosInOrder(parseBody(review.body), photos).list.length;

  const copyRich = async () => {
    const d = doc();
    const html = toHtmlFragment(d);
    const text = toPlainText(d);
    try {
      if (typeof ClipboardItem === 'undefined') throw new Error('no ClipboardItem');
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      toast(photoCount(d) ? '글을 복사했어요. [사진 01] 자리에 같은 번호 사진을 올리세요' : '글을 복사했어요');
    } catch {
      await navigator.clipboard.writeText(text).catch(() => {});
      toast('이 브라우저는 서식 복사를 못 해서 글자만 복사했어요', '!');
    }
  };
  const copyText = async () => {
    await navigator.clipboard.writeText(toPlainText(doc())).then(
      () => toast('글자만 복사했어요. 사진 자리는 [사진 01]처럼 적혀 있어요'),
      () => toast('복사하지 못했어요', '!')
    );
  };
  const download = async () => {
    setBusy('zip');
    try {
      const d = doc();
      const { list } = photosInOrder(d.blocks, d.photos);
      const files: { name: string; data: Uint8Array }[] = [];
      for (const p of list) files.push({ name: photoFileName(p.n), data: await asJpeg(abs(p.src)) });
      const enc = new TextEncoder();
      files.push(
        { name: '여행기.txt', data: enc.encode(toPlainText(d)) },
        { name: '여행기.html', data: enc.encode(toHtmlFile(d)) },
        { name: '여행기.md', data: enc.encode(toMarkdown(d, (p) => photoFileName(p.n))) }
      );
      const blob = new Blob([makeZip(files) as BlobPart], { type: 'application/zip' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${safeName(d.title)}.zip`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      toast(`사진 ${list.length}장과 글을 내려받았어요`);
    } catch {
      toast('내려받지 못했어요. 잠시 뒤에 다시 해 주세요', '!');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rv-export" role="group" aria-label="여행기 내보내기">
      <button type="button" className="rv-ex is-main" onClick={download} disabled={!!busy}>
        <b>{busy === 'zip' ? '묶는 중…' : `사진 ${n}장 + 글 내려받기 (ZIP)`}</b>
        <span>photo-01.jpg처럼 글에 나오는 차례대로 번호가 붙은 사진과, 글 파일(텍스트·HTML·마크다운)</span>
      </button>
      <button type="button" className="rv-ex" onClick={copyRich}>
        <b>글 복사 (서식째)</b>
        <span>제목·소제목·문단을 그대로. 사진 자리는 [사진 01]</span>
      </button>
      <button type="button" className="rv-ex" onClick={copyText}>
        <b>글자만 복사</b>
        <span>서식 없이 글자만. 사진 자리는 [사진 01]</span>
      </button>
      <p className="rv-ex-how">
        <b>옮기는 법</b> 글을 붙여 넣고, [사진 01] 자리마다 같은 번호의 사진 파일을 올려요. 네이버 블로그·카페는 붙여 넣은 사진이 안 보일 수 있어 사진은 파일로 올려야 해요. 티스토리는 한 번에 10장씩, Velog는 한 장씩 올라가요.
      </p>
    </div>
  );
}

/** 사진을 JPEG 파일로 (WebP는 JPEG로 바꾼다: 올리기에서 WebP를 받지 않는 곳이 있다) */
async function asJpeg(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`photo ${r.status}`);
  const blob = await r.blob();
  const head = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return new Uint8Array(await blob.arrayBuffer());
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  bmp.close();
  const out = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.92));
  return new Uint8Array(await out.arrayBuffer());
}
