'use client';
// 한꺼번에 넣은 사진: 아래로 쌓지 않고 한 줄 슬라이드로. 손가락으로 옆으로 넘기고(scroll-snap), 아래 ‹ 2 / 4 ›로도 넘긴다.
// 읽기 페이지와 쓰기 화면이 같이 쓴다 (쓰기 화면은 사진마다 ✎·✕가 붙은 figure를 넘긴다).
// ar: 사진 틀의 가로/세로. 묶음에서 가장 세로로 긴 사진에 맞춰(너무 길면 화면 높이까지) 모든 사진이 같은 틀 안에 들어간다
import { Children, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const GAP = 12;

export default function PhotoSlides({ ar, children }: { ar: number; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const n = Children.count(children);
  const [at, setAt] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const sync = () => setAt(Math.min(n - 1, Math.max(0, Math.round(el.scrollLeft / (el.clientWidth + GAP)))));
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    return () => el.removeEventListener('scroll', sync);
  }, [n]);

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const k = Math.min(n - 1, Math.max(0, i));
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: k * (el.clientWidth + GAP), behavior: smooth ? 'smooth' : 'auto' });
  };

  return (
    <div className="rv-slides" role="group" aria-roledescription="슬라이드" aria-label={`사진 ${n}장`} style={{ '--run-ar': ar } as CSSProperties}>
      <div ref={track} className="rv-slides-track" tabIndex={0} aria-label="옆으로 넘겨 보기">
        {children}
      </div>
      <div className="rv-slides-nav">
        <button type="button" className="rv-slides-btn" aria-label="앞 사진" disabled={at === 0} onClick={() => go(at - 1)}>
          ‹
        </button>
        <span className="rv-slides-count" aria-live="polite">
          {at + 1} / {n}
        </span>
        <button type="button" className="rv-slides-btn" aria-label="다음 사진" disabled={at === n - 1} onClick={() => go(at + 1)}>
          ›
        </button>
      </div>
    </div>
  );
}
