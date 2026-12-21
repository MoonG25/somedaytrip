'use client';
// 여행 사진첩: 출발일이 되면 열린다. 누구나 찍은 사진을 올리고, 사진 정보(찍은 시각·위치)로 날짜별로 꽂힌다.
// 보기는 둘: 3D 갤러리(WebGL) · 모아 보기(날짜별 격자). 열 장 중 세 장쯤은 홀로그램 사진.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Photo, Plan } from '@/lib/types';
import { PHOTO_ACCEPT, isImageFile, onPhotoChange, sendEdit, sendPhoto, withPhoto } from './photo-upload';
import { decodeEdit, encodeEdit, type PhotoEdit } from '@/lib/photo-edit';
import Modal from './Modal';
import PhotoEditor from './PhotoEditor';
import { toast } from './util';
import { myName } from './MetaPanel';
import type { Gallery } from './album-gl';

const HOLO = ['', '무지개', '반짝이', '프리즘'];

/** 사진이 여행 며칠째인지와 이름표 */
function dayOf(plan: Plan, t: number) {
  const tz = plan.tz || 'Asia/Seoul';
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  const [, m, d] = ymd.split('-').map(Number);
  const md = `${m}.${d}`;
  if (!plan.target) return { group: Number(ymd.replace(/-/g, '')), label: md, key: ymd };
  const n = Math.round((Date.parse(ymd) - Date.parse(plan.target)) / 86_400_000) + 1;
  const inTrip = n >= 1 && n <= plan.days;
  return { group: Number(ymd.replace(/-/g, '')), label: inTrip ? `DAY ${String(n).padStart(2, '0')} · ${md}` : md, key: ymd };
}

