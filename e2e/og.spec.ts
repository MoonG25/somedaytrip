// 공유 미리보기 그림(OG): 사이트 탑승권처럼 홀로그램·구멍 절취선이 들어간 그림이 나오는지, 주소에 그림 판이 붙는지.
// 그림은 e2e/out/og-1220/에 저장해 눈으로 본다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, createPlan, finishTrip, skipGate } from './fixtures';
import { OG_REV } from '../src/lib/og-rev';

const OUT = 'e2e/out/og-1220';
mkdirSync(OUT, { recursive: true });

/** og:image 주소를 읽어 그림을 받고, 1200×630 PNG인지 본다 */
async function grab(page: import('@playwright/test').Page, name: string) {
  const src = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(src).toBeTruthy();
  // 빌드 때 사이트 주소가 운영 주소로 박혀 og:image가 운영을 가리킬 수 있다 → 경로만 떼서 이 테스트 서버에서 받는다
  const u = new URL(src!, page.url());
  const res = await page.request.get(u.pathname + u.search);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
  const png = await res.body();
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);
  writeFileSync(`${OUT}/${name}.png`, png);
  return src!;
}

test('홈 공유 그림: 새 판 주소로 나온다', async ({ page }) => {
  await page.goto('/');
  const src = await grab(page, 'brand');
  // 운영(그림 판 1)의 홈 그림 주소 해시와 달라야 카카오톡이 새로 받는다
  expect(src).not.toContain('d70e56fba9cdf57d');
});

test('계획 공유 그림: 언젠가 표와 다녀온 표(테이프·도착 도장)', async ({ page, browser }) => {
  test.setTimeout(150_000);
  await skipGate(page.context());
  const { url } = await createPlan(page);
  await page.goto(url);
  const src = await grab(page, 'plan-dream');
  expect(src).toContain(`opengraph-image?v=${OG_REV}.`);
  await page.locator('.ticket--big').screenshot({ path: `${OUT}/site-dream.png` });

  await finishTrip(page, browser, url);
  await page.goto(url);
  await expect(page.locator('.ticket--big.tone-done')).toBeVisible();
  await grab(page, 'plan-done');
  await page.locator('.ticket--big').screenshot({ path: `${OUT}/site-done.png` });
});
