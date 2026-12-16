// 아이폰(WebKit): 여행기 쓰기 창이 넘치지 않고, 사진 고르기 칸의 그림이 칸을 꽉 채운다.
// 쓰던 자리에서 바로 올린 사진도 사파리에서 그 자리에 그림으로 들어간다
import { test, expect, createPlan, finishTrip, uploadPhoto, makeJpeg, sampleColors, seedTrip } from './fixtures';

test('여행기 쓰기: 사진 고르기 칸 · 바로 올리기 · 넘침 없음', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await uploadPhoto(page, browser, '#e66', 0);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).tap();
  // 사파리는 글 칸이 내용만큼 늘어나는지 (높이를 재서 늘린다): 여러 줄을 써도 잘리지 않는다
  const first = rv.locator('.rv-seg').first();
  await first.fill(Array.from({ length: 8 }, (_, i) => `${i + 1}번째 줄은 조금 길게 써서 폭이 좁은 폰에서는 두 줄로 넘어가게 한다.`).join('\n'));
  await expect.poll(() => first.evaluate((el: HTMLTextAreaElement) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  expect((await first.boundingBox())!.height).toBeGreaterThan(8 * 28);
  await rv.getByRole('button', { name: '📷 사진 넣기' }).tap();
  const btn = rv.locator('.rv-picker li button').first();
  const img = btn.locator('img');
  await expect(img).toBeVisible();
  const [b, i] = [(await btn.boundingBox())!, (await img.boundingBox())!];
  // 사파리에서 그림이 칸 위쪽에만 작게 붙던 것
  expect(Math.abs(b.height - i.height)).toBeLessThan(2);
  expect(Math.abs(b.width - i.width)).toBeLessThan(2);
  // 올리기 칸도 사진 칸과 같은 크기
  const u = (await rv.locator('.rv-up').boundingBox())!;
  expect(Math.abs(u.width - b.width)).toBeLessThan(2);
  expect(Math.abs(u.height - b.height)).toBeLessThan(2);
  await btn.tap();
  await expect(rv.locator('.rv-fig img')).toHaveCount(1);
  // 손가락으로 고르면 자판이 튀어나와 고르기 칸을 가리지 않게 글 칸으로 가지 않는다
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('TEXTAREA');

  await rv.locator('.rv-up input').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#69c') });
  await expect(rv.locator('.rv-fig:not(.is-pending) img')).toHaveCount(2);
  const body = (await rv.locator('.rv-body').boundingBox())!;
  for (const f of await rv.locator('.rv-fig img').all()) {
    const r = (await f.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(body.x - 0.5);
    expect(r.x + r.width).toBeLessThanOrEqual(body.x + body.width + 0.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

// 사파리: 돌리고 자른 사진을 CSS(컨테이너 단위)로 그리는 것이 크롬과 같게 보이는지
test('사진 편집: 1:1 · 돌리기 · 흑백이 사파리에서도 그대로 보인다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).tap();
  await rv.locator('.rv-seg').first().fill('첫날');
  await rv.getByRole('button', { name: '📷 사진 넣기' }).tap();
  await rv.locator('.rv-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(rv.locator('.rv-fig:not(.is-pending) img')).toHaveCount(1);
  await rv.getByRole('button', { name: /사진 편집/ }).tap();
  const dlg = page.locator('.pe-modal[open]');
  await dlg.getByRole('radio', { name: '1:1' }).tap();
  await dlg.getByRole('button', { name: '↻ 돌리기' }).tap();
  await dlg.getByRole('tab', { name: '필터' }).tap();
  await dlg.getByRole('radio', { name: '흑백' }).tap();
  const foot = (await dlg.locator('.pe-foot').boundingBox())!;
  expect(foot.y + foot.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await dlg.getByRole('button', { name: '적용' }).tap();
  await expect(dlg).toHaveCount(0);
  const card = rv.locator('.rv-fig .ph-ed');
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

test('여행기를 쓰면서 일정 보기: 도구 줄 아래에 열리고 넘치지 않는다', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await seedTrip(page);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).tap();
  const chip = rv.getByRole('button', { name: '🗓 일정' });
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await chip.tap();
  const it = rv.locator('.rv-dock .rv-itin.is-dock');
  await expect(it.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
  await it.locator('.ip-day').nth(1).tap();
  await expect(it.locator('.ip-title')).toHaveText(['시부야 스카이']);
  const vp = page.viewportSize()!;
  for (const b of await it.locator('.ip-day').all()) expect((await b.boundingBox())!.x + (await b.boundingBox())!.width).toBeLessThanOrEqual(vp.width);
  expect((await rv.locator('.rv-tools').boundingBox())!.height).toBeLessThan(44);
  await page.screenshot({ path: `e2e/out/itin-peek-1216/${info.project.name}-dock.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
