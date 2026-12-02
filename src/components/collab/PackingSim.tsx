'use client';
// 짐 싸기 연습: 물건을 끌어다 기내 가방이나 캐리어(위탁수하물)에 넣으면 규정대로 바로 판정한다 (✓ 괜찮아요 · ! 조건 · ✕ 안 돼요).
// 사람마다 자기 짐을 싸니 이 브라우저에만 저장한다 (계획에는 남기지 않는다).
// 끌기는 포인터 이벤트로 (휴대폰 손가락도). 끌지 않고 물건을 눌러 고른 뒤 가방을 눌러도 된다 (키보드도).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Plan } from '@/lib/types';
import { ALLOWANCE, BAG_LABEL, ITEMS, ITEM_GROUPS, judge, RULESET, type Bag, type ItemDef, type Verdict } from '@/lib/baggage';

type Packed = Record<Bag, string[]>;
const EMPTY: Packed = { carry: [], checked: [] };
const keyOf = (id: string) => `sdt:pack:${id}`;
const MARK: Record<Verdict, string> = { ok: '✓', cond: '!', no: '✕' };
const WORD: Record<Verdict, string> = { ok: '괜찮아요', cond: '조건 있음', no: '안 돼요' };
/** 가방 안(휴대폰에서는 반쪽 폭)에서는 이름의 괄호 부분을 작은 둘째 줄로: '위스키 (24~70%)' → 위스키 / 24~70% */
const splitName = (n: string): [string, string] => {
  const m = n.match(/^(.*?) \((.*)\)$/);
  // 가운뎃점 뒤에서 줄이 바뀔 수 있게 (노트북·태블릿)
  const soft = (t: string) => t.replace(/·/g, '·\u200b');
  return m ? [soft(m[1]), soft(m[2])] : [soft(n), ''];
};

