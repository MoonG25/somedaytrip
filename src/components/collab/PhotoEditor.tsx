'use client';
// 사진 편집 창: 자르기(비율·돌리기) · 필터 · 보정. 한 번에 한 가지만 펼친다.
// 어디에 입히는지는 부르는 쪽이 정한다: 여행기는 글의 그 자리만, 사진첩은 사진 자체(원본은 남긴다).
// onApply가 약속(Promise)을 돌려주면 끝날 때까지 '적용'이 저장 중으로 바뀐다 (실패하면 창이 그대로 남는다)
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Photo } from '@/lib/types';
import { ADJUST, FILTERS, NO_EDIT, centeredCrop, cssFilter, dragCrop, isEdited, normCrop, rotateRight, rotated, type Crop, type Handle, type PhotoEdit } from '@/lib/photo-edit';
import EditedImg from './EditedImg';
import Modal from './Modal';

type Tab = 'crop' | 'filter' | 'adjust';
const TABS: { id: Tab; label: string }[] = [
  { id: 'crop', label: '자르기' },
  { id: 'filter', label: '필터' },
  { id: 'adjust', label: '보정' },
];
/** 자르기 비율 (폭/높이). 원본 = 돌린 사진 그대로의 비율 */
const RATIOS: { label: string; v: number | 'orig' | null }[] = [
  { label: '자유', v: null },
  { label: '원본', v: 'orig' },
  { label: '1:1', v: 1 },
  { label: '4:3', v: 4 / 3 },
  { label: '3:4', v: 3 / 4 },
  { label: '16:9', v: 16 / 9 },
];
const FLIP: Record<string, string> = { '4:3': '3:4', '3:4': '4:3' };
const signed = (v: number) => {
  const n = Math.round((v - 1) * 100);
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
};

type Apply = (e: PhotoEdit | null) => void | Promise<unknown>;

export default function PhotoEditor({ photo, edit, onClose, onApply }: { photo: Photo | null; edit: PhotoEdit | null; onClose: () => void; onApply: Apply }) {
  return (
    <Modal open={!!photo} title="사진 편집" onClose={onClose} wide className="pe-modal">
      {photo ? <Body photo={photo} edit={edit} onApply={onApply} /> : null}
    </Modal>
  );
}

