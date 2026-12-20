// 폴드(접음·펼침): 한꺼번에 넣은 사진은 아래로 쭉 쌓이지 않고 한 줄 슬라이드 — 쓰는 화면과 읽기 페이지 모두.
// 가로·세로·와이드 사진이 섞여도 같은 높이의 틀 안에 들어가고, 손가락으로 넘기거나 ‹ ›로 넘긴다
import { mkdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { test, expect, createPlan, finishTrip, makeJpeg, collectErrors, openWriter, publish } from './fixtures';

const OUT = 'e2e/out/review-slides-1220';
mkdirSync(OUT, { recursive: true });

/** 손가락으로 누른다 (붙어 있는 칸 안의 것도 화면을 굴리지 않고) */
const finger = async (page: Page, l: Locator) => {
  const b = (await l.boundingBox())!;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};

/** 슬라이드 한 줄이 쌓이지 않았는지: 사진이 모두 같은 줄(같은 위), 틀 높이가 같고, 사진이 틀 밖으로 나가지 않는다 */
async function oneRow(slides: Locator, n: number) {
  const figs = slides.locator('figure');
  await expect(figs).toHaveCount(n);
  const track = (await slides.locator('.rv-slides-track').boundingBox())!;
  const tops = new Set<number>();
  const heights = new Set<number>();
  for (let i = 0; i < n; i++) {
    const f = (await figs.nth(i).boundingBox())!;
    tops.add(Math.round(f.y));
    expect(Math.abs(f.width - track.width)).toBeLessThan(1.5);
    const box = (await figs.nth(i).locator('.rv-slide-box').boundingBox())!;
    heights.add(Math.round(box.height));
    const img = (await figs.nth(i).locator('img').first().boundingBox())!;
    expect(img.height).toBeLessThanOrEqual(box.height + 1);
    expect(img.width).toBeLessThanOrEqual(box.width + 1);
  }
  expect(tops.size).toBe(1);
  expect(heights.size).toBe(1);
  // 세 장을 아래로 쌓았다면 틀 높이의 세 배쯤 — 한 줄이면 틀 하나 + 넘기기 줄
  const all = (await slides.boundingBox())!;
  expect(all.height).toBeLessThan([...heights][0] * 1.6 + 60);
}

test('한꺼번에 넣은 사진 세 장: 쓰는 화면·읽기 페이지에서 한 줄 슬라이드, 넘기면 2 / 3', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const errs = collectErrors(page);
  const { url, id } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-title-in').fill('사진 세 장');
  const first = page.locator('.rv-seg').first();
  await first.fill('아사쿠사에서.');
  await first.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  });
  await finger(page, page.locator('.wr-tools').getByRole('button', { name: '사진' }));
  // 가로 · 세로 · 와이드를 한꺼번에
  await page.locator('.rv-up input').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#e66', 800, 600) },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#69c', 600, 800) },
    { name: 'c.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#5b5', 960, 540) },
  ]);
  const w = page.locator('.wr .rv-slides');
  await expect(w).toHaveCount(1);
  await expect(w.locator('.rv-fig:not(.is-pending) img')).toHaveCount(3);
  await expect(page.locator('.wr .rv-body > figure')).toHaveCount(0);
  await finger(page, page.locator('.wr-tools').getByRole('button', { name: '사진' }));
  await expect(page.locator('.rv-picker')).toHaveCount(0);
  await w.scrollIntoViewIfNeeded();
  await oneRow(w, 3);
  await expect(w.locator('.rv-slides-count')).toHaveText('1 / 3');
  // 사진마다 ✎ 편집 · ✕ 빼기가 붙어 있다
  await expect(w.locator('.rv-fig').first().getByRole('button', { name: /사진 편집/ })).toBeVisible();
  await expect(w.locator('.rv-fig').first().getByRole('button', { name: /사진 빼기/ })).toBeVisible();
  await finger(page, w.getByRole('button', { name: '다음 사진' }));
  await expect(w.locator('.rv-slides-count')).toHaveText('2 / 3');
  await expect(w.locator('figure').nth(1)).toBeInViewport({ ratio: 0.9 });
  await page.screenshot({ path: `${OUT}/${info.project.name}-write.png` });

  await publish(page);
  // 저장한 본문은 예전 규칙 그대로: 사진 줄이 빈 줄 하나씩 두고 붙어 있다
  const saved = await page.evaluate(async (pid) => (await (await fetch(`/api/p/${pid}/reviews`)).json()).reviews.find((r: { mine?: boolean }) => r.mine).body as string, id);
  expect(saved).toMatch(/^아사쿠사에서\.(\n\n\[\[사진:[\w-]+[^\]]*\]\]){3}$/);

  const r = page.locator('.rv-article .rv-slides');
  await expect(r).toHaveCount(1);
  await expect(page.locator('.rv-article > figure')).toHaveCount(0);
  await r.scrollIntoViewIfNeeded();
  await oneRow(r, 3);
  await expect(r.locator('.rv-slides-count')).toHaveText('1 / 3');
  await expect(r.getByRole('button', { name: '앞 사진' })).toBeDisabled();
  // 손가락으로 왼쪽으로 쓸어 넘긴 것처럼 (scroll-snap이 다음 장에 맞춘다)
  await r.locator('.rv-slides-track').evaluate((el) => el.scrollBy({ left: el.clientWidth * 0.7 }));
  await expect(r.locator('.rv-slides-count')).toHaveText('2 / 3');
  await finger(page, r.getByRole('button', { name: '다음 사진' }));
  await expect(r.locator('.rv-slides-count')).toHaveText('3 / 3');
  await expect(r.locator('figure').nth(2)).toBeInViewport({ ratio: 0.9 });
  await expect(r.getByRole('button', { name: '다음 사진' })).toBeDisabled();
  // 부드럽게 넘어가는 중이 아니라 다 넘어간 뒤: 마지막 장이 칸에 꼭 맞고(잘리지 않고) 둥근 모서리까지 보인다
  await r.locator('.rv-slides-track').evaluate((el) => new Promise<void>((ok) => {
    const t0 = performance.now();
    const tick = () => (Math.abs(el.scrollLeft - (el.scrollWidth - el.clientWidth)) < 1 || performance.now() - t0 > 3000 ? ok() : requestAnimationFrame(tick));
    tick();
  }));
  const tr = (await r.locator('.rv-slides-track').boundingBox())!;
  const last = (await r.locator('figure').nth(2).locator('img').boundingBox())!;
  expect(last.x).toBeGreaterThanOrEqual(tr.x - 0.5);
  expect(last.x + last.width).toBeLessThanOrEqual(tr.x + tr.width + 0.5);
  // 페이지가 옆으로 밀리지 않는다
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${OUT}/${info.project.name}-read.png` });
  expect(errs).toEqual([]);
});