export default function PackingSim({ plan }: { plan: Plan }) {
  const [packed, setPacked] = useState<Packed>(EMPTY);
  const [picked, setPicked] = useState<string | null>(null);
  // 가방 아래 한 칸에 보여 줄 물건: 방금 넣은 것, 또는 가방 안에서 누른 것
  // (가방 안에서 펼치면 휴대폰의 반쪽 폭에 끼고, 서랍이 아래로 밀려 다음 물건을 끌기 어렵다)
  const [focus, setFocus] = useState<{ id: string; bag: Bag } | null>(null);
  const [drag, setDrag] = useState<{ id: string; from: Bag | null; x: number; y: number; over: Bag | 'tray' | null } | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(keyOf(plan.id)) || 'null');
      if (v && Array.isArray(v.carry) && Array.isArray(v.checked)) setPacked({ carry: v.carry.filter((x: string) => ITEMS[x]), checked: v.checked.filter((x: string) => ITEMS[x]) });
    } catch {}
    loaded.current = true;
  }, [plan.id]);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(keyOf(plan.id), JSON.stringify(packed));
    } catch {}
  }, [packed, plan.id]);

  const where = (id: string): Bag | null => (packed.carry.includes(id) ? 'carry' : packed.checked.includes(id) ? 'checked' : null);
  const put = (id: string, to: Bag | null) => {
    setPacked((p) => {
      const next: Packed = { carry: p.carry.filter((x) => x !== id), checked: p.checked.filter((x) => x !== id) };
      if (to) next[to] = [...next[to], id];
      return next;
    });
    setPicked(null);
    setFocus(to ? { id, bag: to } : null);
  };

  /* ---------- 끌기 (마우스·손가락) ----------
     마우스: 6px 넘게 움직이면 끌기. 손가락: 살짝 길게(0.22초) 누르면 끌기, 그 전에 움직이면 그냥 화면 스크롤 */
  const zoneAt = (x: number, y: number): Bag | 'tray' | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-zone]');
    return (el?.dataset.zone as Bag | 'tray' | undefined) ?? null;
  };
  const live = useRef<{ id: string; from: Bag | null; x: number; y: number; pointer: number; touch: boolean; armed: boolean; timer: number } | null>(null);
  const onDown = (e: React.PointerEvent, id: string, from: Bag | null) => {
    if (e.button !== 0) return;
    const touch = e.pointerType !== 'mouse';
    // 마우스로 끌 때 글자가 같이 선택되지 않게
    if (!touch) e.preventDefault();
    const s = { id, from, x: e.clientX, y: e.clientY, pointer: e.pointerId, touch, armed: false, timer: 0 };
    if (touch)
      s.timer = window.setTimeout(() => {
        if (live.current !== s) return;
        s.armed = true;
        navigator.vibrate?.(12);
        setDrag({ id, from, x: s.x, y: s.y, over: zoneAt(s.x, s.y) });
      }, 220);
    live.current = s;
  };
  useEffect(() => {
    const end = () => {
      const s = live.current;
      if (s) clearTimeout(s.timer);
      live.current = null;
    };
    const move = (e: PointerEvent) => {
      const s = live.current;
      if (!s || e.pointerId !== s.pointer) return;
      const far = Math.hypot(e.clientX - s.x, e.clientY - s.y) > (s.touch ? 8 : 6);
      if (!s.armed) {
        if (!far) return;
        // 손가락: 길게 누르기 전에 움직였으면 스크롤하려던 것
        if (s.touch) return end();
        s.armed = true;
      }
      // 화면 끝 가까이 끌면 조금씩 스크롤 (가방이 화면 밖에 있어도 넣을 수 있게)
      if (e.clientY < 80) window.scrollBy(0, -16);
      else if (e.clientY > window.innerHeight - 80) window.scrollBy(0, 16);
      setDrag({ id: s.id, from: s.from, x: e.clientX, y: e.clientY, over: zoneAt(e.clientX, e.clientY) });
    };
    const up = (e: PointerEvent) => {
      const s = live.current;
      if (!s || e.pointerId !== s.pointer) return;
      end();
      if (!s.armed) return;
      const z = zoneAt(e.clientX, e.clientY);
      setDrag(null);
      // 끌고 난 뒤 따라오는 click은 무시
      const stop = (ev: Event) => ev.stopPropagation();
      window.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
      if (z === 'carry' || z === 'checked') put(s.id, z);
      else if (z === 'tray') put(s.id, null);
    };
    const cancel = () => {
      end();
      setDrag(null);
    };
    // 끄는 중에는 화면이 같이 스크롤되지 않게 (손가락)
    const hold = (e: TouchEvent) => {
      if (live.current?.armed) e.preventDefault();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', hold, { passive: false });
    return () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', hold);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- 판정 ---------- */
  const results = useMemo(
    () => (['carry', 'checked'] as Bag[]).flatMap((bag) => packed[bag].map((id) => ({ bag, id, ...judge(id, bag) }))),
    [packed]
  );
  const bad = results.filter((r) => r.verdict === 'no');
  const cond = results.filter((r) => r.verdict === 'cond');
  const left = Object.keys(ITEMS).filter((id) => !where(id));
  // 기내에 들고 갈 수 있는 액체만 센다 (못 드는 큰 병은 따로 ✕로 알려 준다)
  const liquids = packed.carry.filter((id) => ITEMS[id].liquid && ITEMS[id].carry !== 'no').length;

  const chip = (it: ItemDef, from: Bag | null) => {
    const r = from ? judge(it.id, from) : null;
    const shown = !!from && focus?.id === it.id && focus.bag === from;
    return (
      <li key={it.id} className={`pk-item${r ? ` v-${r.verdict}` : ''}${picked === it.id ? ' is-picked' : ''}${drag?.id === it.id ? ' is-dragging' : ''}`}>
        <button
          type="button"
          className="pk-chip"
          data-cursor-hide
          onPointerDown={(e) => onDown(e, it.id, from)}
          onClick={() => (from ? setFocus(shown ? null : { id: it.id, bag: from }) : setPicked(picked === it.id ? null : it.id))}
          aria-pressed={!from ? picked === it.id : undefined}
          aria-expanded={from ? shown : undefined}
          aria-controls={from ? 'pk-detail' : undefined}
          aria-label={from && r ? `${it.name}: ${BAG_LABEL[from]}에 ${WORD[r.verdict]}` : `${it.name} 고르기`}
        >
          <span className="pk-ico" aria-hidden="true">
            {it.icon}
          </span>
          {from ? (
            <span className="pk-name">
              {splitName(it.name)[0]}
              {splitName(it.name)[1] ? <small className="pk-sub faint">{splitName(it.name)[1]}</small> : null}
            </span>
          ) : (
            <span className="pk-name">{it.name}</span>
          )}
          {r ? (
            <span className="pk-mark" aria-hidden="true">
              {MARK[r.verdict]}
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  const bagBox = (bag: Bag) => (
    <div
      className={`pk-bag bag-${bag}${drag?.over === bag ? ' is-over' : ''}${picked ? ' is-target' : ''}`}
      data-zone={bag}
      role="group"
      aria-label={`${BAG_LABEL[bag]} · ${packed[bag].length}개`}
      onClick={(e) => {
        if (picked && !(e.target as HTMLElement).closest('.pk-item')) put(picked, bag);
      }}
    >
      <header className="pk-bag-head">
        <span className="pk-bag-ico" aria-hidden="true">
          {bag === 'carry' ? '🎒' : '🧳'}
        </span>
        <div>
          <b>{BAG_LABEL[bag]}</b>
          <small className="faint">{ALLOWANCE[bag]}</small>
        </div>
        {picked ? (
          <button type="button" className="btn btn--sm btn--solid pk-here" onClick={() => put(picked, bag)}>
            여기에 넣기
          </button>
        ) : null}
      </header>
      {packed[bag].length ? (
        <ul className="pk-list" role="list">
          {packed[bag].map((id) => chip(ITEMS[id], bag))}
        </ul>
      ) : (
        <p className="pk-empty faint">여기로 끌어다 놓으세요</p>
      )}
      {bag === 'carry' && liquids ? (
        <p className="pk-pouch">
          <span aria-hidden="true">👝</span> 액체 {liquids}개 · 모두 1L 지퍼백 하나에
        </p>
      ) : null}
    </div>
  );

  const dragging = drag ? ITEMS[drag.id] : null;
  return (
    <section className="container plan-pack" id="packing" aria-label="짐 싸기 연습">
      <header className="sec-head">
        <div>
          <p className="eyebrow">짐 싸기 · {RULESET.title}</p>
          <h2>
            Pack <em>check</em>
          </h2>
        </div>
        {results.length ? (
          <p className={`pk-result${bad.length ? ' is-bad' : cond.length ? ' is-cond' : ' is-ok'}`} aria-live="polite">
            {bad.length ? `✕ 고칠 것 ${bad.length}개` : cond.length ? `! 조건 확인 ${cond.length}개` : '✓ 모두 괜찮아요'}
          </p>
        ) : null}
      </header>

      <div className="pk-bags">
        {bagBox('carry')}
        {bagBox('checked')}
      </div>
      {focus && where(focus.id) === focus.bag
        ? (() => {
            const it = ITEMS[focus.id];
            const r = judge(focus.id, focus.bag);
            const other: Bag = focus.bag === 'carry' ? 'checked' : 'carry';
            const canMove = judge(focus.id, other).verdict !== 'no';
            return (
              <div id="pk-detail" className={`pk-detail v-${r.verdict}`} role="status" aria-live="polite">
                <span className="pk-mark" aria-hidden="true">
                  {MARK[r.verdict]}
                </span>
                <div className="pk-detail-text">
                  <p>
                    <b>
                      {it.name} · {BAG_LABEL[focus.bag]}: {WORD[r.verdict]}
                    </b>
                  </p>
                  <p>{r.note}</p>
                  {r.move ? <p className="pk-move">→ {r.move}</p> : null}
                  <p className="pk-src faint">
                    {r.sources.map((s, i) => (
                      <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" className="link-u">
                        {s.label}
                      </a>
                    ))}
                  </p>
                </div>
                <div className="pk-detail-acts">
                  {canMove ? (
                    <button type="button" className={`btn btn--sm${r.verdict === 'no' ? ' btn--solid' : ''}`} onClick={() => put(focus.id, other)}>
                      {other === 'checked' ? '캐리어로 옮기기' : '기내로 옮기기'}
                    </button>
                  ) : null}
                  <button type="button" className={canMove || r.verdict !== 'no' ? 'link-u faint' : 'btn btn--sm btn--solid'} onClick={() => put(focus.id, null)}>
                    빼기
                  </button>
                </div>
              </div>
            );
          })()
        : null}
      <p className="pk-allow faint">
        <span>기내: {ALLOWANCE.carry}</span>
        <span>캐리어: {ALLOWANCE.checked}</span>
      </p>

      <div className={`pk-tray${drag?.over === 'tray' ? ' is-over' : ''}`} data-zone="tray">
        <p className="pk-tray-hint faint">{picked ? `'${ITEMS[picked].name}'을(를) 넣을 가방을 누르세요` : '물건을 가방으로 끌어다 놓거나, 눌러서 고른 뒤 가방을 누르세요'}</p>
        {ITEM_GROUPS.map((g) => {
          const list = g.items.filter((id) => left.includes(id));
          if (!list.length) return null;
          return (
            <div key={g.name} className="pk-group">
              <h3 className="mono">{g.name}</h3>
              <ul className="pk-list" role="list">
                {list.map((id) => chip(ITEMS[id], null))}
              </ul>
            </div>
          );
        })}
        {!left.length ? <p className="faint">모든 물건을 담았어요</p> : null}
      </div>

      <p className="pk-note faint">
        {RULESET.note}{' '}
        <button type="button" className="link-u" onClick={() => {
            if (!confirm('담은 물건을 모두 비울까요?')) return;
            setPacked(EMPTY);
            setFocus(null);
          }}>
          비우기
        </button>
      </p>

      {dragging && drag ? (
        <div className="pk-ghost" style={{ transform: `translate3d(${drag.x}px, ${drag.y}px, 0)` }} aria-hidden="true">
          <span>{dragging.icon}</span> {dragging.name}
        </div>
      ) : null}
    </section>
  );
}
