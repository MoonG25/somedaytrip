'use client';
// 여행기: 같이 간 사람이 각자 한 편씩 쓴다. 사진첩 사진을 글 사이에 넣고, 다른 블로그·커뮤니티로 내보낸다.
// 본문은 글자 그대로 저장한다: 빈 줄 = 문단, "## " = 소제목, [[사진:id]] 한 줄 = 사진 (src/lib/review-export.ts)
// 쓰는 화면에서는 사진 줄을 그림으로 보여 준다. 폰·컴퓨터 사진을 그 자리에서 올려 넣을 수도 있다(붙여 넣기·끌어다 놓기도)
// 쓰는 중인 글은 이 브라우저에 계속 보관한다 (저장 전에 창을 닫아도 남게)
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Item, Photo, Plan, Review } from '@/lib/types';
import { makeZip, parseBody, parsePhotoLine, photoFileName, photoLine, photosInOrder, safeName, toHtmlFile, toHtmlFragment, toMarkdown, toPlainText, type Block, type ExportDoc } from '@/lib/review-export';
import { fmtDot } from '@/blog/util.js';
import { fixCaret, fromSegs, insertAt, removeAt, segKey, settle, toSegs, type Seg } from '@/lib/review-segs';
import { toast } from './util';
import { isImageFile, onPhotoChange, sendPhoto, withPhoto } from './photo-upload';
import { myName } from './MetaPanel';
import { bake, type PhotoEdit } from '@/lib/photo-edit';
import EditedImg from './EditedImg';
import PhotoEditor from './PhotoEditor';
import ItinPeek, { hasDated } from './ItinPeek';

const draftKey = (id: string) => `sdt:review-draft:${id}`;
/** 글 속 사진 줄에 붙일 이름: 장소, 없으면 찍은 날짜·시각 */
const photoLabel = (p: Photo) =>
  p.place ||
  (p.takenAt ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(p.takenAt) : '');
/** 이 기기에서 쓰던 글. base: 어느 저장본(updatedAt) 위에서 고치던 글인지 (새 글이면 0) */
type Draft = { title: string; body: string; base?: number };
const readDraft = (id: string): Draft | null => {
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(id)) || 'null');
    return v && typeof v.body === 'string' && typeof v.title === 'string' ? v : null;
  } catch {
    return null;
  }
};
const dropDraft = (id: string) => {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {}
};
/** 되살릴 만한 쓰던 글인지: 비어 있지 않고, 저장한 글과 다르고, 지금 저장본 위에서 고치던 것이어야 한다.
 *  (빈 쓰기 칸을 열었다 닫은 흔적이나, 다른 기기에서 그 뒤에 저장한 글보다 오래된 것으로 저장한 글을 덮지 않게) */
export const draftToRestore = (d: Draft | null, saved?: { title: string; body: string; updatedAt: number }) => {
  if (!d || (!d.title.trim() && !d.body.trim())) return null;
  if (saved && d.title === saved.title && d.body === saved.body) return null;
  if ((d.base ?? 0) !== (saved?.updatedAt ?? 0)) return null;
  return d;
};
const day = (ms: number) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms).replace(/\.\s?/g, '.').replace(/\.$/, '');

export default function TripReviews({ plan, owner, initial, photos: initialPhotos, items = [] }: { plan: Plan; owner: boolean; initial: Review[]; photos: Photo[]; items?: Item[] }) {
  const [reviews, setReviews] = useState<Review[]>(initial);
  // 서버가 새 목록을 주면(기장 인증 직후·30초마다 새로 받기) 따라간다. 안 그러면 다른 기기에서 기장으로 들어와도
  // 자기 글을 못 알아보고, 다른 사람이 새로 쓴 글도 새로 고칠 때까지 안 보인다
  const [given, setGiven] = useState(initial);
  if (given !== initial) {
    setGiven(initial);
    setReviews(initial);
  }
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  const [editing, setEditing] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const mineReview = reviews.find((r) => r.mine);

  // 사진첩에 새로 올린 사진도 고를 수 있게 (다른 사람이 올린 것은 쓰기를 열 때 받아 온다)
  const refreshPhotos = async () => {
    const r = await fetch(`/api/p/${plan.id}/photos`).catch(() => null);
    if (r?.ok) setPhotos((await r.json()).photos || []);
  };
  useEffect(() => onPhotoChange((p) => setPhotos((cur) => withPhoto(cur, p))), []);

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
          items={items}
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
            <EditedImg src={p.src} w={p.w} h={p.h} edit={b.edit} alt={cap} loading="lazy" />
            {cap ? <figcaption>{cap}</figcaption> : null}
          </figure>
        );
      })}
    </div>
  );
}

