// 여행 도장: 여행 중이면 출국 도장과 'TODAY', 일정이 끝나면 기장이 '다녀왔어요'를 눌러 도착 도장
import type { Browser, Page } from '@playwright/test';
import { test, expect, createPlan, newPerson, boardAsGuest } from './fixtures';

const M = '.sdt-modal[open]';
const seoul = (n: number) => new Date(Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(Date.now())) + n * 86_400_000).toISOString().slice(0, 10);

/** 승객이 출발일·기간을 고치자고 하고 기장이 반영한다 (기장 화면은 새로 고친 상태로 끝난다) */
async function setDates(page: Page, browser: Browser, url: string, target: string, days: number) {
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '민지');
  await g.click('text=정보 고치자고 하기');
  await g.locator(`${M} input[type=date]`).fill(target);
  await g.locator(`${M} input[type=number]`).first().fill(String(days));
  await g.locator(`${M} input[placeholder="예: 민지"]`).fill('민지');
  await g.locator(`${M} button[type=submit]`).click();
  await expect(g.locator('.meta-pend li')).toHaveCount(2);
  await page.reload();
  // 하나씩: 반영할 때마다 목록이 새로 그려진 뒤에 다음 것을 누른다
  for (const left of [1, 0]) {
    await page.locator('.meta-pend li button:has-text("반영")').first().click();
    await expect(page.locator('.meta-pend li')).toHaveCount(left);
  }
  return { g, ctx };
}

test('여행 중: 탑승권에 출국 도장, 머리에 DAY, 오늘 날짜에 TODAY 도장', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '도쿄' });
  // 어제 출발한 3일 여행 → 오늘이 2일째
  const { g, ctx } = await setDates(page, browser, url, seoul(-1), 3);
  await page.reload();
  const hero = page.locator('.plan-count');
  await expect(hero).toContainText('여행 중');
  await expect(hero.locator('.count-trip strong')).toContainText('DAY 02');
  await expect(hero).not.toContainText('다녀왔나요');
  await expect(page.locator('.ticket--big .tk-stamp--trip')).toContainText('DEPARTED');
  await expect(page.locator('.ticket--big .tk-dday')).toContainText('DAY 2');
  await expect(page.locator('.ticket--big .tk-chip')).toHaveText('여행 중');
  // 일정: 1일째는 다녀옴, 2일째는 TODAY, 3일째는 도장 없음
  await expect(page.locator('#day-1 .day-stamp.is-done')).toContainText('다녀옴');
  await expect(page.locator('#day-2 .day-stamp.is-today')).toContainText('TODAY');
  await expect(page.locator('#day-3 .day-stamp')).toHaveCount(0);
  // '오늘 일정 보기'는 오늘 날짜로
  await expect(hero.locator('a.btn')).toHaveAttribute('href', '#day-2');
  // 승객 화면도 같다
  await g.reload();
  await expect(g.locator('.ticket--big .tk-stamp--trip')).toBeVisible();
  await ctx.close();
});

test('일정이 끝나면 기장이 "다녀왔어요"를 눌러 도착 도장을 찍는다', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '도쿄' });
  const { g, ctx } = await setDates(page, browser, url, seoul(-10), 3);
  await page.reload();
  const hero = page.locator('.plan-count');
  await expect(hero).toContainText('다녀왔나요');
  // 승객에게는 버튼이 없다
  await g.reload();
  await expect(g.locator('[data-arrived]')).toHaveCount(0);
  await ctx.close();
  // 기장: 한 번 눌러 다녀옴으로
  await hero.locator('[data-arrived]').click();
  await expect(hero).toContainText('다녀왔어요', { timeout: 20_000 });
  const ticket = page.locator('.ticket--big');
  await expect(ticket.locator('.tk-stamp--arrived')).toContainText('ARRIVED');
  await expect(ticket).toHaveClass(/stamp-in/);
  await expect(ticket.locator('.tk-dday')).toContainText('다녀왔어요');
  // 모든 날에 다녀옴 도장
  for (const d of [1, 2, 3]) await expect(page.locator(`#day-${d} .day-stamp.is-done`)).toBeVisible();
  // 새로 고쳐도 다녀옴 그대로 (도장 애니메이션은 한 번만)
  await page.reload();
  await expect(page.locator('.ticket--big .tk-stamp--arrived')).toBeVisible();
  await expect(page.locator('.ticket--big')).not.toHaveClass(/stamp-in/);
});