const when = (plan: Plan, t: number) =>
  new Intl.DateTimeFormat('ko-KR', { timeZone: plan.tz || 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t);

const timeOf = (p: Photo) => p.takenAt ?? p.createdAt;

export default function PhotoAlbum({ plan, owner, initial }: { plan: Plan; owner: boolean; initial: Photo[] }) {
  const [photos, setPhotos] = useState<Photo[]>(initial);
  const sorted = useMemo(() => [...photos].sort((a, b) => timeOf(a) - timeOf(b)), [photos]);
  const [view, setView] = useState<'gallery' | 'grid'>('gallery');
  const [gl, setGl] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [askName, setAskName] = useState<File[] | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const gallery = useRef<Gallery | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // 다른 사람이 올린 사진도 가끔 새로 받는다 (화면에 보일 때만)
  useEffect(() => {
    const pull = async () => {
      if (document.hidden) return;
      const r = await fetch(`/api/p/${plan.id}/photos`).catch(() => null);
      if (r?.ok) setPhotos((await r.json()).photos);
    };
    const t = setInterval(pull, 45_000);
    // 여행기 쓰다가 올린 사진도 바로 꽂는다
    const off = onPhotoChange((p) => setPhotos((cur) => withPhoto(cur, p)));
    return () => {
      clearInterval(t);
      off();
    };
  }, [plan.id]);

  // 3D 갤러리: 사진이 바뀌면(다듬은 사진 포함) 다시 놓는다
  const glKey = sorted.map((p) => p.id + p.holo + p.thumb).join(',');
  useEffect(() => {
    if (view !== 'gallery' || !sorted.length || !host.current) return;
    let alive = true;
    let g: Gallery | null = null;
    const probe = document.createElement('canvas');
    if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) {
      setGl(false);
      setView('grid');
      return;
    }
    import('./album-gl')
      .then(({ mountGallery }) =>
        mountGallery(
          host.current!,
          sorted.map((p) => ({ thumb: p.thumb, w: p.w, h: p.h, holo: p.holo, ...dayOf(plan, timeOf(p)) })),
          (i) => setOpen(i)
        )
      )
      .then((x) => {
        if (!alive) return x.destroy();
        g = x;
        gallery.current = x;
      })
      .catch(() => {
        setGl(false);
        setView('grid');
      });
    return () => {
      alive = false;
      g?.destroy();
      gallery.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, glKey]);

  const upload = async (files: File[], name: string) => {
    const list = files.filter(isImageFile).slice(0, 30);
    if (!list.length) return;
    setBusy({ done: 0, total: list.length });
    let ok = 0;
    for (const f of list) {
      try {
        const photo = await sendPhoto(plan.id, f, name);
        setPhotos((cur) => withPhoto(cur, photo));
        ok++;
        if (photo.holo) toast(`홀로그램 사진이 나왔어요 ✦ ${HOLO[photo.holo]}`, '🌈');
      } catch (e) {
        toast(`${f.name}: ${(e as Error).message}`, '!');
      }
      setBusy((b) => (b ? { ...b, done: b.done + 1 } : b));
    }
    setBusy(null);
    if (ok) toast(`사진 ${ok}장을 사진첩에 꽂았어요`, '📸');
  };

  const pick = (files: FileList | null) => {
    const list = files ? Array.from(files) : [];
    if (fileRef.current) fileRef.current.value = '';
    if (!list.length) return;
    const name = owner ? plan.ownerName : myName();
    if (!name) return setAskName(list);
    upload(list, name);
  };

  // 날짜별 묶음 (모아 보기)
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: { p: Photo; i: number }[] }[] = [];
    sorted.forEach((p, i) => {
      const d = dayOf(plan, timeOf(p));
      const last = out.at(-1);
      if (last?.key === d.key) last.items.push({ p, i });
      else out.push({ key: d.key, label: d.label, items: [{ p, i }] });
    });
    return out;
  }, [sorted, plan]);

  const holoCount = photos.filter((p) => p.holo).length;

  return (
    <section className="container album" id="album" aria-label="여행 사진첩">
      <header className="sec-head">
        <div>
          <p className="eyebrow">
            여행 사진첩 · {photos.length}장{holoCount ? ` · 홀로그램 ${holoCount}` : ''}
          </p>
          <h2>
            Photo <em>album</em>
          </h2>
        </div>
        <div className="album-actions">
          {photos.length && gl ? (
            <div className="seg-mini" role="radiogroup" aria-label="사진첩 보기">
              <button type="button" role="radio" aria-checked={view === 'gallery'} onClick={() => setView('gallery')}>
                갤러리
              </button>
              <button type="button" role="radio" aria-checked={view === 'grid'} onClick={() => setView('grid')}>
                모아 보기
              </button>
            </div>
          ) : null}
          <label className={`btn btn--sm btn--solid album-up${busy ? ' is-busy' : ''}`}>
            {busy ? `올리는 중 ${busy.done}/${busy.total}` : '📸 사진 올리기'}
            <input ref={fileRef} type="file" accept={PHOTO_ACCEPT} multiple hidden disabled={!!busy} onChange={(e) => pick(e.target.files)} />
          </label>
        </div>
      </header>

      {!photos.length ? (
        <div className="album-empty">
          <div className="album-empty-cards" aria-hidden="true">
            <i />
            <i />
            <i className="holo-1" />
          </div>
          <p>
            <b>여행이 시작됐어요.</b> 찍은 사진을 올리면 찍은 시각과 장소대로 날짜별로 꽂혀요.
          </p>
          <small className="faint">사진에 위치가 있으면 가까운 일정 장소 이름도 붙어요. 가끔 홀로그램 사진이 나와요.</small>
        </div>
      ) : view === 'gallery' ? (
        <div className="album-stage" ref={host}>
          <p className="album-hint faint" aria-hidden="true">
            옆으로 끌어서 지나가기 · 눌러서 크게
          </p>
          <ul className="sr-only">
            {sorted.map((p, i) => (
              <li key={p.id}>
                <button type="button" onClick={() => setOpen(i)}>
                  {when(plan, timeOf(p))} {p.place} 사진 크게 보기
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="album-grid">
          {groups.map((g) => (
            <div key={g.key} className="ag-day">
              <h3 className="mono">{g.label}</h3>
              <ul role="list">
                {g.items.map(({ p, i }) => (
                  <li key={p.id}>
                    <button type="button" className={`ag-card holo-${p.holo}`} onClick={() => setOpen(i)} aria-label={`${when(plan, timeOf(p))} ${p.place} 사진 크게 보기`}>
                      <img src={p.thumb} alt="" loading="lazy" width={p.w} height={p.h} />
                      {p.holo ? <span className="holo-layer" aria-hidden="true" /> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {open != null && sorted[open] ? (
        <Lightbox
          plan={plan}
          owner={owner}
          list={sorted}
          index={open}
          onIndex={(i) => {
            setOpen(i);
            gallery.current?.focus(i);
          }}
          onClose={() => setOpen(null)}
          onRemove={(id) => {
            setPhotos((cur) => cur.filter((x) => x.id !== id));
            setOpen(null);
          }}
          onCaption={(id, caption) => setPhotos((cur) => cur.map((x) => (x.id === id ? { ...x, caption } : x)))}
          onPhoto={(p) => setPhotos((cur) => withPhoto(cur, p))}
        />
      ) : null}

      <NameAsk
        open={!!askName}
        onClose={(name) => {
          const files = askName;
          setAskName(null);
          if (name && files) upload(files, name);
        }}
      />
    </section>
  );
}

function Lightbox({
  plan,
  owner,
  list,
  index,
  onIndex,
  onClose,
  onRemove,
  onCaption,
  onPhoto,
}: {
  plan: Plan;
  owner: boolean;
  list: Photo[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onRemove: (id: string) => void;
  onCaption: (id: string, caption: string) => void;
  onPhoto: (p: Photo) => void;
}) {
  const p = list[index];
  // 다듬는 사진 (연 순간의 사진: 그 사이 목록이 새로 와도 같은 사진을 고친다)
  const [fixing, setFixing] = useState<Photo | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const [caption, setCaption] = useState(p.caption);
  useEffect(() => setCaption(p.caption), [p.id, p.caption]);
  const canEdit = owner || !!p.mine;
  const go = (d: number) => onIndex((index + d + list.length) % list.length);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // 편집 창이 떠 있으면 그 창의 키(Esc·화살표)다
      if (fixing || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    addEventListener('keydown', key);
    document.documentElement.classList.add('no-scroll');
    return () => {
      removeEventListener('keydown', key);
      document.documentElement.classList.remove('no-scroll');
    };
  });

  // 카드 기울이기: 마우스·손가락 위치로 (홀로그램 빛이 따라 움직인다)
  const tilt = (cx: number, cy: number) => {
    const el = card.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (cx - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (cy - r.top) / r.height));
    el.style.setProperty('--mx', String(x));
    el.style.setProperty('--my', String(y));
    el.style.setProperty('--rx', `${(0.5 - y) * 14}deg`);
    el.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
  };
  const untilt = () => {
    const el = card.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };
  // 휴대폰: 기울기 센서 (권한을 묻지 않아도 되는 기기에서만)
  useEffect(() => {
    const on = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      const r = card.current?.getBoundingClientRect();
      if (!r) return;
      tilt(r.left + r.width * (0.5 + Math.max(-0.5, Math.min(0.5, e.gamma / 50))), r.top + r.height * (0.5 + Math.max(-0.5, Math.min(0.5, (e.beta - 45) / 50))));
    };
    addEventListener('deviceorientation', on);
    return () => removeEventListener('deviceorientation', on);
  }, []);

  // 옆으로 밀어 넘기기
  const swipe = useRef<number | null>(null);

  const save = async () => {
    if (caption === p.caption) return;
    const r = await fetch(`/api/p/${plan.id}/photos/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caption }) });
    if (!r.ok) return toast((await r.json().catch(() => ({}))).error || '저장하지 못했어요', '!');
    onCaption(p.id, caption.trim());
  };
  /** 다듬기: 원본에서 새로 구워 사진첩의 사진을 바꾼다 (원래대로도 같은 길) */
  const applyEdit = async (e: PhotoEdit | null) => {
    const ph = fixing;
    if (!ph) return;
    if ((e ? encodeEdit(e) : '') === (ph.edit ?? '')) return setFixing(null);
    try {
      const next = await sendEdit(plan.id, ph, e);
      onPhoto(next);
      setFixing(null);
      toast(e ? '사진을 다듬었어요' : '원래 사진으로 되돌렸어요', '✎');
    } catch (err) {
      toast((err as Error).message || '저장하지 못했어요', '!');
      throw err;
    }
  };
  const remove = async () => {
    if (!confirm('이 사진을 사진첩에서 지울까요?')) return;
    const r = await fetch(`/api/p/${plan.id}/photos/${p.id}`, { method: 'DELETE' });
    if (!r.ok) return toast((await r.json().catch(() => ({}))).error || '지우지 못했어요', '!');
    toast('사진을 지웠어요', '🗑');
    onRemove(p.id);
  };

  const map = p.lat != null && p.lng != null ? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}` : null;
  // body 바로 아래에 그린다 (페이지 안에 두면 고정 헤더가 위로 올라온다)
  return createPortal(
    <>
      <div className="lightbox" role="dialog" aria-modal="true" aria-label="사진 크게 보기" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <button type="button" className="lb-close" onClick={onClose} aria-label="닫기">
          ✕
        </button>
        {list.length > 1 ? (
          <>
            <button type="button" className="lb-nav prev" onClick={() => go(-1)} aria-label="이전 사진">
              ‹
            </button>
            <button type="button" className="lb-nav next" onClick={() => go(1)} aria-label="다음 사진">
              ›
            </button>
          </>
        ) : null}
        <figure className="lb-fig">
          <div
            ref={card}
            className={`lb-card holo-${p.holo}`}
            onPointerMove={(e) => tilt(e.clientX, e.clientY)}
            onPointerLeave={untilt}
            onTouchStart={(e) => (swipe.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              const s = swipe.current;
              swipe.current = null;
              if (s == null) return;
              const dx = e.changedTouches[0].clientX - s;
              if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
            }}
          >
            <img src={p.src} alt={p.caption || p.place || '여행 사진'} width={p.w} height={p.h} />
            {p.holo ? <span className="holo-layer" aria-hidden="true" /> : null}
            {p.holo ? <span className="holo-tag mono">HOLO · {HOLO[p.holo]}</span> : null}
            {canEdit ? (
              <button type="button" className="ph-ed-btn lb-ed" aria-label="사진 편집" onClick={() => setFixing(p)}>
                ✎ 편집
              </button>
            ) : null}
          </div>
          <figcaption className="lb-info">
            <p className="lb-when">{when(plan, timeOf(p))}</p>
            <p className="lb-where">
              {p.place ? <b>📍 {p.place}</b> : null}
              {map ? (
                <a href={map} target="_blank" rel="noopener noreferrer" className="link-u">
                  {p.place ? '지도' : '📍 찍은 곳 지도'}
                </a>
              ) : !p.place ? <span className="faint">위치 정보 없음</span> : null}
            </p>
            {canEdit ? (
              <input className="inp lb-cap" value={caption} maxLength={120} placeholder="한 줄 남기기" onChange={(e) => setCaption(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
            ) : p.caption ? (
              <p className="lb-cap-text">{p.caption}</p>
            ) : null}
            <p className="lb-by faint">
              {p.authorName}님이 올림 · {index + 1}/{list.length}
              {canEdit ? (
                <button type="button" className="link-u lb-del" onClick={remove}>
                  지우기
                </button>
              ) : null}
            </p>
          </figcaption>
        </figure>
      </div>
      {/* 원본에서 다시 다듬는다: 원본 사진과 지난번 다듬은 값으로 연다.
          크게 보기 바깥에 둔다: 안에 두면 편집 창 바깥을 눌러 닫을 때 그 누름이 크게 보기 배경 누름이 되어 함께 닫힌다 */}
      <PhotoEditor
        photo={fixing ? { ...fixing, ...(fixing.orig ?? {}) } : null}
        edit={fixing?.edit ? decodeEdit(fixing.edit) : null}
        onClose={() => setFixing(null)}
        onApply={applyEdit}
      />
    </>,
    document.body
  );
}

function NameAsk({ open, onClose }: { open: boolean; onClose: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <Modal open={open} title="사진에 붙일 이름" onClose={() => onClose('')}>
      <form
        className="item-form"
        onSubmit={(e) => {
          e.preventDefault();
          const n = name.trim().slice(0, 20);
          if (!n) return;
          try {
            localStorage.setItem('sdt:name', n);
          } catch {}
          onClose(n);
        }}
      >
        <p className="muted">누가 찍은 사진인지 같이 보여요.</p>
        <input className="inp" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 민지" autoFocus maxLength={20} />
        <div className="modal-actions">
          <button type="submit" className="btn btn--solid">
            올리기
          </button>
        </div>
      </form>
    </Modal>
  );
}
