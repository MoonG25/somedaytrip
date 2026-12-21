'use client';
// 여행기 쓰기 페이지: 화면 전체를 글쓰기에 쓴다. 긴 글을 굴려 내려가도 단추를 찾아 헤매지 않게
//   위: ← 나가기 · 저장 상태 · [임시저장] [발행]   (늘 화면 위에)
//   가운데: 제목 · 본문 (읽는 글과 같은 모양: 소제목·인용·구분선·사진이 쓰는 그대로 보인다)
//   아래: 사진 · 소제목 · 인용 · 구분선 · 일정   (자판이 올라오면 자판 바로 위에)
// 본문은 글자 그대로 저장한다 (src/lib/review-export.ts). 쓰는 중인 글은 이 기기에도 계속 보관한다(저장 전에 창이 닫혀도).
// 임시저장은 서버에 나만 보는 글로 (다른 기기에서 이어 쓴다), 발행은 같이 간 사람이 읽는 글로.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { Item, Photo, Plan, Review } from '@/lib/types';
import { parsePhotoLine, photoAr, photoLine, runAr } from '@/lib/review-export';
import { exitWords, fromSegs, insertAt, isWords, removeAt, segKey, segRuns, settle, toSegs, toText, toWords, type Seg } from '@/lib/review-segs';
import { toast } from './util';
import { PHOTO_ACCEPT, isImageFile, onPhotoChange, sendPhoto, withPhoto } from './photo-upload';
import { myName } from './MetaPanel';
import type { PhotoEdit } from '@/lib/photo-edit';
import EditedImg from './EditedImg';
import PhotoEditor from './PhotoEditor';
import ItinPeek, { hasDated } from './ItinPeek';
import { capOf } from './ReviewArticle';
import PhotoSlides from './PhotoSlides';

const draftKey = (id: string) => `sdt:review-draft:${id}`;
/** 이 기기에서 쓰던 글. base: 어느 저장본(서버에 저장한 때) 위에서 고치던 글인지 (처음 쓰는 글이면 0) */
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

/** 글 속 사진 줄에 붙일 이름: 장소, 없으면 찍은 날짜·시각 */
const photoLabel = (p: Photo) =>
  p.place ||
  (p.takenAt ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(p.takenAt) : '');
const hhmm = (ms: number) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);
/** 이 기기에서 쓰는 자리를 바로 잡아 줄지: 마우스(정밀 포인터)면 넣은 뒤 이어 쓰게, 손가락이면 자판이 튀어나와 고르기를 가리지 않게 그대로 */
const finePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
/** 글 칸이 내용만큼 늘어나게: 되는 브라우저는 CSS(field-sizing)로, 아니면 높이를 재서 */
const autoSizing = () => typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
const fit = (el: HTMLTextAreaElement) => {
  const sc = el.closest('.wr-scroll');
  const y = sc?.scrollTop ?? 0;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
  if (sc && sc.scrollTop !== y) sc.scrollTop = y;
};
/** 일정을 글 옆 칸에 둘 만큼 넓은 화면인지 (폴드를 펼치면 옆에, 접으면 아래 칸으로) */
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
/** 도구 단추를 눌러도 쓰던 칸에서 자판이 내려가지 않게 (누르기만 하고 초점은 옮기지 않는다) */
const keep = { onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };

type Saved = { title: string; body: string; at: number; kind: 'draft' | 'pub' };

