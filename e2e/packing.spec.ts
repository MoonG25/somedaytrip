// 짐 싸기 연습: 끌어다 놓으면 규정대로 판정 · 눌러서 고르고 넣기 · 휴대폰은 길게 눌러 끌기 · 새로 고쳐도 남는다
import type { Locator, Page } from '@playwright/test';
import { test, expect, createPlan } from './fixtures';

const pack = (page: Page) => page.locator('#packing');
const trayItem = (page: Page, name: string) => pack(page).locator('.pk-tray .pk-chip', { hasText: name });
const inBag = (page: Page, bag: 'carry' | 'checked', name: string) => pack(page).locator(`.pk-bag.bag-${bag} .pk-item`, { hasText: name });

/** 자리가 멈출 때까지 기다렸다가 잰다 (위쪽 지도·사진이 늦게 차면 가방이 밀려 내려간다) */
async function stableBox(page: Page, l: Locator) {
  let a = await l.boundingBox();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(100);
    const b = await l.boundingBox();
    if (a && b && Math.abs(a.y - b.y) < 1 && Math.abs(a.x - b.x) < 1) return b;
    a = b;
  }
  return a!;
}

/** 마우스로 끌어다 놓기 (가방이 화면에 보이게 맞춘 뒤, 끄는 동안에도 가방 자리를 다시 잰다) */
async function dragTo(page: Page, name: string, bag: 'carry' | 'checked') {
  await pack(page).locator('.pk-bags').scrollIntoViewIfNeeded();
  await trayItem(page, name).scrollIntoViewIfNeeded();
  const target = pack(page).locator(`.pk-bag.bag-${bag}`);
  // 위쪽 화면(환율·지도 등)이 다 차고 자리가 멈춘 뒤에 잡는다
  await page.waitForLoadState('networkidle');
  await stableBox(page, target);
  await trayItem(page, name).hover();
  const from = (await trayItem(page, name).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    const to = (await target.boundingBox())!;
    await page.mouse.move(from.x + ((to.x + to.width / 2 - from.x) * i) / 12, from.y + ((to.y + 40 - from.y) * i) / 12);
  }
  await page.mouse.up();
}

test('일본 계획: 끌어다 놓으면 바로 판정하고, 이유와 출처를 보여 준다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await createPlan(page, { place: '도쿄' });
  await expect(pack(page)).toBeVisible();
  // 보조배터리를 위탁에 → 안 돼요, 기내로 옮기라고 (방금 넣은 판정은 가방 아래 칸에)
  await dragTo(page, '보조배터리', 'checked');
  const pb = inBag(page, 'checked', '보조배터리');
  await expect(pb).toHaveClass(/v-no/);
  const detail = pack(page).locator('#pk-detail');
  await expect(detail).toContainText('보조배터리 · 위탁 가방: 안 돼요');
  await expect(detail.locator('.pk-move')).toContainText('기내 가방에 넣으세요');
  await expect(detail.locator('.pk-src a').first()).toHaveAttribute('href', /^https:\/\//);
  await expect(pack(page).locator('.pk-result')).toContainText('고칠 것 1개');
  // 가방 안 물건을 다시 누르면 접히고, 또 누르면 펼쳐진다
  await pb.locator('.pk-chip').click();
  await expect(detail).toHaveCount(0);
  await pb.locator('.pk-chip').click();
  await expect(detail).toContainText('안 돼요');
  // 옮기기 버튼으로 기내로 → 조건 있음
  await detail.getByRole('button', { name: '기내로 옮기기' }).click();
  await expect(inBag(page, 'carry', '보조배터리')).toHaveClass(/v-cond/);
  await expect(pack(page).locator('.pk-result')).toContainText('조건 확인 1개');
  // 위스키는 위탁에 → 조건 (5L)
  await dragTo(page, '위스키', 'checked');
  await expect(inBag(page, 'checked', '위스키')).toHaveClass(/v-cond/);
  await expect(pack(page).locator('#pk-detail')).toContainText('5L');
  // 새로 고쳐도 담은 짐이 남는다 (이 브라우저에만)
  await page.reload();
  await expect(inBag(page, 'carry', '보조배터리')).toBeVisible();
  await expect(inBag(page, 'checked', '위스키')).toBeVisible();
  // 서랍으로 끌어 되돌리기 (글자가 같이 선택되지 않는다)
  await pack(page).locator('.pk-bags').scrollIntoViewIfNeeded();
  const w = await stableBox(page, inBag(page, 'checked', '위스키').locator('.pk-chip'));
  const tray = await stableBox(page, pack(page).locator('.pk-tray'));
  await page.mouse.move(w.x + 20, w.y + w.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(w.x + 20, w.y + ((tray.y + 30 - w.y) * i) / 10);
  await page.mouse.up();
  await expect(inBag(page, 'checked', '위스키')).toHaveCount(0);
  await expect(trayItem(page, '위스키')).toBeVisible();
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
});

test('끌지 않고: 물건을 눌러 고른 뒤 가방을 눌러 넣는다 (키보드도)', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await trayItem(page, '맥미니').click();
  await expect(pack(page).locator('.pk-tray-hint')).toContainText('맥미니');
  await pack(page).locator('.pk-bag.bag-carry .pk-here').click();
  await expect(inBag(page, 'carry', '맥미니')).toHaveClass(/v-ok/);
  await expect(pack(page).locator('.pk-result')).toContainText('모두 괜찮아요');
  // 키보드: Tab으로 물건에 가서 Enter, 가방의 '여기에 넣기'
  await trayItem(page, '고기').focus();
  await page.keyboard.press('Enter');
  await pack(page).locator('.pk-bag.bag-checked .pk-here').focus();
  await page.keyboard.press('Enter');
  await expect(inBag(page, 'checked', '고기')).toHaveClass(/v-no/);
  const detail = pack(page).locator('#pk-detail');
  await expect(detail.locator('.pk-move')).toContainText('두 가방 모두 안 돼요');
  // 둘 다 안 되는 물건에는 옮기기 없이 빼기만
  await expect(detail.getByRole('button', { name: /옮기기/ })).toHaveCount(0);
  await detail.getByRole('button', { name: '빼기' }).click();
  await expect(inBag(page, 'checked', '고기')).toHaveCount(0);
  await expect(trayItem(page, '고기')).toBeVisible();
});

test('일본이 아닌 해외 계획에는 나오지 않는다 (규정을 김포↔하네다 기준으로만 확인했다)', async ({ page }) => {
  await createPlan(page, { place: '런던' });
  await expect(page.locator('.itinerary')).toBeVisible();
  await expect(pack(page)).toHaveCount(0);
});
