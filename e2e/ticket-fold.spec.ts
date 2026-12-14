// 갤럭시 Z 폴드8 (접음·펼침): 탑승권의 보안 인쇄 — 홀로그램 씰·빨간 일련번호·미세 문자가
// 스텁·본문의 글자와 겹치지 않고, 휴대폰을 기울이면 홀로그램 빛이 움직인다 (2026-12-03)
import type { Browser, Page } from '@playwright/test';
import { test, expect, createPlan, newPerson, boardAsGuest, seoulDay } from './fixtures';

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

/** 경유 도시가 있는 도쿄 여행 (기장) → 계획 주소 */
async function tokyoViaOsaka(page: Page) {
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
  const url = page.url().split('?')[0];
  // 운영 도쿄 계획처럼 태그가 탑승권 바로 위 줄에 오게 (태그는 고치기 화면에서만 넣는다)
  const id = url.split('/p/')[1].split('/')[0];
  await page.goto(`/p/${id}/edit`);
  for (const t of ['겨울', '온천', '하코네', '쿠사츠']) {
    await page.fill('input[name=tagIn]', t);
    await page.press('input[name=tagIn]', 'Enter');
  }
  await page.click('[data-save]');
  await page.waitForURL(new RegExp(`/p/${id}/`));
  await expect(page.locator('.plan-tags li')).toHaveCount(4);
  return url;
}

/** 승객이 출발일·기간을 고치자고 하고 기장이 반영한다 (오늘 기준 start일, days일) */
async function moveTrip(page: Page, browser: Browser, url: string, start: number, days: number) {
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '민지');
  await g.click('text=정보 고치자고 하기');
  await g.locator('.sdt-modal[open] input[type=date]').fill(seoulDay(start));
  await g.locator('.sdt-modal[open] input[type=number]').first().fill(String(days));
  await g.locator('.sdt-modal[open] input[placeholder="예: 민지"]').fill('민지');
  await g.locator('.sdt-modal[open] button[type=submit]').click();
  await expect(g.locator('.meta-pend li').first()).toBeVisible();
  await ctx.close();
  await page.goto(url);
  while (await page.locator('.meta-pend li button:has-text("반영")').count()) {
    const n = await page.locator('.meta-pend li').count();
    await page.locator('.meta-pend li button:has-text("반영")').first().click();
    await expect(page.locator('.meta-pend li')).toHaveCount(n - 1);
  }
  await page.reload();
}

const TEXTS = [`${BIG} .tk-port b`, `${BIG} .tk-port span`, `${BIG} .tk-via`, `${BIG} .tk-name`, `${BIG} .tk-fields`, `${BIG} .tk-chip`];

// 탑승권 바깥: 위쪽 태그·공개 배지·돌아가기, 옆(좁으면 아래) 남은 날 칸
const AROUND = ['.plan-hero-top li', '.plan-hero-top .vis-badge', '.plan-hero-top a', '.plan-count .eyebrow', '.plan-count p', '.plan-count b'];

/** 좁은 폰(360·393)과 이 기기 폭에서 도장이 글자를 덮지 않는다. 마스킹테이프는 표 바깥 글자를 덮지 않는다 */
async function stampClear(page: Page, stamp: string) {
  const own = page.viewportSize()!;
  for (const w of [360, 393, own.width]) {
    await page.setViewportSize({ width: w, height: own.height });
    await page.locator(BIG).scrollIntoViewIfNeeded();
    // 도장이 다 찍힌 뒤(쾅 찍히는 움직임이 끝난 뒤) 잰다
    await page.waitForTimeout(1300);
    const box = await page.locator(`${BIG} ${stamp}`).boundingBox();
    expect(await overlaps(page, `${BIG} ${stamp}`, TEXTS), `${w}px: 도장(폭 ${Math.round(box!.width)}px)이 덮은 글자`).toEqual([]);
    for (const tape of ['.ticket--big > .tk-tape:not(.tk-tape--b)', '.ticket--big > .tk-tape--b']) {
      if (!(await page.locator(tape).count())) continue;
      expect(await overlaps(page, tape, AROUND), `${w}px: 마스킹테이프(${tape})가 덮은 글자`).toEqual([]);
    }
  }
}

// 운영 도쿄 계획(경유 하코네·쿠사츠)이 다녀옴이 되자 접은 화면에서 도착 도장이 경유 줄을 덮었다 (2026-12-14).
// 좁은 큰 탑승권의 도장 자리 규칙이 큰 탑승권 규칙보다 가벼워 적용되지 않았고, 왼쪽 30%에 두면 좁은 폰에서 SEL에 붙었다
test('다녀온 표: 도착 도장·마스킹테이프, 도장은 경유 도시·이름·공항 코드를 덮지 않는다', async ({ page, browser }) => {
  const url = await tokyoViaOsaka(page);
  await moveTrip(page, browser, url, -6, 3);
  await expect(page.locator(`${BIG} .tk-stamp--arrived`)).toBeVisible();
  await expect(page.locator(`${BIG} .tk-via`)).toContainText('오사카');
  await expect(page.locator('.ticket--big > .tk-tape')).toHaveCount(2);
  await stampClear(page, '.tk-stamp--arrived');
});

test('여행 중인 표: 출국 도장도 경유 도시·이름·공항 코드를 덮지 않는다', async ({ page, browser }) => {
  const url = await tokyoViaOsaka(page);
  await moveTrip(page, browser, url, -1, 3);
  await expect(page.locator(`${BIG} .tk-stamp--trip`)).toContainText('DEPARTED');
  await expect(page.locator('.ticket--big > .tk-tape')).toHaveCount(0);
  await stampClear(page, '.tk-stamp--trip');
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