/** 이 기기에서 쓰는 자리를 바로 잡아 줄지: 마우스(정밀 포인터)면 넣은 뒤 이어 쓰게, 손가락이면 자판이 튀어나와 고르기를 가리지 않게 그대로 */
const finePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
/** 글 조각이 내용만큼 늘어나게: 되는 브라우저는 CSS(field-sizing)로, 아니면 높이를 재서 (재는 동안 화면이 튀지 않게) */
const autoSizing = () => typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
/** 일정을 글 옆 칸에 둘 만큼 넓은 화면인지 (폴드를 펼치면 옆에, 접으면 도구 줄 아래로) */
const SIDE_Q = '(min-width: 760px)';
const useSide = () =>
  useSyncExternalStore(
    (on) => {
      const mq = matchMedia(SIDE_Q);
      mq.addEventListener('change', on);
      return () => mq.removeEventListener('change', on);
    },
    () => matchMedia(SIDE_Q).matches,
    () => false
  );
const ITIN_KEY = 'sdt:rv-itin';
const fit = (el: HTMLTextAreaElement) => {
  const y = scrollY;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
  if (scrollY !== y) scrollTo(0, y);
};

function Editor({ plan, owner, photos, items, initial, onClose, onSaved }: { plan: Plan; owner: boolean; photos: Photo[]; items: Item[]; initial?: Review; onClose: () => void; onSaved: (r: Review) => void }) {
  const [title, setTitle] = useState(initial?.title ?? '');
  // 본문은 [글, 사진, 글 …] 조각으로 쓴다: 사진이 글 사이에 그림으로 보인다 (저장은 글자 그대로, src/lib/review-segs.ts)
  const [segs, setSegs] = useState<Seg[]>(() => toSegs(initial?.body ?? ''));
  const segsRef = useRef(segs);
  const commit = (next: Seg[]) => {
    segsRef.current = next;
    setSegs(next);
  };
  const body = useMemo(() => fromSegs(segs), [segs]);
  const [name, setName] = useState('');
  const [needName, setNeedName] = useState(false);
  const [picking, setPicking] = useState(false);
  // 일정 곁눈질: 위의 일정까지 굴려 올라가지 않고 쓰는 자리에서 본다. 켜고 끈 것은 이 기기에 기억 (처음엔 넓은 화면만 켜 둔다)
  const side = useSide();
  const canItin = useMemo(() => hasDated(plan, items), [plan, items]);
  const [itin, setItin] = useState(() => {
    try {
      const v = localStorage.getItem(ITIN_KEY);
      if (v) return v === '1';
    } catch {}
    return matchMedia(SIDE_Q).matches;
  });
  const showItin = canItin && itin;
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState<{ done: number; total: number } | null>(null);
  /** 편집 창을 연 사진 조각 */
  const [fixing, setFixing] = useState<string | null>(null);
  const loaded = useRef(false);
  const host = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const nameIn = useRef<HTMLInputElement>(null);
  const boxes = useRef(new Map<string, HTMLTextAreaElement>());
  const previews = useRef<string[]>([]);
  /** 쓰는 자리 (어느 글 조각의 몇 번째 글자). 조각 번호는 사진을 넣고 빼면 바뀌어서 조각 이름으로 기억한다 */
  const caret = useRef<{ k: string; pos: number } | null>(null);
  /** 그린 뒤 할 일: 쓰는 자리 옮기기 · 넣은 사진 보여 주기 */
  const then = useRef<{ k: string; pos: number; focus: boolean; reveal?: string } | null>(null);
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);

  // 쓰던 글 되살리기 (저장한 글 위에서 고치던 것만. 비었거나 오래된 것은 버린다)
  useEffect(() => {
    const d = draftToRestore(readDraft(plan.id), initial);
    if (d) {
      setTitle(d.title);
      commit(toSegs(d.body));
      toast('쓰던 글을 불러왔어요');
    } else dropDraft(plan.id);
    setNeedName(!owner && !myName());
    loaded.current = true;
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 고친 것만 남긴다 (열기만 하고 닫으면 흔적이 없다)
  useEffect(() => {
    if (!loaded.current) return;
    const same = title === (initial?.title ?? '') && body === (initial?.body ?? '');
    if (same || (!title.trim() && !body.trim())) return dropDraft(plan.id);
    try {
      localStorage.setItem(draftKey(plan.id), JSON.stringify({ title, body, base: initial?.updatedAt ?? 0 } satisfies Draft));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, body, plan.id]);

  // 글 조각 높이: CSS로 안 되는 브라우저만 직접 잰다 (폭이 바뀌면 다시: 폴드를 펼치고 접을 때)
  useLayoutEffect(() => {
    if (!autoSizing()) boxes.current.forEach(fit);
  }, [segs, preview]);
  useEffect(() => {
    if (autoSizing() || !host.current) return;
    const ro = new ResizeObserver(() => boxes.current.forEach(fit));
    ro.observe(host.current);
    return () => ro.disconnect();
  }, [preview]);

  useEffect(() => {
    const t = then.current;
    if (!t) return;
    then.current = null;
    // 넣은 사진의 윗변이 도구 줄 바로 아래에 오게 (이미 다 보이면 그대로). 열린 고르기 칸이 화면 위를 차지하는 폰에서도 사진이 들어온 게 보이게
    const fig = t.reveal ? host.current?.querySelector(`[data-k="${t.reveal}"]`) : null;
    if (fig) {
      const r = fig.getBoundingClientRect();
      const below = (dock.current?.getBoundingClientRect().bottom ?? 0) + 12;
      if (r.top < below || r.bottom > innerHeight) scrollBy({ top: r.top - below, behavior: 'smooth' });
    }
    const el = boxes.current.get(t.k);
    if (el && t.focus) {
      el.focus({ preventScroll: !!t.reveal });
      el.setSelectionRange(t.pos, t.pos);
    }
  }, [segs]);

  const at = (cur: Seg[]) => {
    const c = caret.current;
    const i = c ? cur.findIndex((s) => s.k === c.k) : -1;
    return i >= 0 ? { i, pos: c!.pos } : null;
  };
  const track = (k: string) => (e: { currentTarget: HTMLTextAreaElement }) => {
    caret.current = { k, pos: e.currentTarget.selectionStart };
  };

  /** 쓰는 자리에 사진(또는 올리는 중인 자리)을 끼운다 */
  const put = (add: Seg[]) => {
    const r = insertAt(segsRef.current, at(segsRef.current), add);
    const k = r.segs[r.caret.i].k;
    caret.current = { k, pos: 0 };
    then.current = { k, pos: 0, focus: finePointer(), reveal: add[add.length - 1].k };
    commit(r.segs);
  };
  /** 사진 조각을 글에서 뺀다 (사진첩에는 남는다) */
  const drop = (k: string) => {
    const cur = segsRef.current;
    const i = cur.findIndex((s) => s.k === k);
    if (i < 0) return;
    const prevK = cur[i - 1]?.k;
    const nextK = cur[i + 1]?.k;
    const r = removeAt(cur, k);
    commit(r.segs);
    const c = caret.current;
    if (r.caret && prevK && (!c || c.k === nextK)) caret.current = { k: prevK, pos: r.caret.pos + (c?.k === nextK ? c.pos : 0) };
  };

  const used = useMemo(() => new Set(segs.flatMap((s) => (s.t === 'photo' ? [s.id] : []))), [segs]);

  /** 폰·컴퓨터의 사진을 올려서 바로 쓰는 자리에 넣는다. 올린 사진은 사진첩에도 꽂힌다 */
  const upload = async (files: File[]) => {
    const list = files.filter(isImageFile).slice(0, 30);
    if (!list.length) return toast('사진 파일만 넣을 수 있어요', '!');
    const who = owner ? plan.ownerName : name.trim() || myName();
    if (!who) {
      toast('사진을 올리려면 이름을 먼저 적어 주세요', '!');
      nameIn.current?.focus();
      return;
    }
    if (!owner && name.trim()) {
      try {
        localStorage.setItem('sdt:name', name.trim());
      } catch {}
    }
    const slots: Seg[] = list.map(() => ({ k: segKey(), t: 'pending' }));
    put(slots);
    setUp({ done: 0, total: list.length });
    let ok = 0;
    for (const [j, f] of list.entries()) {
      const k = slots[j].k;
      try {
        const p = await sendPhoto(plan.id, f, who, (thumb) => {
          const url = URL.createObjectURL(thumb);
          previews.current.push(url);
          commit(segsRef.current.map((s) => (s.k === k && s.t === 'pending' ? { ...s, preview: url } : s)));
        });
        commit(settle(segsRef.current, k, { id: p.id, line: photoLine(p.id, photoLabel(p)) }));
        ok++;
      } catch (e) {
        drop(k);
        toast(`${f.name}: ${(e as Error).message}`, '!');
      }
      setUp((u) => (u ? { ...u, done: u.done + 1 } : u));
    }
    setUp(null);
    if (ok) toast(`사진 ${ok}장을 글에 넣었어요. 사진첩에도 꽂혔어요`, '📸');
  };

  /** 소제목: 쓰는 자리에 "## "를 새 줄로 넣고 바로 이어 쓰게 */
  const heading = () => {
    const cur = segsRef.current;
    const c = fixCaret(cur, at(cur));
    const s = cur[c.i] as Extract<Seg, { t: 'text' }>;
    const before = s.v.slice(0, c.pos);
    const after = s.v.slice(c.pos);
    const pre = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const post = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    const pos = before.length + pre.length + 3;
    caret.current = { k: s.k, pos };
    then.current = { k: s.k, pos, focus: true };
    commit(cur.map((x) => (x.k === s.k ? { ...s, v: `${before}${pre}## ${post}${after}` } : x)));
  };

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

  const lastText = () => {
    const cur = segsRef.current;
    return boxes.current.get(cur[cur.length - 1].k);
  };

  return (
    <div className={`rv-editor${showItin && side ? ' has-side' : ''}`}>
      <div className="rv-write">
        {needName ? (
          <label className="lbl">
            <span>내 이름</span>
            <input ref={nameIn} className="inp" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="예: 민지" />
          </label>
        ) : null}
        <input className="inp rv-title-in" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="제목 (예: 비 오는 도쿄 3박 4일)" aria-label="제목" />
        {/* 긴 글 중간에서도 넣을 수 있게 도구 줄은 화면 위에 붙어 따라온다 */}
        <div ref={dock} className="rv-dock">
          <div className="rv-tools" role="toolbar" aria-label="여행기 쓰기 도구">
            <button
              type="button"
              className="chip"
              aria-pressed={picking}
              onClick={() => {
                // 좁은 화면은 도구 줄 아래 한 칸을 사진 고르기와 일정이 번갈아 쓴다
                if (!picking && !side) setItin(false);
                setPicking(!picking);
              }}
              disabled={preview}
            >
              📷 사진 넣기
            </button>
            <button type="button" className="chip" onClick={heading} disabled={preview}>
              소제목
            </button>
            <button type="button" className="chip" aria-pressed={preview} onClick={() => setPreview(!preview)}>
              미리 보기
            </button>
            {canItin ? (
              <button
                type="button"
                className="chip"
                aria-pressed={showItin}
                onClick={() => {
                  const v = !showItin;
                  setItin(v);
                  if (v && !side) setPicking(false);
                  try {
                    localStorage.setItem(ITIN_KEY, v ? '1' : '0');
                  } catch {}
                }}
              >
                🗓 일정
              </button>
            ) : null}
            <span className={`rv-count faint${body.length > 30_000 ? ' is-over' : ''}`}>{body.length.toLocaleString()}자</span>
          </div>
          {picking && !preview ? (
            <div className="rv-picker">
              <p className="faint">누르면 커서 자리에 들어가요. 새로 올린 사진은 사진첩에도 꽂혀요</p>
              <ul role="list">
                <li>
                  <label className={`rv-up${up ? ' is-busy' : ''}`}>
                    <b aria-hidden="true">＋</b>
                    <span>{up ? `올리는 중 ${up.done}/${up.total}` : '사진 올리기'}</span>
                    <input
                      type="file"
                      accept="image/*,.heic,.heif"
                      multiple
                      hidden
                      disabled={!!up}
                      onChange={(e) => {
                        const list = Array.from(e.target.files || []);
                        e.target.value = '';
                        void upload(list);
                      }}
                    />
                  </label>
                </li>
                {photos.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={used.has(p.id) ? 'is-used' : ''}
                      onClick={() => put([{ k: segKey(), t: 'photo', id: p.id, line: photoLine(p.id, photoLabel(p)) }])}
                      aria-label={`${p.place || '사진'} 넣기${used.has(p.id) ? ' (넣음)' : ''}`}
                    >
                      <img src={p.thumb} alt="" loading="lazy" />
                      {used.has(p.id) ? <i aria-hidden="true">✓</i> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {showItin && !side ? (
            <div className="rv-itin is-dock">
              <ItinPeek plan={plan} items={items} />
            </div>
          ) : null}
        </div>
        {preview ? (
          <div className="rv-preview">
            <h3 className="rv-preview-title">{title || '제목 없는 여행기'}</h3>
            <Article blocks={parseBody(body)} photos={photos} />
          </div>
        ) : (
          <div
            ref={host}
            className="rv-body"
            onMouseDown={(e) => {
              // 글 조각 밖 빈 곳(사진 사이 틈, 맨 아래)을 누르면 그 아래 가장 가까운 글 조각으로. 맨 아래면 끝에 이어 쓴다
              if (e.target !== e.currentTarget) return;
              e.preventDefault();
              const list = [...e.currentTarget.querySelectorAll<HTMLTextAreaElement>('textarea.rv-seg')];
              const el = list.find((t) => t.getBoundingClientRect().bottom > e.clientY) ?? lastText();
              if (!el) return;
              const pos = el.getBoundingClientRect().top > e.clientY ? 0 : el.value.length;
              el.focus();
              el.setSelectionRange(pos, pos);
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) e.preventDefault();
            }}
            onDrop={(e) => {
              const files = Array.from(e.dataTransfer.files);
              if (!files.length) return;
              e.preventDefault();
              const ta = (e.target as HTMLElement).closest('textarea');
              if (ta?.dataset.k) caret.current = { k: ta.dataset.k, pos: ta === document.activeElement ? ta.selectionStart : ta.value.length };
              void upload(files);
            }}
          >
            {segs.map((s, i) => {
              if (s.t === 'text')
                return (
                  <textarea
                    key={s.k}
                    data-k={s.k}
                    ref={(el) => {
                      if (el) boxes.current.set(s.k, el);
                      else boxes.current.delete(s.k);
                    }}
                    className="rv-seg"
                    rows={1}
                    value={s.v}
                    onChange={(e) => {
                      caret.current = { k: s.k, pos: e.currentTarget.selectionStart };
                      commit(segsRef.current.map((x) => (x.k === s.k ? { ...x, v: e.target.value } : x)));
                    }}
                    onSelect={track(s.k)}
                    onBlur={track(s.k)}
                    onPaste={(e) => {
                      // 복사한 사진을 붙여 넣으면 그 자리에 올려서 넣는다
                      const files = Array.from(e.clipboardData.files).filter(isImageFile);
                      if (!files.length) return;
                      e.preventDefault();
                      caret.current = { k: s.k, pos: e.currentTarget.selectionStart };
                      void upload(files);
                    }}
                    placeholder={i === 0 ? '여행 이야기를 자유롭게 적어 주세요.\n\n빈 줄로 문단을 나누고, 사진은 "사진 넣기"로 글 사이에 넣어요.' : '이어 쓰기'}
                    aria-label={i === 0 ? '본문' : '사진 뒤 본문'}
                  />
                );
              if (s.t === 'pending')
                return (
                  <figure key={s.k} data-k={s.k} className="rv-fig is-pending" aria-busy="true">
                    <span className="rv-fig-pic">{s.preview ? <img src={s.preview} alt="" /> : <span className="rv-fig-ph" />}</span>
                    <figcaption>올리는 중…</figcaption>
                  </figure>
                );
              const p = byId.get(s.id);
              const cap = p ? [p.caption, p.place].filter(Boolean).join(' · ') || photoLabel(p) : '';
              const ed = parsePhotoLine(s.line)?.edit ?? null;
              return (
                <figure key={s.k} data-k={s.k} className="rv-fig">
                  <span className="rv-fig-pic">
                    {p ? <EditedImg src={p.thumb} w={p.w} h={p.h} edit={ed} alt={cap} /> : <span className="rv-fig-gone">사진첩에서 지운 사진</span>}
                    {p ? (
                      <button type="button" className="ph-ed-btn" aria-label={`${cap || '이'} 사진 편집`} onClick={() => setFixing(s.k)}>
                        ✎ 편집
                      </button>
                    ) : null}
                    <button type="button" className="rv-fig-x" aria-label={`글에서 ${cap || '이'} 사진 빼기`} onClick={() => drop(s.k)}>
                      ✕
                    </button>
                  </span>
                  {cap ? <figcaption>{cap}</figcaption> : null}
                </figure>
              );
            })}
          </div>
        )}
        <div className="rv-foot">
          <button type="button" className="btn btn--solid" onClick={save} disabled={busy || !!up}>
            {up ? '사진 올리는 중…' : busy ? '저장하는 중…' : '저장'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            닫기
          </button>
          {/* 좁은 화면은 도구 줄을 한 줄로 두려고 글자 수를 여기에 (넘치면 도구 줄에도) */}
          <span className="rv-count is-foot faint" aria-hidden="true">
            {body.length.toLocaleString()}자
          </span>
          <small className="faint">저장 전 글은 이 브라우저에 보관돼요</small>
        </div>
      </div>
      {showItin && side ? (
        <aside className="rv-itin is-side" aria-label="일정">
          <ItinPeek plan={plan} items={items} />
        </aside>
      ) : null}
      {(() => {
        const s = fixing ? segs.find((x) => x.k === fixing) : null;
        const ph = s?.t === 'photo' ? parsePhotoLine(s.line) : null;
        const p = s?.t === 'photo' ? byId.get(s.id) ?? null : null;
        return (
          <PhotoEditor
            photo={p}
            edit={ph?.edit ?? null}
            onClose={() => setFixing(null)}
            onApply={(edit: PhotoEdit | null) => {
              // 다듬은 값은 이 자리의 사진 줄에만 적는다 (사진첩 원본은 그대로)
              if (s?.t === 'photo') commit(segsRef.current.map((x) => (x.k === s.k && x.t === 'photo' ? { ...x, line: photoLine(x.id, ph?.label ?? '', edit) } : x)));
              setFixing(null);
            }}
          />
        );
      })()}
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
      for (const p of list) files.push({ name: photoFileName(p.n), data: await asJpeg(abs(p.src), p.edit) });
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

/** 사진을 JPEG 파일로 (WebP는 JPEG로 바꾼다: 올리기에서 WebP를 받지 않는 곳이 있다).
 *  글에서 다듬은 사진이면 원본에 돌리기·자르기·색을 구워 새 JPEG로 */
async function asJpeg(url: string, edit?: PhotoEdit): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`photo ${r.status}`);
  const blob = await r.blob();
  const head = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
  if (!edit && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return new Uint8Array(await blob.arrayBuffer());
  const bmp = await createImageBitmap(blob);
  let c: HTMLCanvasElement;
  if (edit) c = bake(bmp, edit);
  else {
    c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
  }
  bmp.close();
  const out = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.92));
  return new Uint8Array(await out.arrayBuffer());
}
