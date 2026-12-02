// 아이폰(WebKit): 여행기 쓰기 창이 넘치지 않고, 사진 고르기 칸의 그림이 칸을 꽉 채운다
import { test, expect, createPlan, finishTrip, uploadPhoto } from './fixtures';

test('여행기 쓰기: 사진 고르기 칸 · 넘침 없음', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await uploadPhoto(page, browser, '#e66', 0);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).tap();
  await rv.getByRole('button', { name: '📷 사진 넣기' }).tap();
  const btn = rv.locator('.rv-picker li button').first();
  const img = btn.locator('img');
  await expect(img).toBeVisible();
  const [b, i] = [(await btn.boundingBox())!, (await img.boundingBox())!];
  // 사파리에서 그림이 칸 위쪽에만 작게 붙던 것
  expect(Math.abs(b.height - i.height)).toBeLessThan(2);
  expect(Math.abs(b.width - i.width)).toBeLessThan(2);
  await btn.tap();
  await expect(rv.locator('.rv-body')).toHaveValue(/\[\[사진:[\w-]+[^\]]*\]\]/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
