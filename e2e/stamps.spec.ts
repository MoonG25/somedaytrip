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
  // 오늘 일정으로 가는 링크는 탑승권 위 '오늘' 칸에 하나만 (오늘 적은 일정이 없으면 한 줄)
  await expect(page.locator('.today-line')).toContainText('DAY 02');
  await expect(page.locator('a', { hasText: '오늘 일정 보기' })).toHaveCount(0);
  // 승객 화면도 같다
  await g.reload();
  await expect(g.locator('.ticket--big .tk-stamp--trip')).toBeVisible();
  await ctx.close();
});

test('일정이 다 지나면 저절로 다녀옴, 기장은 "안 갔어요"로 바꿨다가 되돌릴 수 있다', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '도쿄' });
  // 10일 전에 출발한 3일 여행 → 버튼을 누르지 않아도 다녀옴
  const { g, ctx } = await setDates(page, browser, url, seoul(-10), 3);
  const hero = page.locator('.plan-count');
  const ticket = page.locator('.ticket--big');
  await expect(ticket.locator('.tk-stamp--arrived')).toContainText('ARRIVED');
  // 다녀온 여행을 이 브라우저에서 처음 볼 때 도착 도장이 한 번 찍힌다
  await page.evaluate(() => localStorage.removeItem('sdt:arrivedSeen'));
  await page.reload();
  await expect(ticket).toHaveClass(/stamp-in/);
  await page.reload();
  await expect(hero).toContainText('다녀왔어요');
  await expect(hero).not.toContainText('다녀왔나요');
  await expect(ticket.locator('.tk-chip')).toHaveText('다녀옴');
  await expect(ticket).not.toHaveClass(/stamp-in/);
  for (const d of [1, 2, 3]) await expect(page.locator(`#day-${d} .day-stamp.is-done`)).toBeVisible();
  // 승객에게는 바꾸는 버튼이 없다
  await g.reload();
  await expect(g.locator('[data-set-status]')).toHaveCount(0);
  await expect(g.locator('.ticket--big .tk-stamp--arrived')).toBeVisible();
  await ctx.close();

  // 기장: 안 갔어요 (확인 창은 테스트 도우미가 수락) → 회색 도장, 날짜 도장 없음
  await hero.locator('[data-set-status="skipped"]').click();
  await expect(hero).toContainText('안 갔어요', { timeout: 20_000 });
  await expect(ticket.locator('.tk-stamp--skipped')).toContainText('CANCELED');
  await expect(ticket.locator('.tk-chip')).toHaveText('안 감');
  await expect(page.locator('.day-stamp')).toHaveCount(0);
  // 다시 다녀왔어요로 → 도착 도장이 쾅
  await hero.locator('[data-set-status="done"]').click();
  await expect(ticket.locator('.tk-stamp--arrived')).toBeVisible({ timeout: 20_000 });
  await expect(ticket).toHaveClass(/stamp-in/);
  // 새로 고치면 다녀옴 그대로, 도장 애니메이션은 이미 본 것이라 다시 안 한다
  await page.reload();
  await expect(page.locator('.ticket--big .tk-stamp--arrived')).toBeVisible();
  await expect(page.locator('.ticket--big')).not.toHaveClass(/stamp-in/);
});

/** 발권 화면에서: 목적지 · 경유 도시 · 날짜 · 예약 완료로 계획 만들기 (목록의 탑승권에 예약 도장이 찍히게) */
async function bookedWithVia(page: Page, dest: string, via: string[]) {
  await page.goto('/new');
  await page.fill('input[name=q]', dest);
  await page.locator('#ac-dest li[data-i]').first().waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.dest-card:not([hidden])').waitFor();
  for (const v of via) {
    if (await page.locator('[data-via-open]').isVisible()) await page.click('[data-via-open]');
    await page.fill('input[name=vq]', v);
    await page.locator('#ac-via li[data-i]').first().waitFor();
    await page.keyboard.press('Enter');
  }
  await page.click('[data-when="date"]');
  await page.click('.cal [data-nav="1"]');
  const days = page.locator('.cal [data-d]:not([disabled])');
  await days.nth(2).click();
  await days.nth(5).click();
  await page.click('[data-status="booked"]');
  await page.click('.composer-actions [data-save]');
  await page.locator('.issue-modal[open]').waitFor();
  await page.fill('.issue-modal input[name=ownerName]', '기장');
  await page.fill('.issue-modal input[name=pw]', 'test1234');
  await page.click('[data-issue]');
  await page.waitForURL(/\/p\/\w+\//, { timeout: 20_000 });
  await page.locator('.sdt-modal[open]').waitFor();
  await page.click('.sdt-modal[open] .sdt-modal-head button');
  return page.url().split('/p/')[1].split('/')[0];
}

test('목록의 탑승권: 도장이 도착지 이름·경유 도시를 덮지 않고, 옆 탑승권과 높이가 같다', async ({ page }) => {
  // 예약 완료 + 경유 도시 두 곳(경유 줄이 있는 탑승권)과, 경유 없는 예약 완료 탑승권을 나란히
  const ids = [await bookedWithVia(page, '도쿄', ['오사카', '삿포로']), await bookedWithVia(page, '강릉', [])];
  // 다른 테스트가 만든 계획도 목록에 있을 수 있어서 이 두 장만 본다
  const mine = ids.map((id) => `.tickets .ticket[data-slug="${id}"]`).join(', ');
  for (const w of [1400, 1100, 402]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto('/');
    const tickets = page.locator(mine);
    await expect(tickets).toHaveCount(2);
    await expect(tickets.locator('.tk-stamp')).toHaveCount(2);
    await expect(tickets.locator('.tk-via')).toHaveCount(1);
    const r = await page.evaluate((sel) => {
      const hit = (a: DOMRect, b: DOMRect) => !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      return [...document.querySelectorAll(sel)].map((t) => {
        const sr = t.querySelector('.tk-stamp')!.getBoundingClientRect();
        const texts = [...t.querySelectorAll('.tk-port b, .tk-port span, .tk-via, .tk-name, .tk-fields, .tk-chip')];
        const over = texts.filter((e) => hit(sr, e.getBoundingClientRect())).map((e) => e.className || e.tagName);
        return { over, gap: Math.round(t.getBoundingClientRect().bottom - t.querySelector('.ticket-link')!.getBoundingClientRect().bottom) };
      });
    }, mine);
    for (const x of r) {
      expect(x.over, `${w}px: 도장이 덮은 글자`).toEqual([]);
      expect(x.gap, `${w}px: 탑승권 아래 빈 띠`).toBeLessThanOrEqual(1);
    }
  }
});
