// 폴드(접음·펼침): 사진첩 크게 보기에서 '✎ 편집'을 손가락으로 누르고, Esc는 편집 창만 닫는다
import { test, expect, createPlan, finishTrip, makeJpeg, sampleColors } from './fixtures';

test('크게 보기의 ✎ 편집: 손가락으로 눌리고, Esc는 편집 창만 닫고, 흑백이 바로 보인다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.locator('#album .album-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(page.locator('#album .eyebrow')).toContainText('1장');
  await page.locator('#album [role=radio]:has-text("모아 보기")').tap();
  await page.locator('.ag-card').first().tap();
  const lb = page.locator('.lightbox');
  const btn = lb.getByRole('button', { name: '사진 편집' });
  // 사진 왼쪽 아래 귀퉁이, 화면 안, 손가락 크기 · HOLO 표와 겹치지 않는다
  const vp = page.viewportSize()!;
  const b = (await btn.boundingBox())!;
  const img = (await lb.locator('.lb-card img').boundingBox())!;
  const src0 = (await lb.locator('.lb-card img').getAttribute('src'))!;
  expect(b.height).toBeGreaterThanOrEqual(32);
  expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
  expect(b.x).toBeGreaterThanOrEqual(img.x);
  expect(b.y + b.height).toBeLessThanOrEqual(img.y + img.height);
  if (await lb.locator('.holo-tag').count()) {
    const t = (await lb.locator('.holo-tag').boundingBox())!;
    expect(b.x + b.width <= t.x || b.y + b.height <= t.y).toBe(true);
  }
  await btn.tap();
  const dlg = page.locator('.pe-modal[open]');
  await expect(dlg).toBeVisible();
  // Esc: 편집 창만 닫히고 크게 보기는 그대로
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await expect(lb).toBeVisible();

  await btn.tap();
  await dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await dlg.getByRole('tab', { name: '필터' }).tap();
  await dlg.getByRole('radio', { name: '흑백' }).tap();
  const foot = (await dlg.locator('.pe-foot').boundingBox())!;
  expect(foot.y + foot.height).toBeLessThanOrEqual(vp.height);
  await dlg.getByRole('button', { name: '적용' }).tap();
  await expect(dlg).toHaveCount(0);
  // 크게 보기의 사진이 다듬어 구운 파일로 바뀐다 (화면 캡처는 무작위 홀로그램 막이 섞이므로 파일로 잰다)
  const before = img;
  await expect(lb.locator('.lb-card img')).not.toHaveAttribute('src', src0);
  const src = (await lb.locator('.lb-card img').getAttribute('src'))!;
  const s = await sampleColors(page, Buffer.from(await (await page.request.get(src)).body()), [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(s.px.every(([r, g, b2]) => Math.max(r, g, b2) - Math.min(r, g, b2) < 14)).toBe(true);
  expect((await lb.locator('.lb-card img').boundingBox())!.width).toBeCloseTo(before.width, -1);
});
