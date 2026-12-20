// 긴 시간표 다루기: 시간순 정렬(시간 없는 줄은 제자리) · 이 아래에 추가 · 끌어서 옮기기 · 날짜 접기·칩 · 일정 사이 이동수단 · 새 칸 표시 · 먼 거리
import type { Page } from '@playwright/test';
import { test, expect, createPlan, newPerson, boardAsGuest, skipGate, setTime, openMore } from './fixtures';

type Add = { day?: number; title: string; time?: string; end?: string; place?: string; memo?: string; kind?: string; cost?: number; cur?: string; tag?: string };

/** 일정 창에 값 채우고 저장 (창은 이미 열려 있다) */
async function fillItem(page: Page, { title, time, end, place, memo, kind, cost, cur, tag }: Add) {
  await page.locator('.sdt-modal[open] .item-form').waitFor();
  await page.locator('.sdt-modal[open] .item-form input.inp').first().fill(title);
  if (kind || end || tag || cur || cost || memo) await openMore(page);
  if (kind) await page.locator('.sdt-modal[open] [aria-label="종류"] [role=radio]').filter({ hasText: kind }).click();
  if (time) await setTime(page, time);
  if (end) {
    const [h, m] = end.split(':');
    await page.selectOption('.sdt-modal[open] select[aria-label="끝 시"]', h);
    await page.selectOption('.sdt-modal[open] select[aria-label="끝 분"]', m);
  }
  if (tag) await page.locator('.sdt-modal[open] [aria-label="상태"] [role=radio]').filter({ hasText: tag }).click();
  if (place) {
    await page.fill('.sdt-modal[open] input[aria-label="장소 검색"]', place);
    await page.locator('.sdt-modal[open] .ac-list li[data-i]').first().click();
    // 여행지에서 먼 곳이면 일정 창이 한 번 확인한다 (테스트는 그래도 고른다)
    const far = page.locator('.sdt-modal[open] .far-warn');
    if (await far.isVisible().catch(() => false)) await far.getByText('그래도 이 장소').click();
  }
  if (cur) await page.locator('.sdt-modal[open] [aria-label="통화"] [role=radio]').filter({ hasText: cur }).click();
  if (cost) await page.locator('.sdt-modal[open] .money input').first().fill(String(cost));
  if (memo) await page.fill('.sdt-modal[open] [placeholder="예: 새벽 6시 반 출발"]', memo);
  await page.click('.sdt-modal[open] button[type=submit]');
  await page.locator('.sdt-modal[open] .item-form').waitFor({ state: 'detached' });
}

async function add(page: Page, a: Add) {
  const n = await page.locator('.itinerary .tl-row:not(.is-ghost)').count();
  await page.locator('.itin-day').nth((a.day ?? 1) - 1).locator('.itin-add').click();
  await fillItem(page, a);
  await expect(page.locator('.itinerary .tl-row:not(.is-ghost)')).toHaveCount(n + 1);
}

const titles = (page: Page, day = 1) =>
  page
    .locator('.itin-day')
    .nth(day - 1)
    .locator('.tl-row:not(.is-ghost) .tl-title strong')
    .evaluateAll((els) => els.map((e) => (e.textContent || '').trim()));

test('시각을 적은 새 일정은 그 시간 자리에 · 어긋나면 시간순 정렬(시간 없는 줄은 제자리)과 되돌리기', async ({ page }) => {
  await createPlan(page);
  await add(page, { title: '점심', time: '12:00' });
  await add(page, { title: '다음 구간' });
  await add(page, { title: '저녁', time: '18:00' });
  // 시각을 적은 새 일정은 나보다 늦은 첫 일정 앞에 들어간다 (끝에 붙지 않는다)
  await add(page, { title: '아침 산책', time: '08:00' });
  await expect.poll(() => titles(page)).toEqual(['아침 산책', '점심', '다음 구간', '저녁']);
  const d1 = page.locator('.itin-day').first();
  await expect(d1.locator('.time-sort')).toHaveCount(0);
  // 2일차: 시간 있는 일정이 하나뿐이면 시간 없는 줄이 섞여 있어도 버튼이 없다
  await add(page, { day: 2, title: '체크아웃' });
  await add(page, { day: 2, title: '공항 가기', time: '09:00' });
  await add(page, { day: 2, title: '짐 찾기' });
  await expect(page.locator('.itin-day').nth(1).locator('.time-sort')).toHaveCount(0);

  // 시각을 고쳐서 순서가 어긋나면 "시간순" 버튼이 나온다
  const row = d1.locator('.tl-row').filter({ hasText: '저녁' });
  await row.hover();
  await row.locator('[aria-label=고치기]').click();
  await setTime(page, '07:00');
  await page.click('.sdt-modal[open] button[type=submit]');
  await page.locator('.sdt-modal[open] .item-form').waitFor({ state: 'detached' });
  await d1.locator('.time-sort').click();
  // 시간 없는 '다음 구간'은 제자리(셋째 줄)
  await expect.poll(() => titles(page)).toEqual(['저녁', '아침 산책', '다음 구간', '점심']);
  await expect(d1.locator('.time-sort')).toContainText('되돌리기');
  await d1.locator('.time-sort').click();
  await expect.poll(() => titles(page)).toEqual(['아침 산책', '점심', '다음 구간', '저녁']);
  await expect(page.locator('.itin-day').nth(1).locator('.time-sort')).toHaveCount(0);
});

