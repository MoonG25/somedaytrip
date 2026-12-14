// 폴드(접음·펼침): 긴 여행기 한가운데에 사진 넣기. 도구 줄이 화면 위에 따라오고, 사진은 쓰던 자리에 들어가 화면에 보인다
import { test, expect, createPlan, finishTrip, uploadPhoto, makeJpeg, sampleColors } from './fixtures';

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

test('사진 편집 창: 도구가 화면 안에 들어오고, 모서리를 끌어 자르고, 흑백으로 바꾼다', async ({ page, browser }) => {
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
  const card = rv.locator('.rv-fig .ph-ed');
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
