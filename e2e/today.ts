// 여행 중 첫 화면 '오늘 · 다음 일정' e2e 공용 흐름: 폴드8(접음·펼침)과 아이폰이 같은 흐름을 돈다.
// 출발일은 승객이 고치자고 하고 기장이 반영하는 길로 옮기고(fixtures의 finishTrip과 같은 길), 브라우저 시각은 page.clock으로 고정한다.
// 서버는 진짜 오늘 날짜로 여행 중인지 정하므로, 시계는 진짜 오늘의 도쿄 시각으로 맞춘다.
import type { Browser, Page, TestInfo } from '@playwright/test';
import { expect, createPlan, addItem, newPerson, boardAsGuest, seoulDay, collectErrors } from './fixtures';

const M = '.sdt-modal[open]';
/** 오늘(서울=도쿄 날짜)의 도쿄 시각 */
const at = (hm: string) => new Date(`${seoulDay(0)}T${hm}:00+09:00`);

/** 이 프로젝트(기기)의 화면 그대로 다른 사람의 브라우저 */
function deviceOf(info: TestInfo) {
  const u = info.project.use;
  return { viewport: u.viewport, screen: u.screen, deviceScaleFactor: u.deviceScaleFactor, isMobile: u.isMobile, hasTouch: u.hasTouch, userAgent: u.userAgent };
}

/** 승객이 출발일·기간을 고치자고 하고 기장이 모두 반영 */
async function setDates(page: Page, browser: Browser, url: string, target: string, days: number) {
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '민지');
  await g.click('text=정보 고치자고 하기');
  await g.locator(`${M} input[type=date]`).fill(target);
  await g.locator(`${M} input[type=number]`).first().fill(String(days));
  await g.locator(`${M} input[placeholder="예: 민지"]`).fill('민지');
  await g.locator(`${M} button[type=submit]`).click();
  await expect(g.locator('.meta-pend li').first()).toBeVisible();
  await ctx.close();
  await page.goto(url);
  while (await page.locator('.meta-pend li button:has-text("반영")').count()) {
    const n = await page.locator('.meta-pend li').count();
    await page.locator('.meta-pend li button:has-text("반영")').first().click();
    await expect(page.locator('.meta-pend li')).toHaveCount(n - 1);
  }
}

/** 페이지를 연 직후: 스크롤 없이 '다음 일정' 칸이 화면 안에, 옆으로 넘침 없음 */
async function firstScreen(page: Page) {
  const card = page.locator('.today');
  await expect(card).toBeVisible();
  const m = await card.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const right = Math.max(...[el, ...el.querySelectorAll('*')].map((e) => e.getBoundingClientRect().right));
    return { bottom: Math.round(r.bottom), vh: innerHeight, vw: innerWidth, scrollY, right: Math.round(right), page: document.documentElement.scrollWidth - innerWidth };
  });
  const why = `칸 아래 ${m.bottom}px · 화면 ${m.vw}×${m.vh} · scrollY ${m.scrollY}`;
  expect(m.scrollY, why).toBe(0);
  expect(m.bottom, why).toBeLessThanOrEqual(m.vh);
  expect(m.right, why).toBeLessThanOrEqual(m.vw);
  expect(m.page, why).toBeLessThanOrEqual(0);
}

export async function todayScenario(page: Page, browser: Browser, info: TestInfo) {
  const errs = collectErrors(page);
  await page.clock.install({ time: at('09:30') });
  const { url } = await createPlan(page, { place: '도쿄' });

  // 여행 전(사흘 뒤 출발): 준비 보드는 그대로, 오늘 칸은 없다
  await setDates(page, browser, url, seoulDay(3), 3);
  await expect(page.locator('.prep-board')).toBeVisible();
  await expect(page.locator('.today, .today-line')).toHaveCount(0);

  // 1일째 일정: 시각 있는 일정 사이에 시각 없는 이동 구간
  await addItem(page, { day: 1, title: '하네다공항 도착', time: '08:00', place: '하네다' });
  await addItem(page, { day: 1, title: '하네다 → 츠키지', place: '츠키지' });
  await addItem(page, { day: 1, title: '센소지', time: '13:00', place: '센소지' });
  await addItem(page, { day: 1, title: '스카이트리', place: '스카이트리' });
  // 이동 구간에 가는 방법(대중교통)
  const move = page.locator('.tl-row', { hasText: '하네다 → 츠키지' });
  await move.locator('.tl-open').click();
  await move.locator('[role=radio]', { hasText: '대중교통' }).click();
  await expect(move.locator('[role=radio]', { hasText: '대중교통' })).toHaveAttribute('aria-checked', 'true');

  // 오늘 출발 → 여행 중
  await setDates(page, browser, url, seoulDay(0), 3);
  await page.goto(url);
  await firstScreen(page);
  const card = page.locator('.today');
  await expect(card.locator('.today-day')).toContainText('DAY 01');
  // 09:30: 08:00 도착이 지났으니 그 바로 다음인 시각 없는 이동 구간
  await expect(card.locator('.today-title')).toHaveText('하네다 → 츠키지');
  await expect(card.locator('.today-go')).toContainText('대중교통');
  const dir = await card.locator('.today-go a').getAttribute('href');
  expect(dir).toContain('origin=35.549400,139.779800');
  expect(dir).toContain('destination=35.665500,139.770700');
  expect(dir).toContain('travelmode=transit');
  await expect(card.locator('.today-after')).toContainText('13:00');
  await expect(card.locator('.today-after')).toContainText('센소지');
  await expect(card.locator('.today-all')).toHaveAttribute('href', '#day-1');
  // 탑승권의 '오늘 일정 보기'는 없어지고, 여행 중 기장 화면에 준비 보드가 없다
  await expect(page.locator('a', { hasText: '오늘 일정 보기' })).toHaveCount(0);
  await expect(page.locator('.prep-board')).toHaveCount(0);

  // 시각이 지나면 다음이 바뀐다 (30초마다 다시 잰다): 13:30 → 센소지가 지났으니 스카이트리
  await page.clock.fastForward('04:00:00');
  await expect(card.locator('.today-title')).toHaveText('스카이트리');
  await expect(card.locator('.today-when b')).toHaveCount(0);
  await expect(card.locator('.today-after')).toHaveCount(0);

  // 승객도 같은 기기로 탑승하면 첫 화면에
  const { page: g, ctx } = await newPerson(browser, deviceOf(info));
  const gErrs = collectErrors(g);
  await g.clock.install({ time: at('07:00') });
  await boardAsGuest(g, url, '준호');
  await firstScreen(g);
  // 07:00: 아직 아무것도 지나지 않았다 → 그날 첫 일정
  await expect(g.locator('.today .today-title')).toHaveText('하네다공항 도착');
  await expect(g.locator('.today .today-when b')).toHaveText('08:00');
  // 다시 열어도 (수속은 이미 끝)
  await g.reload();
  await firstScreen(g);
  await expect(g.locator('.prep-board')).toHaveCount(0);
  await ctx.close();

  expect(errs).toEqual([]);
  expect(gErrs).toEqual([]);
}
