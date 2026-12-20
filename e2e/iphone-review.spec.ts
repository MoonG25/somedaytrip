// 아이폰(WebKit): 여행기 쓰기 페이지가 넘치지 않고, 사진 고르기 칸의 그림이 칸을 꽉 채운다.
// 쓰던 자리에서 바로 올린 사진도 사파리에서 그 자리에 그림으로 들어간다. 위 막대·도구 줄은 화면 안
import { test, expect, createPlan, finishTrip, uploadPhoto, makeJpeg, sampleColors, seedTrip, openWriter } from './fixtures';

test('여행기 쓰기: 사진 고르기 칸 · 바로 올리기 · 넘침 없음', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await uploadPhoto(page, browser, '#e66', 0);
  await page.reload();
  await openWriter(page);
  const vp = page.viewportSize()!;
  // 사파리는 글 칸이 내용만큼 늘어나는지 (높이를 재서 늘린다): 여러 줄을 써도 잘리지 않는다
  const first = page.locator('.rv-seg').first();
  await first.fill(Array.from({ length: 8 }, (_, i) => `${i + 1}번째 줄은 조금 길게 써서 폭이 좁은 폰에서는 두 줄로 넘어가게 한다.`).join('\n'));
  await expect.poll(() => first.evaluate((el: HTMLTextAreaElement) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  expect((await first.boundingBox())!.height).toBeGreaterThan(8 * 28);
  // 위 막대·도구 줄이 화면 안 (발행 단추를 찾아 굴리지 않는다)
  await expect(page.locator('.wr-bar').getByRole('button', { name: '발행' })).toBeInViewport();
  const tb = (await page.locator('.wr-tools').boundingBox())!;
  expect(tb.y + tb.height).toBeLessThanOrEqual(vp.height + 0.5);
  await page.locator('.wr-tools').getByRole('button', { name: '사진' }).tap();
  const btn = page.locator('.rv-picker li button').first();
  const img = btn.locator('img');
  await expect(img).toBeVisible();
  const [b, i] = [(await btn.boundingBox())!, (await img.boundingBox())!];
  // 사파리에서 그림이 칸 위쪽에만 작게 붙던 것
  expect(Math.abs(b.height - i.height)).toBeLessThan(2);
  expect(Math.abs(b.width - i.width)).toBeLessThan(2);
  // 올리기 칸도 사진 칸과 같은 크기
  const u = (await page.locator('.rv-up').boundingBox())!;
  expect(Math.abs(u.width - b.width)).toBeLessThan(2);
  expect(Math.abs(u.height - b.height)).toBeLessThan(2);
  await btn.tap();
  await expect(page.locator('.rv-fig img')).toHaveCount(1);
  // 손가락으로 고르면 자판이 튀어나와 고르기 칸을 가리지 않게 글 칸으로 가지 않는다
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('TEXTAREA');

  await page.locator('.rv-up input').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#69c') });
  await expect(page.locator('.rv-fig:not(.is-pending) img')).toHaveCount(2);
  // 잇달아 넣은 두 장은 한 줄 슬라이드: 사파리에서도 사진이 칸 폭을 넘지 않고, 넘기면 둘째 장이 칸 안에 들어온다
  const body = (await page.locator('.rv-body').boundingBox())!;
  const row = page.locator('.rv-body .rv-slides');
  await expect(row).toHaveCount(1);
  for (const [k, f] of (await row.locator('.rv-fig img').all()).entries()) {
    if (k) await row.getByRole('button', { name: '다음 사진' }).tap();
    await expect(row.locator('.rv-slides-count')).toHaveText(`${k + 1} / 2`);
    await expect
      .poll(async () => {
        const r = (await f.boundingBox())!;
        return r.x >= body.x - 0.5 && r.x + r.width <= body.x + body.width + 0.5;
      })
      .toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

// 사파리: 돌리고 자른 사진을 CSS(컨테이너 단위)로 그리는 것이 크롬과 같게 보이는지
test('사진 편집: 1:1 · 돌리기 · 흑백이 사파리에서도 그대로 보인다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-seg').first().fill('첫날');
  await page.locator('.wr-tools').getByRole('button', { name: '사진' }).tap();
  await page.locator('.rv-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(page.locator('.rv-fig:not(.is-pending) img')).toHaveCount(1);
  await page.getByRole('button', { name: /사진 편집/ }).tap();
  const dlg = page.locator('.pe-modal[open]');
  await dlg.getByRole('radio', { name: '1:1' }).tap();
  await dlg.getByRole('button', { name: '↻ 돌리기' }).tap();
  await dlg.getByRole('tab', { name: '필터' }).tap();
  await dlg.getByRole('radio', { name: '흑백' }).tap();
  const foot = (await dlg.locator('.pe-foot').boundingBox())!;
  expect(foot.y + foot.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await dlg.getByRole('button', { name: '적용' }).tap();
  await expect(dlg).toHaveCount(0);
  const card = page.locator('.rv-fig .ph-ed');
  const box = (await card.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(1, 1);
  const px = await sampleColors(page, await card.screenshot(), [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  expect(px.px.every(([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 14)).toBe(true);
  const lum = ([r, g, b]: number[]) => (r + g + b) / 3;
  expect(lum(px.px[0]) - lum(px.px[1])).toBeGreaterThan(12);
});

test('여행기를 쓰면서 일정 보기: 도구 줄 위 아래 칸에 열리고 넘치지 않는다', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await seedTrip(page);
  await page.reload();
  await openWriter(page);
  const chip = page.locator('.wr-tools').getByRole('button', { name: '일정' });
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await chip.tap();
  const it = page.locator('.wr-sheet.rv-itin');
  await expect(it.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
  await it.locator('.ip-day').nth(1).tap();
  await expect(it.locator('.ip-title')).toHaveText(['시부야 스카이']);
  const vp = page.viewportSize()!;
  for (const b of await it.locator('.ip-day').all()) expect((await b.boundingBox())!.x + (await b.boundingBox())!.width).toBeLessThanOrEqual(vp.width);
  expect((await page.locator('.wr-tools').boundingBox())!.height).toBeLessThan(80);
  await page.screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-dock.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
