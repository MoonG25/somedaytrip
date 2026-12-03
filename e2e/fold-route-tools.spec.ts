// 갤럭시 Z 폴드8 (접음·펼침): 일정 머리에는 '총 이동 km'만 남는다.
// 2026-12-03 점검: 머리의 '⟲ 최적화' 단추가 누르면 오류(Cannot read properties of undefined)를 내서 뺐다.
// 시간순 정렬(⏱ 시간순 → ↩ 되돌리기)은 그대로 손가락(tap)으로 동작한다.
import type { Page, TestInfo } from '@playwright/test';
import { test, expect, createPlan, addItem, newPerson, boardAsGuest, collectErrors, setTime } from './fixtures';

const M = '.sdt-modal[open]';
const titles = (page: Page) => page.locator('.itin-day').first().locator('.tl-row .tl-open strong').allTextContents();

/** 이 프로젝트(기기)의 화면 그대로 다른 사람의 브라우저 */
function deviceOf(info: TestInfo) {
  const u = info.project.use;
  return { viewport: u.viewport, screen: u.screen, deviceScaleFactor: u.deviceScaleFactor, isMobile: u.isMobile, hasTouch: u.hasTouch, userAgent: u.userAgent };
}

/** 일정 머리: 단추 없이 '총 이동 km'만, 옆으로 넘침 없음 */
async function headIsClean(page: Page) {
  const head = page.locator('#itinerary .sec-head');
  await head.scrollIntoViewIfNeeded();
  await expect(head.locator('button')).toHaveCount(0);
  await expect(page.locator('#itinerary')).not.toContainText('최적화');
  await expect(head.locator('.route-km')).toHaveText(/^총 이동 \d+\.\d+km$/);
  const m = await head.evaluate((h) => ({ page: document.documentElement.scrollWidth - innerWidth, right: Math.round(h.getBoundingClientRect().right), km: Math.round(h.querySelector('.route-km')!.getBoundingClientRect().right), vw: innerWidth }));
  expect(m.page).toBeLessThanOrEqual(0);
  expect(m.right).toBeLessThanOrEqual(m.vw);
  expect(m.km).toBeLessThanOrEqual(m.vw);
}

test('일정 머리: 최적화 단추 없음 · 총 이동 km · 시간순 정렬 tap (기장·승객)', async ({ page, browser }) => {
  const errs = collectErrors(page);
  const { url } = await createPlan(page, { place: '도쿄' });
  // 장소가 있는 일정 4개 (시각 순서대로 들어간다)
  await addItem(page, { day: 1, title: '센소지', time: '10:00', place: '센소지' });
  await addItem(page, { day: 1, title: '스카이트리', time: '14:00', place: '스카이트리' });
  await addItem(page, { day: 1, title: '츠키지', place: '츠키지' });
  await addItem(page, { day: 1, title: '하네다', time: '18:00', place: '하네다' });
  await expect.poll(() => titles(page)).toEqual(['센소지', '스카이트리', '츠키지', '하네다']);
  await headIsClean(page);

  // 하네다를 08:00으로 고치면 시각 순서가 어긋나 '⏱ 시간순'이 나온다
  const d1 = page.locator('.itin-day').first();
  await expect(d1.locator('.time-sort')).toHaveCount(0);
  const row = d1.locator('.tl-row', { hasText: '하네다' });
  await row.locator('.tl-title').tap();
  await row.locator('[aria-label=고치기]').tap();
  await setTime(page, '08:00');
  await page.locator(`${M} button[type=submit]`).tap();
  await page.locator(`${M} .item-form`).waitFor({ state: 'detached' });
  const sort = d1.locator('.time-sort');
  await expect(sort).toContainText('시간순');
  await sort.tap();
  // 시각 없는 츠키지는 제자리(셋째 줄)
  await expect.poll(() => titles(page)).toEqual(['하네다', '센소지', '츠키지', '스카이트리']);
  await expect(sort).toContainText('되돌리기');
  await sort.tap();
  await expect.poll(() => titles(page)).toEqual(['센소지', '스카이트리', '츠키지', '하네다']);
  await headIsClean(page);

  // 승객도 같은 기기로
  const { page: g, ctx } = await newPerson(browser, deviceOf(test.info()));
  const gErrs = collectErrors(g);
  await boardAsGuest(g, url, '민지');
  await expect(g.locator('.itin-day').first().locator('.tl-row')).toHaveCount(4);
  await headIsClean(g);
  await ctx.close();

  expect(errs).toEqual([]);
  expect(gErrs).toEqual([]);
});
