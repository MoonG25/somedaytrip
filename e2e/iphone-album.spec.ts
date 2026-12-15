// 아이폰(사파리 엔진): 사진첩 크게 보기에서 다듬은 사진이 브라우저에서 제대로 구워진다 (캔버스 색 거르개가 없는 사파리도 같은 색)
import { test, expect, createPlan, finishTrip, makeJpeg, sampleColors } from './fixtures';

test('크게 보기에서 1:1 · 흑백으로 다듬으면 구운 사진이 600×600 흑백이다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  // 왼쪽 빨강 · 오른쪽 파랑 (800×600)
  await page.locator('#album .album-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(page.locator('#album .eyebrow')).toContainText('1장');
  await page.locator('#album [role=radio]:has-text("모아 보기")').tap();
  await page.locator('.ag-card').first().tap();
  const lb = page.locator('.lightbox');
  const src0 = (await lb.locator('.lb-card img').getAttribute('src'))!;
  await lb.getByRole('button', { name: '사진 편집' }).tap();
  const dlg = page.locator('.pe-modal[open]');
  await dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await dlg.getByRole('radio', { name: '1:1' }).tap();
  await dlg.getByRole('tab', { name: '필터' }).tap();
  await dlg.getByRole('radio', { name: '흑백' }).tap();
  await dlg.getByRole('button', { name: '적용' }).tap();
  await expect(dlg).toHaveCount(0);
  await expect(lb.locator('.lb-card img')).not.toHaveAttribute('src', src0);
  const src = (await lb.locator('.lb-card img').getAttribute('src'))!;
  const s = await sampleColors(page, Buffer.from(await (await page.request.get(src)).body()), [
    [0.2, 0.5],
    [0.8, 0.5],
  ]);
  expect([s.w, s.h]).toEqual([600, 600]);
  expect(s.px.every(([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b) < 14)).toBe(true);
  // 왼쪽(빨강이던 곳)이 오른쪽(파랑)보다 밝다: 흑백은 사람 눈 밝기로 바꾼다
  const lum = ([r, g, b]: number[]) => (r + g + b) / 3;
  expect(lum(s.px[0]) - lum(s.px[1])).toBeGreaterThan(12);
});
