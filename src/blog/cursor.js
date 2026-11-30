// 자체 커서: 비행기. 코끝이 마우스가 가리키는 점이고, 움직이면 가는 방향으로 기수를 돌리며 비행운을 남긴다.
// 멈추면 화살표 커서처럼 왼쪽 위를 향한다. 누를 수 있는 곳에서는 코끝 둘레에 고리가 번지고, [data-cursor="라벨"]에서는 이름표가 뜬다.
import { $, lerp, finePointer, reducedMotion } from './util.js';

/** 쉬는 자세: 화살표 커서처럼 왼쪽 위 (비행기 그림은 위를 본다) */
const REST = -45;
/** 비행운 한 점을 남기는 간격(px)과 꼬리까지의 길이(px) */
const PUFF_EVERY = 13;
const TAIL = 23;

export function initCursor() {
  if (!finePointer() || reducedMotion()) return;
  const root = $('.cursor');
  const plane = $('.cursor-plane', root);
  const ring = $('.cursor-ring', root);
  const label = $('.cursor-label', root);
  const trail = $('.cursor-trail', root);
  if (!root || !plane || !ring) return;
  // 한 번만 켠다 (개발 모드는 효과를 두 번 돌린다: 듣는 쪽이 겹치면 비행운이 두 배로 남는다)
  if (root.dataset.on) return;
  root.dataset.on = '1';
  document.documentElement.classList.add('has-cursor');
  root.classList.add('hidden');

  const pos = { x: innerWidth / 2, y: innerHeight / 2 };
  const ringPos = { ...pos };
  let shown = false;
  // 누르면 고리가 제자리에서 살짝 줄어든다. 위치 transform 안에서 함께 계산해야
  // 크기 변화가 위치까지 줄이지 않는다 (CSS scale을 따로 주면 화면 왼쪽 위로 끌려감)
  let pressed = false;
  let ringScale = 1;
  let raf = 0;
  const wake = () => (raf ||= requestAnimationFrame(loop));

  // 기수 방향(도). 가까운 쪽으로 돌도록 한 바퀴 넘는 값도 그대로 둔다
  let angle = REST;
  let heading = REST;
  let movedAt = 0;
  const turnTo = (deg) => {
    heading += ((((deg - heading) % 360) + 540) % 360) - 180;
  };

  // 비행운: 작은 점 몇 개를 돌려 쓴다
  const puffs = Array.from({ length: 18 }, () => trail?.appendChild(document.createElement('i'))).filter(Boolean);
  let puffAt = 0;
  let since = 0;
  const puff = () => {
    const el = puffs[puffAt++ % puffs.length];
    if (!el || root.classList.contains('hidden') || root.classList.contains('label')) return;
    const rad = (angle * Math.PI) / 180;
    // 꼬리 = 코끝에서 기수 반대쪽으로
    const x = pos.x - Math.sin(rad) * TAIL;
    const y = pos.y + Math.cos(rad) * TAIL;
    el.animate(
      [
        { transform: `translate3d(${x}px, ${y}px, 0) scale(0.7)`, opacity: 0.7 },
        { transform: `translate3d(${x}px, ${y}px, 0) scale(2.6)`, opacity: 0 },
      ],
      { duration: 700, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }
    );
  };

  // 올린 요소에 따라: 누를 수 있는 곳은 고리가 번지고, 입력칸·지도처럼 기본 커서를 쓰는 곳에서는 숨는다
  // (이 숨김 목록은 components.css의 커서 규칙 :not 목록과 같아야 한다)
  let over = null;
  const look = (target) => {
    if (target === over) return;
    over = target;
    const t = target?.closest?.('[data-cursor], a, button, [role="button"], label, summary, select');
    const text = t?.closest('[data-cursor]')?.dataset.cursor;
    root.classList.toggle('hover', !!t && !text);
    root.classList.toggle('label', !!text);
    if (text) label.textContent = text;
    const hide = target?.closest?.('input, textarea, .leaflet-container, canvas.drawable, [data-cursor-hide]');
    root.classList.toggle('hidden', !!hide);
  };

  const place = () => {
    plane.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) rotate(${angle.toFixed(1)}deg)`;
  };

  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      const dx = e.clientX - pos.x;
      const dy = e.clientY - pos.y;
      pos.x = e.clientX;
      pos.y = e.clientY;
      if (!shown) {
        ringPos.x = pos.x;
        ringPos.y = pos.y;
        shown = true;
      } else {
        const d = Math.hypot(dx, dy);
        // 조금이라도 분명히 움직였을 때만 방향을 바꾼다 (떨림에 기수가 흔들리지 않게)
        if (d > 1.5) {
          turnTo((Math.atan2(dx, -dy) * 180) / Math.PI);
          movedAt = performance.now();
        }
        since += d;
        if (since >= PUFF_EVERY) {
          since = 0;
          puff();
        }
      }
      // 움직일 때마다 다시 본다: 창이 닫히거나 밑의 요소가 바뀐 뒤에도 숨김 상태가 남지 않게
      look(e.target);
      place();
      wake();
    },
    { passive: true }
  );
  document.addEventListener('pointerleave', () => {
    over = null;
    root.classList.add('hidden');
  });
  addEventListener('pointerdown', () => {
    pressed = true;
    root.classList.add('down');
    wake();
  });
  addEventListener('pointerup', () => {
    pressed = false;
    root.classList.remove('down');
    wake();
  });
  document.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && look(e.target));

  function loop() {
    // 잠깐 멈추면 쉬는 자세로 돌아온다
    const resting = performance.now() - movedAt > 260;
    if (resting) turnTo(REST);
    angle = lerp(angle, heading, resting ? 0.12 : 0.28);
    place();
    ringPos.x = lerp(ringPos.x, pos.x, 0.18);
    ringPos.y = lerp(ringPos.y, pos.y, 0.18);
    const scaleTarget = pressed ? 0.82 : 1;
    ringScale = lerp(ringScale, scaleTarget, 0.25);
    ring.style.transform = `translate3d(${ringPos.x}px, ${ringPos.y}px, 0) scale(${ringScale.toFixed(3)})`;
    const settled =
      resting && Math.abs(angle - heading) < 0.3 && Math.abs(ringPos.x - pos.x) < 0.1 && Math.abs(ringPos.y - pos.y) < 0.1 && Math.abs(ringScale - scaleTarget) < 0.002;
    raf = settled ? 0 : requestAnimationFrame(loop);
  }
  wake();
}
