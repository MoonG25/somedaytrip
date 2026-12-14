// 아이폰(WebKit): 여행기 쓰기 창이 넘치지 않고, 사진 고르기 칸의 그림이 칸을 꽉 채운다.
// 쓰던 자리에서 바로 올린 사진도 사파리에서 그 자리에 그림으로 들어간다
import { test, expect, createPlan, finishTrip, uploadPhoto, makeJpeg } from './fixtures';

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
