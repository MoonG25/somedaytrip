// 아이폰(WebKit): 짐 싸기 연습은 길게 눌러 끌고, 그냥 쓸어 넘기면 화면이 스크롤된다
import { test, expect, createPlan } from './fixtures';

test('길게 눌러 끌어다 놓기 · 쓸어 넘기면 스크롤', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  const pack = page.locator('#packing');
  // 가방 머리가 화면 위쪽에 오게 (두 가방과 서랍 첫 줄이 함께 보인다)
  await pack.locator('.pk-bags').evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 70));
  await page.waitForTimeout(300);
  // 손가락 끌기를 포인터 이벤트로 직접 보낸다: 물건을 누르고 0.3초 기다린 뒤 끌기.
  // 계획 화면은 새 소식을 받아 다시 그려지면 자리가 바뀌므로, 위치는 보내기 직전에 그 자리에서 잰다.
  await page.evaluate(async () => {
    const root = document.querySelector('#packing')!;
    const chip = [...root.querySelectorAll<HTMLElement>('.pk-tray .pk-chip')].find((c) => c.textContent?.includes('보조배터리'))!;
    const a = chip.getBoundingClientRect();
    const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
    const fire = (type: string, x: number, y: number, target: EventTarget) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    fire('pointerdown', from.x, from.y, chip);
    await new Promise((r) => setTimeout(r, 320));
    const b = root.querySelector('.pk-bag.bag-checked')!.getBoundingClientRect();
    const to = { x: b.x + b.width / 2, y: b.y + 50 };
    for (let i = 1; i <= 10; i++) fire('pointermove', from.x + ((to.x - from.x) * i) / 10, from.y + ((to.y - from.y) * i) / 10, window);
    fire('pointerup', to.x, to.y, window);
  });
  await expect(pack.locator('.pk-bag.bag-checked .pk-item', { hasText: '보조배터리' })).toHaveClass(/v-no/);

  // 넣은 직후 판정은 가방 아래 칸에
  await expect(pack.locator('#pk-detail')).toContainText('안 돼요');
  // 길게 누르지 않고 바로 움직이면 끌기가 아니다 (스크롤하려던 것)
  const chip2 = pack.locator('.pk-tray .pk-chip', { hasText: '노트북' });
  await chip2.scrollIntoViewIfNeeded();
  await chip2.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const y = r.y + r.height / 2;
    const fire = (type: string, yy: number, target: EventTarget) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 8, pointerType: 'touch', isPrimary: true, clientX: x, clientY: yy, button: 0, buttons: 1 }));
    fire('pointerdown', y, el);
    for (let i = 1; i <= 6; i++) fire('pointermove', y - i * 15, window);
    fire('pointercancel', y - 90, window);
  });
  await expect(pack.locator('.pk-bag .pk-item', { hasText: '노트북' })).toHaveCount(0);
  await expect(pack.locator('.pk-ghost')).toHaveCount(0);

  // 눌러서 고르고 가방 누르기도 된다
  await chip2.tap();
  await pack.locator('.pk-bag.bag-carry .pk-here').tap();
  await expect(pack.locator('.pk-bag.bag-carry .pk-item', { hasText: '노트북' })).toHaveClass(/v-ok/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
