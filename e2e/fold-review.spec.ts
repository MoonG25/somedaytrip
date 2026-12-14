// 폴드(접음·펼침): 긴 여행기 한가운데에 사진 넣기. 도구 줄이 화면 위에 따라오고, 사진은 쓰던 자리에 들어가 화면에 보인다
import { test, expect, createPlan, finishTrip, uploadPhoto } from './fixtures';

test('긴 글 중간에 사진 넣기: 도구 줄이 따라오고, 넣은 사진이 그 자리에 보인다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await uploadPhoto(page, browser, '#e66', 0);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).tap();
  const text = Array.from({ length: 60 }, (_, i) => `줄 ${String(i + 1).padStart(2, '0')} 오늘은 이런 일이 있었다.`).join('\n');
  const first = rv.locator('.rv-seg').first();
  await first.fill(text);
  // 31번째 줄 앞에 커서를 두고, 그 줄이 보이게 내려간다
  await first.evaluate((el: HTMLTextAreaElement, at: number) => {
    el.focus();
    el.setSelectionRange(at, at);
  }, text.indexOf('줄 31'));
  await page.evaluate(() => {
    const ta = document.querySelector<HTMLTextAreaElement>('.rv-seg')!;
    const r = ta.getBoundingClientRect();
    scrollTo(0, scrollY + r.top + r.height / 2 - innerHeight / 2);
  });
  const vh = page.viewportSize()!.height;
  // 도구 줄은 글을 따라 내려와 화면 위쪽에 붙어 있다
  const dock = (await rv.locator('.rv-dock').boundingBox())!;
  expect(dock.y).toBeGreaterThanOrEqual(-0.5);
  expect(dock.y).toBeLessThanOrEqual(70);
  await rv.getByRole('button', { name: '📷 사진 넣기' }).tap();
  const pick = (await rv.locator('.rv-picker').boundingBox())!;
  expect(pick.y + pick.height).toBeLessThanOrEqual(vh);
  await rv.locator('.rv-picker li button').first().tap();
  await expect(rv.locator('.rv-fig img')).toHaveCount(1);
  await expect(rv.locator('.rv-seg').first()).toHaveValue(/줄 30 오늘은 이런 일이 있었다\.$/);
  await expect(rv.locator('.rv-seg').nth(1)).toHaveValue(/^줄 31/);
  // 넣은 사진의 윗변이 도구 줄 바로 아래로 온다 (도구 줄·고르기 칸에 가리지 않고, 사진이 들어온 게 보이게)
  await expect
    .poll(async () => {
      const f = (await rv.locator('.rv-fig img').boundingBox())!;
      const d = (await rv.locator('.rv-dock').boundingBox())!;
      return f.y >= d.y + d.height - 1 && f.y <= d.y + d.height + 40 && f.y < vh - 80;
    })
    .toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
