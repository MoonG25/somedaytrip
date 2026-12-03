'use client';
// 여행 중 첫 화면: 오늘 · 다음 일정 한 칸 (기장·승객 모두, 탑승권 위).
// 고르는 규칙은 plans-lib의 nextUp(여행지 시간대 기준). 가는 방법·길찾기는 일정 화면과 같은 GO·googleDirections.
// 시각은 처음엔 서버가 그린 때로 맞추고(하이드레이션이 어긋나지 않게), 그 뒤 PlanShell의 새로 고침과 같은 30초마다 다시 잰다.
import { useEffect, useState } from 'react';
import type { GoMode, Item, Plan } from '@/lib/types';
import { nextUp } from '@/blog/plans-lib.js';
import { GO } from '@/lib/proposals';
import { googleDirections } from '@/lib/links';
import { dayColor, dayLabel } from './util';

export default function TodayNext({ plan, items, now: first }: { plan: Plan; items: Item[]; now: number }) {
  const [now, setNow] = useState(first);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const iv = setInterval(tick, 30000);
    // 휴대폰을 다시 켜서 보면 바로 다시 잰다
    const onShow = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);

  const n = nextUp(items, plan, now);
  if (!n) return null;
  const dl = dayLabel(plan, n.day);
  const style = { '--dc': dayColor(n.day) } as React.CSSProperties;
  const head = (
    <>
      <span className="today-dot" aria-hidden="true" />
      <span className="mono">{dl.code}</span> · {dl.text}
    </>
  );
  const all = (
    <a className="today-all link-u" href={`#day-${n.day}`}>
      오늘 일정 전체 ↓
    </a>
  );

  const it = n.next;
  if (!it)
    return (
      <p className="container today-line" style={style}>
        {head} · {n.ended ? '오늘 일정 끝' : '오늘 일정 없음'}
        {n.ended ? <> · {all}</> : null}
      </p>
    );

  const g = it.go ? GO[it.go as Exclude<GoMode, ''>] : null;
  const dir = g && n.from?.place && it.place && it.go !== 'flight' ? googleDirections(n.from.place, it.place, g.gmode) : null;
  const memo = it.memo.split('\n')[0].trim();
  return (
    <section className="container today-wrap" aria-label="오늘 다음 일정">
      <div className="today" style={style}>
        <p className="today-day">{head}</p>
        <p className="today-when">
          <span className="eyebrow">다음</span>
          {it.time ? (
            <b className="mono">
              {it.time}
              {it.end ? `–${it.end}` : ''}
            </b>
          ) : null}
        </p>
        <h2 className="today-title">{it.title}</h2>
        {memo ? <p className="today-memo">{memo}</p> : null}
        {g ? (
          <p className="today-go">
            <span>
              {g.icon} {g.label}
            </span>
            {dir ? (
              <a className="btn btn--sm btn--solid" href={dir} target="_blank" rel="noopener noreferrer" aria-label={`${it.title}까지 구글 길찾기`}>
                길찾기
              </a>
            ) : null}
          </p>
        ) : null}
        <p className="today-foot">
          {n.after ? (
            <span className="today-after">
              <span className="faint">그다음</span> {n.after.time ? <span className="mono">{n.after.time} </span> : null}
              {n.after.title}
            </span>
          ) : (
            <span />
          )}
          {all}
        </p>
      </div>
    </section>
  );
}