export default function ReviewWriter({ plan, items, photos: initialPhotos, initial, planHref }: { plan: Plan; items: Item[]; photos: Photo[]; initial?: Review; planHref: string }) {
  const router = useRouter();
  // 서버에 있는 내 글: 임시저장이 있으면 그것(더 나중 것), 없으면 발행한 글
  const [saved, setSaved] = useState<Saved | null>(() =>
    initial?.draft ? { ...initial.draft, kind: 'draft' } : initial && initial.published !== false ? { title: initial.title, body: initial.body, at: initial.updatedAt, kind: 'pub' } : null
  );
  const published = !!initial && initial.published !== false;
  const [title, setTitle] = useState(saved?.title ?? '');
  // 본문은 [글, 덩이, 글 …] 조각으로 쓴다 (src/lib/review-segs.ts)
  const [segs, setSegs] = useState<Seg[]>(() => toSegs(saved?.body ?? ''));
  const segsRef = useRef(segs);
  const commit = (next: Seg[]) => {
    segsRef.current = next;
    setSegs(next);
  };
  const body = useMemo(() => fromSegs(segs), [segs]);
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const used = useMemo(() => new Set(segs.flatMap((s) => (s.t === 'photo' ? [s.id] : []))), [segs]);
  /** 아래 칸: 사진 고르기 · 일정 (좁은 화면은 한 번에 하나) */
  const [sheet, setSheet] = useState<'photo' | 'itin' | null>(null);
  const side = useSide();
  const canItin = useMemo(() => hasDated(plan, items), [plan, items]);
  const [itinSide, setItinSide] = useState(() => {
    try {
      const v = localStorage.getItem(ITIN_KEY);
      if (v) return v === '1';
    } catch {}
    return true;
  });
  const sideItin = canItin && side && itinSide;
  const itinOn = side ? sideItin : sheet === 'itin';
  const [busy, setBusy] = useState<'draft' | 'pub' | null>(null);
  const [up, setUp] = useState<{ done: number; total: number } | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  /** 쓰는 자리가 있는 조각 (도구 단추가 지금 켜져 있는지 보여 주려고) */
  const [focusK, setFocusK] = useState<string | null>(null);
  const loaded = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const boxes = useRef(new Map<string, HTMLTextAreaElement>());
  const previews = useRef<string[]>([]);
  /** 쓰는 자리 (어느 조각의 몇 번째 글자). 조각 번호는 덩이를 넣고 빼면 바뀌어서 조각 이름으로 기억한다 */
  const caret = useRef<{ k: string; pos: number } | null>(null);
  /** 그린 뒤 할 일: 쓰는 자리 옮기기 · 넣은 사진 보여 주기 */
  const then = useRef<{ k: string; pos: number; focus: boolean; reveal?: string } | null>(null);

  // 화면 전체를 쓴다: 머리줄·바닥글을 숨기고, 자판이 올라오면 보이는 높이에 맞춘다 (도구 줄이 자판 바로 위에)
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('writing');
    const vv = window.visualViewport;
    const el = root.current;
    const on = () => {
      if (!vv || !el) return;
      el.style.setProperty('--vvh', `${vv.height}px`);
      el.style.setProperty('--vvt', `${vv.offsetTop}px`);
    };
    on();
    vv?.addEventListener('resize', on);
    vv?.addEventListener('scroll', on);
    return () => {
      html.classList.remove('writing');
      vv?.removeEventListener('resize', on);
      vv?.removeEventListener('scroll', on);
    };
  }, []);

  // 쓰던 글 되살리기 (지금 저장본 위에서 고치던 것만. 비었거나 오래된 것은 버린다)
  useEffect(() => {
    const d = draftToRestore(readDraft(plan.id), saved ? { title: saved.title, body: saved.body, updatedAt: saved.at } : undefined);
    if (d) {
      setTitle(d.title);
      commit(toSegs(d.body));
      toast('이 기기에서 쓰던 글을 불러왔어요');
    } else dropDraft(plan.id);
    loaded.current = true;
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 고친 것만 이 기기에 남긴다 (열기만 하고 닫으면 흔적이 없다)
  const dirty = title !== (saved?.title ?? '') || body !== (saved?.body ?? '');
  useEffect(() => {
    if (!loaded.current) return;
    if (!dirty || (!title.trim() && !body.trim())) return dropDraft(plan.id);
    try {
      localStorage.setItem(draftKey(plan.id), JSON.stringify({ title, body, base: saved?.at ?? 0 } satisfies Draft));
    } catch {}
  }, [title, body, dirty, saved, plan.id]);

  useEffect(() => onPhotoChange((p) => setPhotos((cur) => withPhoto(cur, p))), []);

  // 글 칸 높이: CSS로 안 되는 브라우저만 직접 잰다 (폭이 바뀌면 다시: 폴드를 펼치고 접을 때)
  useLayoutEffect(() => {
    if (!autoSizing()) boxes.current.forEach(fit);
  }, [segs, title]);
  useEffect(() => {
    if (autoSizing() || !scroller.current) return;
    const ro = new ResizeObserver(() => boxes.current.forEach(fit));
    ro.observe(scroller.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const t = then.current;
    if (!t) return;
    then.current = null;
    // 넣은 사진이 보이게 (이미 다 보이면 그대로)
    const sc = scroller.current;
    const fig = t.reveal ? sc?.querySelector(`[data-k="${t.reveal}"]`) : null;
    if (fig && sc) {
      const r = fig.getBoundingClientRect();
      const box = sc.getBoundingClientRect();
      if (r.top < box.top + 8 || r.bottom > box.bottom) sc.scrollBy({ top: r.top - box.top - 12, behavior: 'smooth' });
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
  /** 칸을 떠날 때는 그 칸이 쓰는 자리일 때만 기억한다 (새 소제목으로 옮겨 가는 중에 떠나는 앞 칸이 쓰는 자리를 되돌리지 않게) */
  const leave = (k: string) => (e: { currentTarget: HTMLTextAreaElement }) => {
    if (!caret.current || caret.current.k === k) caret.current = { k, pos: e.currentTarget.selectionStart };
  };
  /** 조각을 바꾸고 쓰는 자리를 옮긴다 */
  const go = (r: { segs: Seg[]; caret: { i: number; pos: number } }, focus = true) => {
    const k = r.segs[r.caret.i].k;
    caret.current = { k, pos: r.caret.pos };
    then.current = { k, pos: r.caret.pos, focus };
    setFocusK(k);
    commit(r.segs);
  };

  /** 쓰는 자리에 사진(또는 올리는 중인 자리)을 끼운다 */
  const put = (add: Seg[]) => {
    const r = insertAt(segsRef.current, at(segsRef.current), add);
    const k = r.segs[r.caret.i].k;
    caret.current = { k, pos: 0 };
    then.current = { k, pos: 0, focus: finePointer(), reveal: add[add.length - 1].k };
    commit(r.segs);
  };
  /** 덩이(사진·구분선)를 글에서 뺀다 (사진첩에는 남는다) */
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

  /** 소제목·인용: 쓰는 자리의 줄(소제목)·문단(인용)을 바꾼다. 이미 그것이면 보통 글로 되돌린다 (한 단추로 켜고 끈다) */
  const words = (kind: 'h' | 'q') => {
    const cur = segsRef.current;
    const c = at(cur);
    const s = c ? cur[c.i] : undefined;
    if (s?.t === kind) return go(toText(cur, s.k, c!.pos));
    if (isWords(s)) {
      const r = toText(cur, s.k, c!.pos);
      return go(toWords(r.segs, r.caret, kind));
    }
    // 쓰던 자리가 없으면 글 끝에 빈 소제목·인용을 새로 두고 거기서 쓴다
    if (!c) {
      const r = insertAt(cur, null, [{ k: segKey(), t: kind, v: '' }]);
      return go({ segs: r.segs, caret: { i: r.caret.i - 1, pos: 0 } });
    }
    go(toWords(cur, c, kind));
  };
  const rule = () => {
    const r = insertAt(segsRef.current, at(segsRef.current), [{ k: segKey(), t: 'hr' }]);
    go(r, !!document.activeElement?.closest('.wr-scroll'));
  };
  const curT = segs.find((s) => s.k === focusK)?.t;

  /** 폰·컴퓨터의 사진을 올려서 바로 쓰는 자리에 넣는다. 올린 사진은 사진첩에도 꽂힌다 */
  const upload = async (files: File[]) => {
    const list = files.filter(isImageFile).slice(0, 30);
    if (!list.length) return toast('사진 파일만 넣을 수 있어요', '!');
    const who = myName() || plan.ownerName;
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

  /** 임시저장(draft): 나만 보는 글로 서버에 · 발행: 같이 간 사람이 읽는 글로, 다 쓰면 읽기 페이지로 */
  const save = async (draft: boolean) => {
    if (!title.trim() && !body.trim()) return toast('제목이나 본문을 적어 주세요', '!');
    if (body.length > 30_000) return toast('본문은 30,000자까지예요', '!');
    setBusy(draft ? 'draft' : 'pub');
    const r = await fetch(`/api/p/${plan.id}/reviews`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, body, draft }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) {
      setBusy(null);
      return toast(d?.error || '저장하지 못했어요. 쓰던 글은 이 기기에 남아 있어요', '!');
    }
    const rv = d.review as Review;
    dropDraft(plan.id);
    if (draft) {
      setBusy(null);
      setSaved({ title, body, at: rv.draft?.at ?? Date.now(), kind: 'draft' });
      return toast('임시저장했어요. 발행하기 전까지 나만 보여요');
    }
    setSaved({ title, body, at: rv.updatedAt, kind: 'pub' });
    toast('여행기를 발행했어요');
    router.push(`/p/${plan.id}/review/${rv.id}`);
  };

  const status = busy ? (busy === 'draft' ? '임시저장하는 중…' : '발행하는 중…') : dirty ? '이 기기에 보관 중' : saved?.kind === 'draft' ? `임시저장 ${hhmm(saved.at)}` : saved ? '발행한 그대로' : '';
  const over = body.length > 30_000;

  /** 아래 칸 열고 닫기: 열면 자판을 내린다 (사진 고르기가 자판에 가리지 않게) */
  const toggleSheet = (s: 'photo' | 'itin') => {
    if (s === 'itin' && side) {
      const v = !sideItin;
      setItinSide(v);
      try {
        localStorage.setItem(ITIN_KEY, v ? '1' : '0');
      } catch {}
      return;
    }
    const open = sheet === s ? null : s;
    if (open && !finePointer()) (document.activeElement as HTMLElement | null)?.blur?.();
    setSheet(open);
  };

  const onKeyText = (s: Seg, i: number) => (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const cur = segsRef.current;
    if (e.key === 'Backspace' && atStart) {
      if (isWords(s)) {
        e.preventDefault();
        return go(toText(cur, s.k, 0));
      }
      const prev = cur[i - 1];
      if (prev?.t === 'hr') {
        e.preventDefault();
        const r = removeAt(cur, prev.k);
        if (r.caret) go(r as { segs: Seg[]; caret: { i: number; pos: number } });
      } else if (isWords(prev)) {
        e.preventDefault();
        go({ segs: cur, caret: { i: i - 1, pos: prev.v.length } });
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && s.t === 'h') {
      e.preventDefault();
      go(exitWords(cur, s.k));
    }
  };

  const change = (s: Seg) => (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    let v = el.value;
    const pos = el.selectionStart;
    caret.current = { k: s.k, pos };
    const cur = segsRef.current;
    const set = (nv: string) => cur.map((x) => (x.k === s.k ? { ...x, v: nv } : x)) as Seg[];
    if (s.t === 'h') {
      // 소제목은 한 줄: 안드로이드 자판처럼 줄 바꿈이 글자로 들어오면 소제목을 마치고 아래 문단으로
      if (v.includes('\n')) return go(exitWords(set(v.replace(/\n/g, '')), s.k));
      return commit(set(v));
    }
    if (s.t === 'q') {
      // 인용 끝에서 빈 줄로 한 번 더 줄을 바꾸면 인용을 마치고 아래 문단으로
      if (pos === v.length && /\n\n$/.test(v)) return go(exitWords(set(v.replace(/\n+$/, '')), s.k));
      return commit(set(v));
    }
    if (s.t !== 'text') return;
    // 줄 맨 앞에 "## "·"# "·"> "를 치면 소제목·인용으로, "---" 줄에서 줄을 바꾸면 구분선으로 (자판으로 빠르게)
    const ls = v.lastIndexOf('\n', pos - 1) + 1;
    const le = v.indexOf('\n', pos) < 0 ? v.length : v.indexOf('\n', pos);
    const line = v.slice(ls, le);
    const mark = line.match(/^(##?|>) $/);
    if (mark && pos === le) {
      v = v.slice(0, ls) + v.slice(le);
      return go(toWords(set(v), { i: cur.findIndex((x) => x.k === s.k), pos: ls }, mark[1] === '>' ? 'q' : 'h'));
    }
    if (v[pos - 1] === '\n' && v.slice(v.lastIndexOf('\n', pos - 2) + 1, pos - 1) === '---') {
      const ps = v.lastIndexOf('\n', pos - 2) + 1;
      v = v.slice(0, ps) + v.slice(pos);
      const r = insertAt(set(v), { i: cur.findIndex((x) => x.k === s.k), pos: ps }, [{ k: segKey(), t: 'hr' }]);
      return go(r);
    }
    commit(set(v));
  };

  /** 사진 한 장의 비율 (올리는 중이면 모름) */
  const segAr = (s: Extract<Seg, { t: 'photo' | 'pending' }>) => {
    if (s.t !== 'photo') return undefined;
    const p = byId.get(s.id);
    return p ? photoAr(p.w, p.h, parsePhotoLine(s.line)?.edit ?? null) : undefined;
  };
  /** 글 사이 사진 (slide: 한 줄 슬라이드 안의 한 장) */
  const pic = (s: Extract<Seg, { t: 'photo' | 'pending' }>, slide: boolean) => {
    const wrap = (inner: ReactNode) => (slide ? <span className="rv-slide-box">{inner}</span> : inner);
    if (s.t === 'pending')
      return (
        <figure key={s.k} data-k={s.k} className={`rv-fig is-pending${slide ? ' rv-slide' : ''}`} aria-busy="true">
          {wrap(<span className="rv-fig-pic">{s.preview ? <img src={s.preview} alt="" /> : <span className="rv-fig-ph" />}</span>)}
          <figcaption>올리는 중…</figcaption>
        </figure>
      );
    const p = byId.get(s.id);
    const cap = p ? capOf(p) || photoLabel(p) : '';
    const ed = parsePhotoLine(s.line)?.edit ?? null;
    return (
      <figure key={s.k} data-k={s.k} className={`rv-fig${slide ? ' rv-slide' : ''}`}>
        {wrap(
          <span className="rv-fig-pic">
            {p ? <EditedImg src={p.src} w={p.w} h={p.h} edit={ed} alt={cap} /> : <span className="rv-fig-gone">사진첩에서 지운 사진</span>}
            {p ? (
              <button type="button" className="ph-ed-btn" aria-label={`${cap || '이'} 사진 편집`} onClick={() => setFixing(s.k)}>
                ✎ 편집
              </button>
            ) : null}
            <button type="button" className="rv-fig-x" aria-label={`글에서 ${cap || '이'} 사진 빼기`} onClick={() => drop(s.k)}>
              ✕
            </button>
          </span>
        )}
        {cap ? <figcaption>{cap}</figcaption> : null}
      </figure>
    );
  };

  const box = (s: Extract<Seg, { t: 'text' | 'h' | 'q' }>, i: number, extra: Record<string, unknown>) => (
    <textarea
      key={s.k}
      data-k={s.k}
      ref={(el) => {
        if (el) boxes.current.set(s.k, el);
        else boxes.current.delete(s.k);
      }}
      rows={1}
      value={s.v}
      onChange={change(s)}
      onKeyDown={onKeyText(s, i)}
      onSelect={track(s.k)}
      onBlur={leave(s.k)}
      onFocus={() => {
        setFocusK(s.k);
        // 좁은 화면에서 글을 누르면 자판이 올라온다: 아래 칸은 닫아 쓸 자리를 남긴다
        if (!side && sheet) setSheet(null);
      }}
      onPaste={(e) => {
        // 복사한 사진을 붙여 넣으면 그 자리에 올려서 넣는다
        const files = Array.from(e.clipboardData.files).filter(isImageFile);
        if (!files.length) return;
        e.preventDefault();
        caret.current = { k: s.k, pos: e.currentTarget.selectionStart };
        void upload(files);
      }}
      {...extra}
    />
  );

  const lastText = () => {
    const cur = segsRef.current;
    return boxes.current.get(cur[cur.length - 1].k);
  };
  const back = published ? `/p/${plan.id}/review/${initial!.id}` : `${planHref}#review`;

  return (
    <div ref={root} className={`wr${sideItin ? ' has-side' : ''}`}>
      <header className="wr-bar">
        <a className="wr-back" href={back} aria-label="나가기">
          ←
        </a>
        <span className={`wr-status${over ? ' is-over' : ''}`} aria-live="polite">
          <span className="wr-count">{body.length.toLocaleString()}자</span>
          {status ? <span>{status}</span> : null}
        </span>
        <button type="button" className="btn btn--sm" onClick={() => save(true)} disabled={!!busy || !!up}>
          임시저장
        </button>
        <button type="button" className="btn btn--sm btn--solid" onClick={() => save(false)} disabled={!!busy || !!up}>
          {up ? '사진 올리는 중…' : '발행'}
        </button>
      </header>

      <div ref={scroller} className="wr-scroll">
        <div className="wr-page">
          <div className="wr-col">
            <p className="wr-where faint">{plan.title} · 여행기</p>
            <textarea
              ref={(el) => {
                if (el) boxes.current.set('title', el);
                else boxes.current.delete('title');
              }}
              className="rv-title-in"
              rows={1}
              value={title}
              maxLength={80}
              placeholder="제목"
              aria-label="제목"
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, ''))}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault();
                const el = boxes.current.get(segsRef.current[0].k);
                el?.focus();
                el?.setSelectionRange(0, 0);
              }}
            />
            <div
              className="rv-body rv-article"
              onMouseDown={(e) => {
                // 글 칸 밖 빈 곳(사진 사이 틈, 맨 아래)을 누르면 그 아래 가장 가까운 글 칸으로. 맨 아래면 끝에 이어 쓴다
                if (e.target !== e.currentTarget) return;
                e.preventDefault();
                const list = [...e.currentTarget.querySelectorAll<HTMLTextAreaElement>('textarea')];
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
              {segRuns(segs).map((it) => {
                // 한꺼번에 넣은 사진(사이 글이 빈 사진들)은 읽는 글처럼 한 줄 슬라이드로
                if (it.t === 'run')
                  return (
                    <PhotoSlides key={`run-${it.list[0].s.k}`} ar={runAr(it.list.map(({ s }) => segAr(s)))}>
                      {it.list.map(({ s }) => pic(s, true))}
                    </PhotoSlides>
                  );
                const { s, i } = it;
                if (s.t === 'text')
                  return box(s, i, {
                    className: 'rv-seg',
                    placeholder: i === 0 ? '여행 이야기를 적어 주세요' : i === segs.length - 1 ? '이어 쓰기' : '',
                    'aria-label': i === 0 ? '본문' : '이어 쓰는 본문',
                  });
                if (s.t === 'h') return box(s, i, { className: 'rv-h', placeholder: '소제목', 'aria-label': '소제목', enterKeyHint: 'next' });
                if (s.t === 'q') return box(s, i, { className: 'rv-q', placeholder: '인용', 'aria-label': '인용' });
                if (s.t === 'hr')
                  return (
                    <div key={s.k} data-k={s.k} className="rv-hr" role="separator">
                      <button type="button" className="rv-fig-x" aria-label="구분선 빼기" onClick={() => drop(s.k)}>
                        ✕
                      </button>
                    </div>
                  );
                return pic(s, false);
              })}
            </div>
          </div>
          {sideItin ? (
            <aside className="rv-itin is-side" aria-label="일정">
              <ItinPeek plan={plan} items={items} />
            </aside>
          ) : null}
        </div>
      </div>

      {sheet === 'photo' ? (
        <div className="wr-sheet rv-picker">
          <p className="faint">누르면 쓰던 자리에 들어가요. 새로 올린 사진은 사진첩에도 꽂혀요</p>
          <ul role="list">
            <li>
              <label className={`rv-up${up ? ' is-busy' : ''}`}>
                <b aria-hidden="true">＋</b>
                <span>{up ? `올리는 중 ${up.done}/${up.total}` : '사진 올리기'}</span>
                <input
                  type="file"
                  accept={PHOTO_ACCEPT}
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
      {sheet === 'itin' && !side ? (
        <div className="wr-sheet rv-itin is-dock">
          <ItinPeek plan={plan} items={items} />
        </div>
      ) : null}

      <div className="wr-tools" role="toolbar" aria-label="여행기 쓰기 도구">
        <button type="button" className="wr-tool" aria-pressed={sheet === 'photo'} onClick={() => toggleSheet('photo')}>
          <svg className="wr-ico" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.4-2h5.8l1.4 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
            <circle cx="12" cy="13" r="3.4" />
          </svg>
          <span>사진</span>
        </button>
        <button type="button" className="wr-tool" aria-pressed={curT === 'h'} onClick={() => words('h')} {...keep}>
          <b aria-hidden="true" className="wr-ico-h">
            T
          </b>
          <span>소제목</span>
        </button>
        <button type="button" className="wr-tool" aria-pressed={curT === 'q'} onClick={() => words('q')} {...keep}>
          <b aria-hidden="true" className="wr-ico-q">
            “
          </b>
          <span>인용</span>
        </button>
        <button type="button" className="wr-tool" onClick={rule} {...keep}>
          <b aria-hidden="true" className="wr-ico-hr">
            ···
          </b>
          <span>구분선</span>
        </button>
        {canItin ? (
          <button type="button" className="wr-tool" aria-pressed={itinOn} onClick={() => toggleSheet('itin')}>
            <svg className="wr-ico" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="4" y="5.5" width="16" height="14" rx="2" />
              <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
            </svg>
            <span>일정</span>
          </button>
        ) : null}
      </div>

      {(() => {
        const s = fixing ? segs.find((x) => x.k === fixing) : null;
        const ph = s?.t === 'photo' ? parsePhotoLine(s.line) : null;
        const p = s?.t === 'photo' ? (byId.get(s.id) ?? null) : null;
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