test('이 아래에 추가: 기장은 바로, 승객은 바구니로 그 자리에', async ({ page, browser }) => {
  const { url } = await createPlan(page);
  for (const t of ['가', '나', '다']) await add(page, { title: t });
  const row = page.locator('.itinerary .tl-row').filter({ hasText: '가' }).first();
  await row.hover();
  await page.click('[aria-label="가 아래에 일정 추가"]');
  await fillItem(page, { title: '끼움' });
  await expect.poll(() => titles(page)).toEqual(['가', '끼움', '나', '다']);

  const { page: g, ctx } = await newPerson(browser);
  await g.addInitScript(() => localStorage.setItem('sdt:name', '손님'));
  await boardAsGuest(g, url);
  await g.locator('.itinerary .tl-row').filter({ hasText: '나' }).first().hover();
  await g.click('[aria-label="나 아래에 일정 추가"]');
  await fillItem(g, { title: '승객 제안' });
  await expect(g.locator('.basket')).toContainText('추가 1');
  await expect.poll(() => titles(g)).toEqual(['가', '끼움', '나', '승객 제안', '다']);
  await ctx.close();
});

test('끌어서 순서 바꾸기 · 손잡이 키보드', async ({ page }) => {
  await createPlan(page);
  for (const t of ['하나', '둘', '셋']) await add(page, { title: t });
  const grip = (t: string) => page.locator('.itinerary .tl-row').filter({ hasText: t }).first().locator('.tl-grip');
  await page.locator('.itin-day').first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const from = (await grip('셋').boundingBox())!;
  const to = (await page.locator('.itinerary .tl-row').filter({ hasText: '하나' }).first().boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + ((to.y + 5 - (from.y + from.height / 2)) * i) / 8);
  await expect(page.locator('.tl-row.drop-before')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => titles(page)).toEqual(['셋', '하나', '둘']);

  // 키보드: 손잡이에서 ↓
  await grip('셋').focus();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => titles(page)).toEqual(['하나', '셋', '둘']);
});

