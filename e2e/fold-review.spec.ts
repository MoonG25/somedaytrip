// 폴드(접음·펼침): 긴 여행기 한가운데에 사진 넣기. 도구 줄이 화면 위에 따라오고, 사진은 쓰던 자리에 들어가 화면에 보인다
import { test, expect, createPlan, finishTrip, uploadPhoto, makeJpeg, sampleColors, seedTrip, collectErrors } from './fixtures';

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

test('여행기를 쓰면서 일정 보기: 펼치면 글 옆, 접으면 도구 줄 아래 (사진 고르기와 번갈아)', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const errs = collectErrors(page);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await seedTrip(page);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).tap();
  await rv.locator('.rv-seg').first().fill(Array.from({ length: 50 }, (_, i) => `줄 ${i + 1} 오늘은 이런 일이 있었다.`).join('\n'));
  await page.evaluate(() => {
    const r = document.querySelector('.rv-seg')!.getBoundingClientRect();
    scrollTo(0, scrollY + r.top + r.height / 2 - innerHeight / 2);
  });
  // 크게 굴리면 머리띠가 숨고 도구 줄이 0.5초 동안 올라붙는다: 다 붙은 뒤에 누른다 (도중에 누르면 테스트 도구가 화면을 굴려 버린다)
  // (움직임이 중간에 바뀌면 취소되므로 끝나기를 기다리지 않고, 도는 것이 없을 때까지 본다)
  const settle = async () => {
    await page.waitForTimeout(150); // 굴림에 따라 머리띠가 숨는 것은 한두 프레임 뒤에 시작한다
    await expect
      .poll(() => page.evaluate(() => ['.rv-dock', '.site-header'].flatMap((s) => document.querySelector(s)?.getAnimations() ?? []).filter((a) => a.playState === 'running').length), { intervals: [100] })
      .toBe(0);
  };
  /** 화면에 붙은 도구 줄 안을 손가락처럼 누른다. locator.tap은 누르기 전에 '보이게 굴리기'를 하는데,
   *  크롬은 붙어 있는(sticky) 칸 안의 것을 붙기 전 자리로 계산해 글 위쪽으로 화면을 굴려 버린다 (사람 손가락은 굴리지 않는다) */
  const finger = async (l: import('@playwright/test').Locator) => {
    await settle();
    const b = (await l.boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  };
  await settle();
  /** 긴 글 한가운데에 그대로 있는지 (일정을 열고 닫아도 글 맨 위로 튀지 않게) */
  const stillMid = async () => expect((await rv.locator('.rv-seg').first().boundingBox())!.y).toBeLessThan(-400);
  const vp = page.viewportSize()!;
  const chip = rv.getByRole('button', { name: '🗓 일정' });
  // 도구 줄은 한 줄 (일정 단추가 늘어도 접은 폴드에서 두 줄로 넘어가지 않게)
  expect((await rv.locator('.rv-tools').boundingBox())!.height).toBeLessThan(44);
  if (vp.width >= 760) {
    // 펼친 폴드: 글 옆 칸에 처음부터, 글을 굴려도 화면 안에
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    const side = rv.locator('.rv-itin.is-side');
    await expect(side.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
    await expect
      .poll(async () => {
        const b = (await side.boundingBox())!;
        return b.y >= 0 && b.y < 120 && b.y + b.height <= vp.height;
      })
      .toBe(true);
    expect((await rv.locator('.rv-write').boundingBox())!.width).toBeGreaterThan(420);
    await stillMid();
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
    await page.screenshot({ path: `e2e/out/itin-peek-1216/${info.project.name}-side.png` });
  } else {
    // 접은 폴드: 처음엔 꺼져 있고, 누르면 도구 줄 아래에 (글을 가리지 않을 만큼만)
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await expect(rv.locator('.rv-itin')).toHaveCount(0);
    await finger(chip);
    await settle();
    const dockItin = rv.locator('.rv-dock .rv-itin.is-dock');
    await expect(dockItin.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
    const d = (await rv.locator('.rv-dock').boundingBox())!;
    expect(d.y).toBeGreaterThanOrEqual(-0.5);
    expect(d.y + d.height).toBeLessThanOrEqual(vp.height * 0.62);
    // 날짜 칩 셋이 한 줄에 다 보인다
    for (const b of await dockItin.locator('.ip-day').all()) {
      const r = (await b.boundingBox())!;
      expect(r.x + r.width).toBeLessThanOrEqual(vp.width);
    }
    await finger(dockItin.getByRole('button', { name: /아사쿠사 산책/ }));
    await expect(dockItin.locator('.ip-memo')).toHaveText('센소지 앞에서 사진');
    await stillMid();
    await page.waitForTimeout(400); // 누른 자리 반짝임이 사라진 뒤에 찍는다
    await page.screenshot({ path: `e2e/out/itin-peek-1216/${info.project.name}-dock.png` });
    // 사진 넣기를 열면 일정은 닫히고, 일정을 열면 사진 고르기가 닫힌다
    await finger(rv.getByRole('button', { name: '📷 사진 넣기' }));
    await expect(rv.locator('.rv-picker')).toBeVisible();
    await expect(rv.locator('.rv-itin')).toHaveCount(0);
    await finger(chip);
    await expect(rv.locator('.rv-picker')).toHaveCount(0);
    await expect(dockItin).toBeVisible();
    await stillMid();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errs).toEqual([]);
});
