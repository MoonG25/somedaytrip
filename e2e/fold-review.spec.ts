// 폴드(접음·펼침): 여행기 쓰기 페이지. 긴 글에서도 위 막대(임시저장·발행)와 아래 도구 줄이 늘 화면 안,
// 자판이 올라오면(보이는 높이가 줄면) 도구 줄이 자판 바로 위로, 사진은 쓰던 자리에 들어가 화면에 보인다
import type { Locator, Page } from '@playwright/test';
import { test, expect, createPlan, finishTrip, uploadPhoto, makeJpeg, sampleColors, seedTrip, collectErrors, openWriter, publish } from './fixtures';

/** 손가락으로 누른다 (붙어 있는 칸 안의 것도 화면을 굴리지 않고) */
const finger = async (page: Page, l: Locator) => {
  const b = (await l.boundingBox())!;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};
const tools = (p: Page) => p.locator('.wr-tools');

test('긴 글 중간에 사진 넣기: 위 막대·도구 줄이 늘 화면 안, 자판 위로 올라붙고, 넣은 사진이 그 자리에 보인다', async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  const errs = collectErrors(page);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await uploadPhoto(page, browser, '#e66', 0);
  await page.reload();
  // 여행기 칸은 계획 위쪽 (일정보다 먼저)
  expect((await page.locator('#review').boundingBox())!.y).toBeLessThan((await page.locator('#itinerary').boundingBox())!.y);
  await openWriter(page);
  const vp = page.viewportSize()!;
  const text = Array.from({ length: 60 }, (_, i) => `줄 ${String(i + 1).padStart(2, '0')} 오늘은 이런 일이 있었다.`).join('\n');
  const first = page.locator('.rv-seg').first();
  await first.fill(text);
  // 31번째 줄 앞에 커서를 두고, 그 줄이 보이게 글 칸을 굴린다
  await first.evaluate((el: HTMLTextAreaElement, at: number) => {
    el.focus();
    el.setSelectionRange(at, at);
    const sc = el.closest('.wr-scroll')!;
    sc.scrollTop = el.offsetTop + el.scrollHeight / 2 - sc.clientHeight / 2;
  }, text.indexOf('줄 31'));
  // 위 막대는 화면 맨 위, 도구 줄은 맨 아래, 페이지 자체는 굴러가지 않는다
  const bar = (await page.locator('.wr-bar').boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(-0.5);
  expect(bar.y).toBeLessThan(2);
  await expect(page.locator('.wr-bar').getByRole('button', { name: '발행' })).toBeInViewport();
  await expect(page.locator('.wr-bar').getByRole('button', { name: '임시저장' })).toBeInViewport();
  const tb = (await tools(page).boundingBox())!;
  expect(Math.abs(tb.y + tb.height - vp.height)).toBeLessThan(1.5);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // 도구 단추는 손가락 크기, 한 줄
  for (const b of await tools(page).getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(tb.height).toBeLessThan(80);
  await page.screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-write.png` });

  // 자판이 올라와 보이는 높이가 줄면(실제 자판 대신 보이는 높이를 줄여 흉내) 도구 줄이 그 바로 위에
  await page.locator('.wr').evaluate((el: HTMLElement, h: number) => el.style.setProperty('--vvh', `${h}px`), Math.round(vp.height * 0.55));
  const kb = (await tools(page).boundingBox())!;
  expect(Math.abs(kb.y + kb.height - Math.round(vp.height * 0.55))).toBeLessThan(1.5);
  await page.locator('.wr').evaluate((el: HTMLElement) => el.style.removeProperty('--vvh'));

  // 사진 단추: 아래 칸에 사진 고르기 (도구 줄 바로 위, 화면 안)
  await finger(page, tools(page).getByRole('button', { name: '사진' }));
  const pick = (await page.locator('.rv-picker').boundingBox())!;
  const tb2 = (await tools(page).boundingBox())!;
  expect(pick.y + pick.height).toBeLessThanOrEqual(tb2.y + 0.5);
  expect(pick.height).toBeLessThan(vp.height * 0.45);
  await finger(page, page.locator('.rv-picker li button').first());
  await expect(page.locator('.rv-fig img')).toHaveCount(1);
  await expect(page.locator('.rv-seg').first()).toHaveValue(/줄 30 오늘은 이런 일이 있었다\.$/);
  await expect(page.locator('.rv-seg').nth(1)).toHaveValue(/^줄 31/);
  // 넣은 사진이 글 칸 안에 보인다 (위 막대·고르기 칸에 가리지 않고)
  await expect
    .poll(async () => {
      const f = (await page.locator('.rv-fig img').boundingBox())!;
      const sc = (await page.locator('.wr-scroll').boundingBox())!;
      return f.y >= sc.y - 1 && f.y < sc.y + sc.height - 40;
    })
    .toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-photo.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // 발행하면 읽기 페이지: 블로그 글처럼, 넘침 없이
  await page.locator('.rv-title-in').fill('긴 도쿄 이야기');
  await publish(page);
  await expect(page.locator('.rv-post-head h1')).toHaveText('긴 도쿄 이야기');
  await expect(page.locator('.rv-article figure img')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-read.png` });
  await page.goto(url);
  await page.locator('#review').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.locator('#review').screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-list.png` });
  expect(errs).toEqual([]);
});

test('사진 편집 창: 도구가 화면 안에 들어오고, 모서리를 끌어 자르고, 흑백으로 바꾼다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-seg').first().fill('첫날');
  await finger(page, tools(page).getByRole('button', { name: '사진' }));
  await page.locator('.rv-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(page.locator('.rv-fig:not(.is-pending) img')).toHaveCount(1);
  await page.getByRole('button', { name: /사진 편집/ }).tap();
  const dlg = page.locator('.pe-modal[open]');
  await expect(dlg.getByRole('button', { name: '적용' })).toBeVisible();
  await dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const vp = page.viewportSize()!;
  // 창을 굴리지 않아도 사진·도구·적용 단추가 모두 화면 안에
  const inView = async (sel: string) => {
    const b = (await dlg.locator(sel).first().boundingBox())!;
    return b.y >= 0 && b.y + b.height <= vp.height && b.x >= 0 && b.x + b.width <= vp.width;
  };
  for (const sel of ['.pe-stage', '.pe-tabs', '.pe-ratios', '.pe-foot']) expect(await inView(sel), sel).toBe(true);
  // 왼쪽 위 모서리를 안쪽으로 끌면 틀이 줄어든다 (손가락 크기 손잡이)
  const st = (await dlg.locator('.pe-stage').boundingBox())!;
  const nw = (await dlg.locator('.pe-nw').boundingBox())!;
  expect(nw.width).toBeGreaterThanOrEqual(44);
  await page.mouse.move(nw.x + nw.width / 2, nw.y + nw.height / 2);
  await page.mouse.down();
  await page.mouse.move(nw.x + nw.width / 2 + st.width * 0.5, nw.y + nw.height / 2, { steps: 6 });
  await page.mouse.up();
  const cb = (await dlg.locator('.pe-crop').boundingBox())!;
  expect(cb.width / st.width).toBeCloseTo(0.5, 1);
  await dlg.getByRole('tab', { name: '필터' }).tap();
  expect(await inView('.pe-filters')).toBe(true);
  await dlg.getByRole('radio', { name: '흑백' }).tap();
  await dlg.getByRole('tab', { name: '보정' }).tap();
  expect(await inView('.pe-adjust')).toBe(true);
  await dlg.getByRole('button', { name: '적용' }).tap();
  await expect(dlg).toHaveCount(0);
  // 오른쪽 반(파랑)만 남고 흑백
  const card = page.locator('.rv-fig .ph-ed');
  const box = (await card.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo((800 * 0.5) / 600, 1);
  const px = await sampleColors(page, await card.screenshot(), [
    [0.3, 0.5],
    [0.7, 0.5],
  ]);
  expect(px.px.every(([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 14)).toBe(true);
  expect(Math.abs(px.px[0][0] - px.px[1][0])).toBeLessThan(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('여행기를 쓰면서 일정 보기: 펼치면 글 옆, 접으면 도구 줄 위 아래 칸 (사진 고르기와 번갈아)', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const errs = collectErrors(page);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await seedTrip(page);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-seg').first().fill(Array.from({ length: 50 }, (_, i) => `줄 ${i + 1} 오늘은 이런 일이 있었다.`).join('\n'));
  const sc = page.locator('.wr-scroll');
  await sc.evaluate((el) => el.scrollTo(0, el.scrollHeight / 2));
  const y0 = await sc.evaluate((el) => el.scrollTop);
  /** 긴 글 한가운데에 그대로 있는지 (일정을 열고 닫아도 글 맨 위로 튀지 않게) */
  const stillMid = async () => expect(Math.abs((await sc.evaluate((el) => el.scrollTop)) - y0)).toBeLessThan(400);
  const vp = page.viewportSize()!;
  const chip = tools(page).getByRole('button', { name: '일정' });
  if (vp.width >= 760) {
    // 펼친 폴드: 글 옆 칸에 처음부터, 글을 굴려도 화면 안에
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    const side = page.locator('.rv-itin.is-side');
    await expect(side.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
    await expect
      .poll(async () => {
        const b = (await side.boundingBox())!;
        return b.y >= 0 && b.y < 140 && b.y + b.height <= vp.height;
      })
      .toBe(true);
    expect((await page.locator('.wr-col').boundingBox())!.width).toBeGreaterThan(420);
    // 일정이 많은 날(실제 도쿄 계획은 하루 17줄)도 칸 밖으로 넘치지 않고 목록 안에서 굴린다: 칸을 낮춰 흉내 낸다
    const fit = await side.evaluate((el) => {
      (el as HTMLElement).style.maxHeight = '120px';
      const list = el.querySelector('.ip-list')!;
      const r = { panel: el.getBoundingClientRect().bottom, list: list.getBoundingClientRect().bottom, scrolls: list.scrollHeight > list.clientHeight };
      (el as HTMLElement).style.maxHeight = '';
      return r;
    });
    expect(fit.list).toBeLessThanOrEqual(fit.panel + 0.5);
    expect(fit.scrolls).toBe(true);
    await page.screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-side.png` });
  } else {
    // 접은 폴드: 처음엔 꺼져 있고, 누르면 도구 줄 바로 위 아래 칸에 (글을 다 가리지 않을 만큼만)
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.rv-itin')).toHaveCount(0);
    await finger(page, chip);
    const it = page.locator('.wr-sheet.rv-itin');
    await expect(it.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
    const d = (await it.boundingBox())!;
    expect(d.y + d.height).toBeLessThanOrEqual((await tools(page).boundingBox())!.y + 0.5);
    expect(d.height).toBeLessThanOrEqual(vp.height * 0.45);
    // 날짜 칩 셋이 한 줄에 다 보인다
    for (const b of await it.locator('.ip-day').all()) {
      const r = (await b.boundingBox())!;
      expect(r.x + r.width).toBeLessThanOrEqual(vp.width);
    }
    await finger(page, it.getByRole('button', { name: /아사쿠사 산책/ }));
    await expect(it.locator('.ip-memo')).toHaveText('센소지 앞에서 사진');
    await stillMid();
    await page.waitForTimeout(400); // 누른 자리 반짝임이 사라진 뒤에 찍는다
    await page.screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-dock.png` });
    // 사진을 열면 일정은 닫히고, 일정을 열면 사진 고르기가 닫힌다
    await finger(page, tools(page).getByRole('button', { name: '사진' }));
    await expect(page.locator('.rv-picker')).toBeVisible();
    await expect(page.locator('.rv-itin')).toHaveCount(0);
    await finger(page, chip);
    await expect(page.locator('.rv-picker')).toHaveCount(0);
    await expect(it).toBeVisible();
    await stillMid();
    // 글을 누르면(자판이 올라온다) 아래 칸은 닫혀 쓸 자리를 남긴다
    await finger(page, page.locator('.rv-seg').first());
    await expect(page.locator('.wr-sheet')).toHaveCount(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errs).toEqual([]);
});
