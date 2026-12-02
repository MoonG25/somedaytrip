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

/** 마우스로 끌어다 놓기. 계획 화면은 새 소식을 받아 위쪽이 다시 그려지면 자리가 바뀌므로,
 *  잡기 직전에 손 밑이 그 물건인지 확인하고, 끄는 동안에도 가방 자리를 다시 잰다. 놓친 끌기는 다시 해 본다. */
async function dragTo(page: Page, name: string, bag: 'carry' | 'checked') {
  const target = pack(page).locator(`.pk-bag.bag-${bag}`);
  await expect(async () => {
    await pack(page).locator('.pk-bags').scrollIntoViewIfNeeded();
    await trayItem(page, name).scrollIntoViewIfNeeded();
    await stableBox(page, target);
    const from = await stableBox(page, trayItem(page, name));
    const x = from.x + from.width / 2;
    const y = from.y + from.height / 2;
    const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.pk-chip')?.textContent ?? '', { x, y });
    expect(under).toContain(name);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      const to = (await target.boundingBox())!;
      await page.mouse.move(x + ((to.x + to.width / 2 - x) * i) / 12, y + ((to.y + 40 - y) * i) / 12);
    }
    await page.mouse.up();
    await expect(inBag(page, bag, name)).toHaveCount(1, { timeout: 1500 });
  }).toPass({ timeout: 30_000 });
}

test('일본 계획: 끌어다 놓으면 바로 판정하고, 이유와 출처를 보여 준다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await createPlan(page, { place: '도쿄' });
  await expect(pack(page)).toBeVisible();
  // 보조배터리를 캐리어에 → 안 돼요, 기내로 옮기라고 (방금 넣은 판정은 가방 아래 칸에)
  await dragTo(page, '보조배터리', 'checked');
  const pb = inBag(page, 'checked', '보조배터리');
  await expect(pb).toHaveClass(/v-no/);
  const detail = pack(page).locator('#pk-detail');
  await expect(detail).toContainText('보조배터리 · 캐리어: 안 돼요');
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
  // 위스키는 캐리어에 → 조건 (5L)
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

test('기내 가방의 액체는 몇 개인지 세어 1L 지퍼백 하나에 넣으라고 알려 준다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  const put = async (name: string, bag: 'carry' | 'checked') => {
    await trayItem(page, name).click();
    await pack(page).locator(`.pk-bag.bag-${bag} .pk-here`).click();
  };
  await put('스킨·로션', 'carry');
  await put('향수', 'carry');
  await put('립스틱', 'carry');
  // 못 드는 큰 병(생수)은 세지 않고 ✕로 알려 준다
  await put('생수', 'carry');
  await expect(inBag(page, 'carry', '생수')).toHaveClass(/v-no/);
  await expect(pack(page).locator('.pk-pouch')).toContainText('액체 2개');
  // 캐리어 쪽 이름
  await expect(pack(page).locator('.pk-bag.bag-checked .pk-bag-head b')).toHaveText('캐리어');
  await put('헤드폰', 'checked');
  await expect(pack(page).locator('#pk-detail')).toContainText('헤드폰·무선 이어폰 · 캐리어: 조건 있음');
});

test('일본이 아닌 해외 계획에는 나오지 않는다 (규정을 김포↔하네다 기준으로만 확인했다)', async ({ page }) => {
  await createPlan(page, { place: '런던' });
  await expect(page.locator('.itinerary')).toBeVisible();
  await expect(pack(page)).toHaveCount(0);
});
