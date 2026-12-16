'use client';
// 여행기를 쓰면서 곁에 두고 보는 일정: 날짜를 고르면 그날의 시각 · 이름. 장소·메모가 있는 줄은 누르면 펼쳐진다.
// 쓰던 자리를 떠나 위의 일정까지 굴려 올라가지 않게 (넓은 화면은 글 옆 칸, 좁은 화면은 도구 줄 아래 · TripReviews)
import { useMemo, useState } from 'react';
import type { Item, Plan } from '@/lib/types';
import { dayColor } from './util';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const dayKey = (id: string) => `sdt:rv-day:${id}`;

/** 날짜 칩 글자: "12.6 토" (날짜를 안 정한 계획은 "1일차") */
function dayText(plan: Pick<Plan, 'target'>, day: number) {
  if (!plan.target) return `${day}일차`;
  const d = new Date(plan.target + 'T00:00:00');
  d.setDate(d.getDate() + day - 1);
  return `${d.getMonth() + 1}.${d.getDate()} ${DOW[d.getDay()]}`;
}

/** 날짜가 정해진 일정이 하나라도 있는지 (없으면 도구 줄에 '일정'을 두지 않는다) */
export const hasDated = (plan: Pick<Plan, 'days'>, items: Item[]) => items.some((it) => it.day != null && it.day >= 1 && it.day <= plan.days);

export default function ItinPeek({ plan, items }: { plan: Plan; items: Item[] }) {
  const byDay = useMemo(() => {
    const m = new Map<number, Item[]>();
    for (const it of items) if (it.day != null && it.day >= 1 && it.day <= plan.days) m.set(it.day, [...(m.get(it.day) || []), it]);
    m.forEach((l) => l.sort((a, b) => a.order - b.order));
    return m;
  }, [items, plan.days]);
  const days = Array.from({ length: plan.days }, (_, i) => i + 1);
  // 고른 날짜는 이 기기에 기억한다 (하루씩 차례로 써 내려가니 다음에 열어도 그날부터)
  const [day, setDay] = useState(() => {
    try {
      const v = Number(localStorage.getItem(dayKey(plan.id)));
      if (v >= 1 && v <= plan.days) return v;
    } catch {}
    return days.find((d) => byDay.has(d)) ?? 1;
  });
  const [open, setOpen] = useState<string | null>(null);
  const pick = (d: number) => {
    setDay(d);
    setOpen(null);
    try {
      localStorage.setItem(dayKey(plan.id), String(d));
    } catch {}
  };
  const list = byDay.get(day) || [];

  return (
    <div className="ip" style={{ '--dc': dayColor(day) } as React.CSSProperties}>
      {plan.days > 1 ? (
        <div className="ip-days" role="group" aria-label="일정 날짜">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              className="ip-day"
              aria-pressed={d === day}
              style={{ '--dc': dayColor(d) } as React.CSSProperties}
              onClick={() => pick(d)}
            >
              {dayText(plan, d)}
            </button>
          ))}
        </div>
      ) : null}
      {/* 날짜를 바꾸면 목록을 새로 그려 맨 위부터 */}
      <ol key={day} className="ip-list" aria-label={`${dayText(plan, day)} 일정`}>
        {list.length ? (
          list.map((it) => {
            const place = it.place && it.place.name !== it.title ? it.place.name : '';
            const more = !!(place || it.memo);
            const on = open === it.id;
            const line = (
              <>
                <span className="ip-time mono">{it.time || (it.end ? `~${it.end}` : '')}</span>
                <span className="ip-title">
                  {it.title}
                  {it.tag === 'maybe' ? <small className="ip-tag">선택</small> : null}
                </span>
              </>
            );
            return (
              <li key={it.id} className={`ip-row k-${it.kind}${it.tag === 'maybe' ? ' is-maybe' : ''}${on ? ' is-on' : ''}`}>
                {more ? (
                  <button type="button" className="ip-line" aria-expanded={on} onClick={() => setOpen(on ? null : it.id)}>
                    {line}
                  </button>
                ) : (
                  <div className="ip-line">{line}</div>
                )}
                {on ? (
                  <div className="ip-more">
                    {place ? <p>📍 {place}</p> : null}
                    {it.memo ? <p className="ip-memo">{it.memo}</p> : null}
                  </div>
                ) : null}
              </li>
            );
          })
        ) : (
          <li className="ip-empty faint">이날 적은 일정이 없어요</li>
        )}
      </ol>
    </div>
  );
}
