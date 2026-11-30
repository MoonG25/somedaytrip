// 아이폰 사파리 엔진(WebKit): 손가락으로 쓰는 타임라인과 일정 창
// 크롬에서는 멀쩡한데 사파리에서만 장소 칸이 창 밖으로 27px 넘친 적이 있다 (2026-11-30)
import { test, expect, createPlan, addItem } from './fixtures';

const M = '.sdt-modal[open]';

test('줄을 눌러야 버튼이 나오고, 고른 장소가 있어도 일정 창이 옆으로 넘치지 않는다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await addItem(page, { title: '치이카와랜드', place: '캐릭터' });
  await addItem(page, { title: '센소지', place: '센소지' });

  const row = page.locator('.tl-row').first();
  // 펼치기 전에는 버튼이 없다. 점을 눌러도 펼쳐진다
  await expect(row.locator('.tl-acts')).toBeHidden();
  await row.locator('.tl-dot').tap();
  await expect(row.locator('.tl-acts')).toBeVisible();
  await row.locator('.tl-dot').tap();
  await expect(row.locator('.tl-acts')).toBeHidden();
  // 접힌 줄의 점은 끌어 옮기는 손잡이가 아니다 (그 위로 쓸어내리면 화면이 넘어간다)
  expect(await row.locator('.tl-dot').evaluate((e) => getComputedStyle(e).touchAction)).not.toBe('none');
  await row.locator('.tl-title').tap();
  await expect(row.locator('.tl-acts')).toBeVisible();
  expect(await row.locator('.tl-dot').evaluate((e) => getComputedStyle(e).touchAction)).toBe('none');
  // 화면 전체가 옆으로 밀리지 않는다
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  await row.locator('[aria-label=고치기]').tap();
  const form = page.locator(`${M} .item-form`);
  await form.waitFor();
  await expect(page.locator(`${M} .place-chosen`)).toContainText('ちいかわらんど');
  const over = () => form.evaluate((f) => f.scrollWidth - f.clientWidth);
  expect(await over()).toBeLessThanOrEqual(0);
  // "더 적기"를 펴도 마찬가지
  await page.locator(`${M} .more-fields summary`).tap();
  await expect(page.locator(`${M} [aria-label="종류"]`)).toBeVisible();
  expect(await over()).toBeLessThanOrEqual(0);
  // 장소 칸의 오른쪽 끝이 창 안에 있다
  const box = await page.locator(`${M} .place-chosen`).evaluate((e) => e.getBoundingClientRect().right);
  const edge = await form.evaluate((f) => f.getBoundingClientRect().right);
  expect(box).toBeLessThanOrEqual(edge + 0.5);
});

test('펼친 줄 아래의 +로 그 자리에 일정을 끼운다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await addItem(page, { title: '가' });
  await addItem(page, { title: '나' });
  const row = page.locator('.tl-row').filter({ hasText: '가' });
  await expect(row.locator('.tl-below')).toBeHidden();
  await row.locator('.tl-title').tap();
  await row.locator('.tl-below').tap();
  await page.locator(`${M} .item-form input.inp`).first().fill('끼움');
  await page.locator(`${M} button[type=submit]`).tap();
  await expect(page.locator(`${M} .item-form`)).toHaveCount(0);
  await expect(page.locator('.tl-row .tl-title strong')).toHaveText(['가', '끼움', '나']);
});

test('여기까지 가는 방법: 펼친 줄에서 고르면 일정 사이에 보이고, 다시 누르면 지워진다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await addItem(page, { title: '센소지', place: '센소지' });
  await addItem(page, { title: '스카이트리', place: '스카이트리' });
  const row = page.locator('.tl-row').filter({ hasText: '스카이트리' });
  await row.locator('.tl-title').tap();
  await row.locator('.tl-goset [role=radio]', { hasText: '대중교통' }).tap();
  await expect(page.locator('.tl-go')).toContainText('대중교통');
  await expect(page.locator('.tl-go .leg-dir')).toHaveAttribute('href', /travelmode=transit/);
  const again = page.locator('.tl-row').filter({ hasText: '스카이트리' });
  if (!(await again.evaluate((e) => e.classList.contains('on')))) await again.locator('.tl-title').tap();
  await again.locator('.tl-goset [role=radio][aria-checked=true]').tap();
  await expect(page.locator('.tl-go')).toHaveCount(0);
});
