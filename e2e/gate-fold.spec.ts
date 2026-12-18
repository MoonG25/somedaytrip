// 갤럭시 Z 폴드8 (접음·펼침): 탑승 수속에서 스텁을 손가락으로 잡아 뜯는다 (2026-12-18)
// 진짜 탑승권처럼 절취선 구멍을 따라 한쪽 끝부터 조금씩 찢기고, 놓아도 찢긴 데는 남고, 끝까지 당기면 떨어진다
import type { Page } from '@playwright/test';
import { test, expect, createPlan, newPerson } from './fixtures';

/** 손가락으로 끌기 (CDP 터치: 포인터 종류가 touch라 touch-action·스크롤까지 실제와 같다) */
async function finger(page: Page, pts: [number, number][]) {
  const cdp = await page.context().newCDPSession(page);
  const [[x0, y0], ...rest] = pts;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  for (const [x, y] of rest) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('수속: 스텁을 손가락으로 당기면 절취선을 따라 조금씩 찢기고, 놓아도 찢긴 데는 남고, 끝까지 당기면 떨어져 탑승', async ({ page, browser }) => {
  const { url } = await createPlan(page);
  const { page: g, ctx } = await newPerson(browser, { viewport: page.viewportSize()!, isMobile: true, hasTouch: true });
  // 구멍이 하나씩 끊어질 때 휴대폰이 짧게 떨린다 → 부른 횟수를 센다
  await ctx.addInitScript(() => {
    const w = window as unknown as { __buzz: number[] };
    w.__buzz = [];
    navigator.vibrate = (p: VibratePattern) => (w.__buzz.push(Number(p)), true);
  });
  const errors: string[] = [];
  g.on('pageerror', (e) => errors.push(e.message));
  await g.goto(url);
  await g.fill('[aria-label="승객 이름"]', '지민');
  await g.click('text=탑승권 받기');
  await g.locator('.boarding-gate.is-ready').waitFor();
  const stub = g.locator('.boarding-gate .ticket-link .tk-stub');
  await stub.scrollIntoViewIfNeeded();
  await g.waitForTimeout(300);
  const s = (await stub.boundingBox())!;
  const t = (await g.locator('.boarding-gate .ticket').boundingBox())!;
  // 접으면 탑승권이 세로라 스텁이 아래(절취선이 가로), 펼치면 스텁이 오른쪽(절취선이 세로)
  const vertical = s.width > t.width * 0.8;
  const [ox, oy] = vertical ? [0, 1] : [1, 0];
  const cx = s.x + s.width / 2;
  const cy = s.y + s.height / 2;
  const pull = (to: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [cx + ox * ((to * i) / n), cy + oy * ((to * i) / n)]);

  // 조금 당기기: 절취선 한쪽 끝부터 일부만 찢긴다
  await finger(g, pull(40, 6));
  await g.waitForTimeout(400);
  await expect(g.locator('.boarding-gate')).toBeVisible();
  const flap = g.locator('.boarding-gate .tk-flap');
  await expect(flap).toHaveCount(1);
  const L = vertical ? s.width : s.height;
  const cut = await stub.evaluate((e) => e.style.clipPath);
  const f = Math.max(...(cut.match(/[\d.]+px/g) || ['0']).map(parseFloat));
  expect(f, '찢긴 길이').toBeGreaterThan(20);
  expect(f).toBeLessThan(L - 20);
  // 들린 조각은 원래 스텁과 같은 꾸밈 (좁은 탑승권이면 가로로 늘어선 배치 그대로)
  const cols = await Promise.all([stub, flap.locator('.tk-stub')].map((l) => l.evaluate((e) => getComputedStyle(e).gridTemplateColumns)));
  expect(cols[1]).toBe(cols[0]);
  // 손을 떼어도 다시 붙지 않는다
  await g.waitForTimeout(400);
  expect(await stub.evaluate((e) => e.style.clipPath)).toBe(cut);
  // 벌어진 조각 때문에 화면이 옆으로 밀리지 않는다
  expect(await g.evaluate(() => document.querySelector('.boarding-gate')!.scrollLeft)).toBe(0);
  expect(await g.evaluate(() => (window as unknown as { __buzz: number[] }).__buzz.length), '구멍이 끊어질 때 떨림').toBeGreaterThan(0);

  // 다시 잡아 끝까지 당기면 떨어져 나가고 계획 화면으로 들어간다
  await finger(g, pull(170, 14));
  await expect(g.locator('.boarding-gate')).toHaveCount(0);
  await expect(g.locator('.tk-tear-layer')).toHaveCount(0);
  await expect(g.locator('.role-bar.is-guest')).toContainText('PASSENGER');
  expect(await g.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  expect(errors).toEqual([]);
  await ctx.close();
});

test('수속 중에는 사이트 머리줄이 탑승권 위로 올라오지 않는다', async ({ page, browser }) => {
  const { url } = await createPlan(page);
  const { page: g, ctx } = await newPerson(browser, { viewport: page.viewportSize()!, isMobile: true, hasTouch: true });
  await g.goto(url);
  await g.locator('.boarding-gate').waitFor();
  await g.locator('.boarding-gate .ticket').scrollIntoViewIfNeeded();
  await expect(g.locator('.site-header')).toBeHidden();
  // 화면 맨 위에 손가락을 대면 머리줄이 아니라 수속 화면이 잡힌다
  expect(await g.evaluate(() => !!document.elementFromPoint(innerWidth / 2, 20)?.closest('.boarding-gate'))).toBe(true);
  await ctx.close();
});
