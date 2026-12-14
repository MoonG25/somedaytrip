// 갤럭시 Z 폴드8 (접음·펼침): 탑승권의 보안 인쇄 — 홀로그램 씰·빨간 일련번호·미세 문자가
// 스텁·본문의 글자와 겹치지 않고, 휴대폰을 기울이면 홀로그램 빛이 움직인다 (2026-12-03)
import type { Page } from '@playwright/test';
import { test, expect, createPlan, finishTrip } from './fixtures';

const BIG = '.ticket--big';

/** 휴대폰 기울기: 들고 있는 자세 → 오른쪽 앞으로 기울임 */
async function tilt(page: Page, beta: number, gamma: number) {
  await page.evaluate(([b, g]) => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: b, gamma: g })), [beta, gamma]);
  await page.waitForTimeout(80);
}

/** a와 겹친 요소 이름들. 글자는 상자가 아니라 실제로 그려진 글자 범위로 잰다
 *  (경유 줄처럼 줄 전체 폭 상자에 글자만 오른쪽에 있는 경우가 있다) */
async function overlaps(page: Page, a: string, others: string[]) {
  return page.evaluate(
    ([sa, so]) => {
      const hit = (x: DOMRect, y: DOMRect) => !(x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top);
      const inked = (e: Element) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        const b = r.getBoundingClientRect();
        return b.width && b.height ? b : e.getBoundingClientRect();
      };
      const ra = document.querySelector(sa)!.getBoundingClientRect();
      return so.flatMap((s) => [...document.querySelectorAll(s)].filter((e) => (e as HTMLElement).offsetParent !== null && hit(ra, inked(e))).map(() => s));
    },
    [a, others] as const
  );
}

test('탑승권: 씰에 도착 코드, 일련번호는 계획 주소와 다르고, 아무 글자도 덮지 않는다', async ({ page }) => {
  const { id } = await createPlan(page, { place: '도쿄' });
  const code = (await page.locator(`${BIG} .tk-port.to b`).innerText()).trim();
  await expect(page.locator(`${BIG} .tk-seal b`)).toHaveText(code);
  const serial = (await page.locator(`${BIG} .tk-serial`).innerText()).trim();
  expect(serial).toMatch(/^No\. [A-Z?]{2} \d{6}$/);
  expect(serial.toLowerCase()).not.toContain(id.toLowerCase());
  await expect(page.locator(`${BIG} .tk-fields`)).toHaveAttribute('data-micro', /SOMEDAYTRIP·SEL→/);
  // 다녀온 표가 아니면 마스킹테이프는 없다
  await expect(page.locator(`${BIG} .tk-tape`)).toHaveCount(0);

  // 씰은 스텁 안, 게이트·D-day·바코드와 안 겹친다
  const stub = await page.locator(`${BIG} .tk-stub`).boundingBox();
  const seal = await page.locator(`${BIG} .tk-seal`).boundingBox();
  expect(stub && seal && seal.x >= stub.x && seal.x + seal.width <= stub.x + stub.width + 0.5 && seal.y >= stub.y && seal.y + seal.height <= stub.y + stub.height + 0.5).toBe(true);
  expect(await overlaps(page, `${BIG} .tk-seal`, [`${BIG} .tk-gate`, `${BIG} .tk-dday`, `${BIG} .barcode`])).toEqual([]);
  // 일련번호는 본문 글자(도착지·경유·제목·필드·칩)와 안 겹친다
  expect(await overlaps(page, `${BIG} .tk-serial`, [`${BIG} .tk-port b`, `${BIG} .tk-port span`, `${BIG} .tk-name`, `${BIG} .tk-fields dt`, `${BIG} .tk-fields dd`, `${BIG} .tk-chip`])).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test('기울이면 홀로그램 빛이 움직이고, 가만히 있으면 광택이 사라진다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  const link = page.locator(`${BIG} .ticket-link`);
  await expect(link).toHaveAttribute('data-holo-bound', '1');
  await tilt(page, 40, 0); // 들고 있는 자세가 기준
  await tilt(page, 46, 12);
  await expect(link).toHaveClass(/holo-live/);
  // 펼친 폴드는 가로로 들어 좌우·앞뒤 축이 바뀐다 → 어느 쪽이든 빛이 가운데(0.5)에서 벗어나면 된다
  const [hx, hy] = await link.evaluate((el) => ['--hx', '--hy'].map((k) => Number(el.style.getPropertyValue(k))));
  expect(Math.max(Math.abs(hx - 0.5), Math.abs(hy - 0.5))).toBeGreaterThan(0.15);
  await expect.poll(() => link.locator('.tk-holo').evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.3);
  // 기준 자세로 돌아오면(가만히) 광택은 0 쪽으로
  for (let i = 0; i < 6; i++) await tilt(page, 40, 0);
  await expect.poll(() => link.locator('.tk-holo').evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(0.25);
});

// 운영 도쿄 계획(경유 하코네·쿠사츠)이 다녀옴이 되자 접은 화면에서 도착 도장이 경유 줄을 덮었다 (2026-12-14)
test('다녀온 표: 도착 도장·마스킹테이프가 있고, 도장이 경유 도시·이름을 덮지 않는다', async ({ page, browser }) => {
  await page.goto('/new');
  await page.fill('input[name=q]', '도쿄');
  await page.locator('#ac-dest li[data-i]').first().waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.dest-card:not([hidden])').waitFor();
  await page.click('[data-via-open]');
  await page.fill('input[name=vq]', '오사카');
  await page.locator('#ac-via li[data-i]').first().waitFor();
  await page.keyboard.press('Enter');
  await page.click('[data-when="someday"]');
  await page.click('.composer-actions [data-save]');
  await page.locator('.issue-modal[open]').waitFor();
  await page.fill('.issue-modal input[name=ownerName]', '기장');
  await page.fill('.issue-modal input[name=pw]', 'test1234');
  await page.click('[data-issue]');
  await page.waitForURL(/\/p\/\w+\//, { timeout: 20_000 });
  await page.locator('.sdt-modal[open]').waitFor();
  await page.click('.sdt-modal[open] .sdt-modal-head button');
  await finishTrip(page, browser, page.url().split('?')[0]);
  await page.reload();
  await expect(page.locator(`${BIG} .tk-stamp--arrived`)).toBeVisible();
  await expect(page.locator(`${BIG} .tk-via`)).toContainText('오사카');
  await expect(page.locator('.ticket--big > .tk-tape')).toHaveCount(2);
  // 도장이 다 찍힌 뒤(쾅 찍히는 움직임이 끝난 뒤) 잰다
  await page.waitForTimeout(1300);
  expect(await overlaps(page, `${BIG} .tk-stamp--arrived`, [`${BIG} .tk-port b`, `${BIG} .tk-port span`, `${BIG} .tk-via`, `${BIG} .tk-name`, `${BIG} .tk-fields`, `${BIG} .tk-chip`])).toEqual([]);
});

test.describe('움직임 줄이기', () => {
  test.use({ reducedMotion: 'reduce' });
  test('기울여도 빛이 움직이지 않고, 씰도 돌지 않는다', async ({ page }) => {
    await createPlan(page, { place: '도쿄' });
    const link = page.locator(`${BIG} .ticket-link`);
    await tilt(page, 40, 0);
    await tilt(page, 46, 12);
    await expect(link).not.toHaveClass(/holo-live/);
    expect(await link.locator('.tk-seal-foil').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  });
});