function Body({ photo, edit, onApply }: { photo: Photo; edit: PhotoEdit | null; onApply: Apply }) {
  const [e, setE] = useState<PhotoEdit>(edit ?? NO_EDIT);
  const [saving, setSaving] = useState(false);
  const apply = async () => {
    const r = onApply(isEdited(e) ? e : null);
    if (!r) return;
    setSaving(true);
    try {
      await r;
    } catch {
      // 알림은 부르는 쪽이 띄운다
    } finally {
      setSaving(false);
    }
  };
  const [tab, setTab] = useState<Tab>('crop');
  const [ratioKey, setRatioKey] = useState('자유');
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ h: Handle; x: number; y: number; c: Crop; rect: DOMRect } | null>(null);
  const R = rotated(photo.w, photo.h, e.rot);
  const c: Crop = e.crop ?? [0, 0, 1, 1];
  const filter = cssFilter(e) || undefined;
  const ratioOf = (key: string, rw = R.w, rh = R.h) => {
    const r = RATIOS.find((x) => x.label === key)?.v ?? null;
    return r === 'orig' ? rw / rh : r;
  };
  /** 틀 비율을 정규화(사진 폭·높이를 1로 본) 값으로 */
  const rn = (() => {
    const r = ratioOf(ratioKey);
    return r ? (r * R.h) / R.w : null;
  })();

  const pickRatio = (key: string) => {
    setRatioKey(key);
    const r = ratioOf(key);
    if (key === '원본') setE({ ...e, crop: null });
    else if (r) setE({ ...e, crop: centeredCrop(photo.w, photo.h, e.rot, r) });
  };
  const turn = () => {
    setE(rotateRight(e));
    // 돌리면 틀 비율도 눕는다: 4:3 ↔ 3:4. 짝이 없는 16:9는 자유로
    if (ratioKey === '16:9') setRatioKey('자유');
    else if (FLIP[ratioKey]) setRatioKey(FLIP[ratioKey]);
  };

  const down = (h: Handle) => (ev: PointerEvent<HTMLElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { h, x: ev.clientX, y: ev.clientY, c, rect: stage.current!.getBoundingClientRect() };
  };
  const move = (ev: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const crop = dragCrop(d.c, d.h, (ev.clientX - d.x) / d.rect.width, (ev.clientY - d.y) / d.rect.height, rn);
    setE((cur) => ({ ...cur, crop }));
  };
  const up = () => {
    drag.current = null;
  };
  const nudge = (ev: KeyboardEvent) => {
    const step = ev.shiftKey ? 0.05 : 0.01;
    const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[ev.key];
    if (!d || !e.crop) return;
    ev.preventDefault();
    setE({ ...e, crop: normCrop([e.crop[0] + d[0], e.crop[1] + d[1], e.crop[2], e.crop[3]]) });
  };

  const cropping = tab === 'crop';
  // 자르는 동안은 돌린 사진 전체와 틀을, 다른 때는 다듬은 결과를 보여 준다
  const shown = cropping ? R : { w: R.w * c[2], h: R.h * c[3] };
  return (
    <div className="pe">
      <div className="pe-view">
        <div ref={stage} className={`pe-stage${cropping ? ' is-crop' : ''}`} style={{ '--ar': shown.w / shown.h } as CSSProperties} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {cropping ? (
            <>
              <span className="pe-img">
                <img src={photo.src} alt="" draggable={false} className={e.rot % 180 ? 'is-side' : undefined} style={{ filter, transform: `translate(-50%, -50%) rotate(${e.rot}deg)` }} />
              </span>
              <div
                className="pe-crop"
                style={{ left: `${c[0] * 100}%`, top: `${c[1] * 100}%`, width: `${c[2] * 100}%`, height: `${c[3] * 100}%` }}
                onPointerDown={down('move')}
                onKeyDown={nudge}
                tabIndex={0}
                role="group"
                aria-label="자르기 틀: 끌어서 옮기고 모서리로 크기를 바꿔요"
              >
                {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                  <i key={h} className={`pe-h pe-${h}`} data-h={h} onPointerDown={down(h)} aria-hidden="true" />
                ))}
              </div>
            </>
          ) : (
            <EditedImg src={photo.src} w={photo.w} h={photo.h} edit={isEdited(e) ? e : null} />
          )}
        </div>
      </div>

      <div className="pe-side">
        <div className="pe-tabs" role="tablist" aria-label="편집 도구">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-on' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="pe-panel" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label}>
          {tab === 'crop' ? (
            <div className="pe-croprow">
              <button type="button" className="chip pe-turn" onClick={turn}>
                ↻ 돌리기
              </button>
              <div className="pe-ratios" role="radiogroup" aria-label="자르기 비율">
                {RATIOS.map((r) => (
                  <button key={r.label} type="button" className="chip" role="radio" aria-checked={ratioKey === r.label} onClick={() => pickRatio(r.label)}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          ) : tab === 'filter' ? (
            <div className="pe-filters" role="radiogroup" aria-label="필터">
              {FILTERS.map((f) => (
                <button key={f.id || 'none'} type="button" role="radio" aria-checked={e.f === f.id} onClick={() => setE({ ...e, f: f.id })}>
                  <img src={photo.thumb} alt="" style={{ filter: cssFilter({ ...NO_EDIT, f: f.id }) || undefined }} />
                  <span>{f.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="pe-adjust">
              {ADJUST.map((a) => (
                <label key={a.key} className="pe-slider">
                  <span>{a.label}</span>
                  <input type="range" min={a.min} max={a.max} step={0.01} value={e[a.key]} onChange={(ev) => setE({ ...e, [a.key]: Number(ev.target.value) })} />
                  <output>{signed(e[a.key])}</output>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="pe-foot">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={!isEdited(e)}
            onClick={() => {
              setE(NO_EDIT);
              setRatioKey('자유');
            }}
          >
            원래대로
          </button>
          <button type="button" className="btn btn--solid" onClick={apply} disabled={saving} aria-busy={saving || undefined}>
            {saving ? '저장하는 중…' : '적용'}
          </button>
        </div>
      </div>
    </div>
  );
}