test('모바일: 첫날만 펴고 나머지 접기 · 날짜 칩으로 이동 · 가로 넘침 없음', async ({ page, browser }) => {
  const { url } = await createPlan(page);
  for (const day of [1, 2, 3]) for (const t of ['아침', '점심', '저녁']) await add(page, { day, title: `${day}일 ${t}`, time: t === '아침' ? '08:00' : t === '점심' ? '12:00' : '18:00' });
  await add(page, { day: 2, title: '숙소 체크인', kind: '숙소' });

  const { page: m, ctx } = await newPerson(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await skipGate(ctx);
  await m.goto(url);
  const day = (n: number) => m.locator('.itin-day').nth(n - 1);
  await expect(day(1).locator('.itin-body')).toBeVisible();
  await expect(day(2).locator('.itin-body')).toBeHidden();
  await expect(day(3).locator('.itin-body')).toBeHidden();
  // 접힌 날도 곳 수는 보인다
  await expect(day(2).locator('.itin-fold')).toContainText('4곳');
  await expect(day(2).locator('.itin-fold')).toHaveAttribute('aria-expanded', 'false');
  expect(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  const folded = await m.evaluate(() => document.documentElement.scrollHeight);

  // 다 펴면 더 길다
  await day(2).locator('.itin-fold').click();
  await day(3).locator('.itin-fold').click();
  await expect(day(3).locator('.itin-body')).toBeVisible();
  const opened = await m.evaluate(() => document.documentElement.scrollHeight);
  expect(opened - folded).toBeGreaterThan(250); // 둘러보는 비회원이라 날마다 '일정 추가' 단추는 없다
  expect(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);

  // 접은 상태는 이 탭에서 기억한다
  await day(1).locator('.itin-fold').click();
  await day(2).locator('.itin-fold').click();
  await day(3).locator('.itin-fold').click();
  await m.reload();
  await expect(day(1).locator('.itin-body')).toBeHidden();
  await expect(day(3).locator('.itin-body')).toBeHidden();

  // 날짜 칩: 그날을 펴고 그 자리로
  await m.click('.itin-jump .ij-chip:has-text("03")');
  await expect(day(3).locator('.itin-body')).toBeVisible();
  await expect(day(3).locator('.itin-day-head')).toBeInViewport();
  await ctx.close();
});

test('일정 사이 이동수단: 눌러서 고르면 구글 길찾기도 그 수단으로', async ({ page }) => {
  await createPlan(page);
  await add(page, { title: '센소지', time: '10:00', place: '센소지' });
  await add(page, { title: '스카이트리', place: '스카이트리' });
  // 새 일정 창에는 '이동' 종류가 없다 (이동은 일정 사이 이동수단 칸이 맡는다)
  await page.locator('.itin-day').first().locator('.itin-add').click();
  await openMore(page);
  await expect(page.locator('.sdt-modal[open] [aria-label="종류"] [role=radio]').filter({ hasText: '이동' })).toHaveCount(0);
  await page.click('.sdt-modal[open] .sdt-modal-head button');
  // 정하기 전에는 일정 사이에 아무것도 없다
  const go = page.locator('.tl-go');
  await expect(go).toHaveCount(0);
  // 일정을 눌러 펼치면 "여기까지" 가는 방법을 고른다
  const row = page.locator('.tl-row').filter({ hasText: '스카이트리' });
  await row.click();
  await row.locator('.tl-goset [role=radio]', { hasText: '걸어서' }).click();
  await expect(go).toHaveCount(1);
  await expect(go).toContainText('걸어서');
  await expect(go.locator('.leg-dir')).toHaveAttribute('href', /google\.com\/maps\/dir\/\?api=1&origin=35\.7148\d*,139\.7967\d*&destination=35\.7101\d*,139\.8107\d*&travelmode=walking/);
  await page.reload();
  await expect(page.locator('.tl-go')).toContainText('걸어서');
  // 고른 것을 다시 누르면 비운다
  await page.locator('.tl-row').filter({ hasText: '스카이트리' }).click();
  await page.locator('.tl-goset [role=radio][aria-checked=true]').click();
  await expect(page.locator('.tl-go')).toHaveCount(0);
});

test('비용은 통화 기호로', async ({ page }) => {
  await createPlan(page);
  // 해외 계획의 새 일정은 기본이 현지 통화(엔)라서 원화를 골라 넣는다
  await add(page, { title: '라멘', cost: 12000, cur: '원' });
  await add(page, { title: '전망대', cost: 30000, cur: '원' });
  await expect(page.locator('.tl-row').filter({ hasText: '라멘' }).locator('.tl-sub')).toContainText('₩12,000');
});

// 끝 시각·상태·현지 통화는 일정 창(영역 A)에 입력 칸이 생겨야 화면으로 넣을 수 있다
test('새 칸 표시: 끝 시각 · 상태 배지 · 현지 통화 비용', async ({ page }) => {
  await page.route('https://open.er-api.com/**', (r) => r.fulfill({ json: { rates: { JPY: 0.108 } } }));
  await createPlan(page, { place: '도쿄' });
  await add(page, { title: '특급 쿠사츠', time: '13:07', end: '15:26', tag: '예약 완료' });
  await add(page, { title: '텐잔 토지쿄', time: '14:00', cost: 1450 });
  const train = page.locator('.tl-row').filter({ hasText: '특급 쿠사츠' });
  await expect(train).toContainText('13:07');
  await expect(train).toContainText('15:26');
  await expect(train).toContainText('예약 완료');
  const onsen = page.locator('.tl-row').filter({ hasText: '텐잔' });
  await expect(onsen).toContainText('¥1,450');
  // 원화로 어림한 값은 줄을 펼치면 보인다
  await onsen.click();
  await expect(onsen.locator('.tl-meta')).toContainText('₩');
});

test('먼 거리: 300km 넘게 떨어진 장소는 총 이동에서 빼고 경고', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await add(page, { title: '시부야', place: '시부야' });
  await add(page, { title: '센소지', place: '센소지' });
  await add(page, { title: '바다 보기', place: '강릉' });
  await add(page, { title: '스카이트리', place: '스카이트리' });
  const far = page.locator('.tl-row.is-far');
  await expect(far).toHaveCount(1);
  await expect(far).toContainText('바다 보기');
  await expect(far.locator('.ri-far')).toContainText('멀리 떨어진 장소');
  const km = Number((await page.locator('.route-km').textContent())!.replace(/[^\d.]/g, ''));
  expect(km).toBeGreaterThan(0);
  expect(km).toBeLessThan(50);
});

test('먼 거리 예외: 공항 이동 구간은 거리에서만 빼고 경고하지 않는다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await add(page, { title: '✈ 강릉 출발', place: '강릉' });
  await add(page, { title: '하네다공항 도착', place: '하네다' });
  await add(page, { title: '센소지', place: '센소지' });
  await expect(page.locator('.tl-row.is-far')).toHaveCount(0);
  const km = Number((await page.locator('.route-km').textContent())!.replace(/[^\d.]/g, ''));
  expect(km).toBeLessThan(50);
});
