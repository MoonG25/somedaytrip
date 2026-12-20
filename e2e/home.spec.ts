// 홈 · 내 계획(브라우저 저장 + 쿠키 백업) · 지갑 알림 · 검색용 HTML · 반복 새로고침 없음
import { test, expect, createPlan, newPerson, boardAsGuest, collectErrors, finishTrip, uploadPhoto, viewAsVisitor } from './fixtures';

test('홈: 서버가 그린 글자 · 예시 계획 없음', async ({ page, request }) => {
  const errs = collectErrors(page);
  const html = await (await request.get('/')).text();
  expect(html).toContain('Someday');
  expect(html).not.toContain('예시 계획');
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  expect(errs).toEqual([]);
});

test('홈에 들어가도 요청이 반복되지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sdt:mine', JSON.stringify(['no-such-plan'])));
  let posts = 0;
  page.on('request', (r) => r.method() === 'POST' && posts++);
  await page.goto('/');
  await page.waitForTimeout(6000);
  expect(posts).toBeLessThanOrEqual(2);
});

test('내 계획: 저장소를 지워도 쿠키로, 쿠키를 지워도 저장소로 되살아난다', async ({ page, browser }) => {
  const { url, id } = await createPlan(page);
  const { page: g, ctx } = await newPerson(browser);
  await viewAsVisitor(g, url); // 로그인하지 않은 브라우저: 내 계획은 이 브라우저(저장소·쿠키)에만
  await g.evaluate(() => localStorage.clear());
  await g.goto('/');
  await expect(g.locator('[data-mine]')).toBeVisible();
  expect(await g.evaluate(() => localStorage.getItem('sdt:mine'))).toContain(id);
  await expect(g.locator('.wallet-bar')).toContainText('이 브라우저에만');
  await ctx.clearCookies();
  await g.goto('/');
  await expect(g.locator('[data-mine]')).toBeVisible();
  // 지갑 알림 닫으면 다시 안 뜸
  await g.click('.wallet-bar .wb-close');
  await g.reload();
  await g.waitForTimeout(1500);
  await expect(g.locator('.wallet-bar')).toHaveCount(0);
  await ctx.close();
});

test('모바일 주요 화면에 가로 넘침이 없다', async ({ browser }) => {
  const { page, ctx } = await newPerson(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const { url } = await createPlan(page);
  for (const p of ['/', '/new', '/signup', '/login', '/privacy', new URL(url).pathname]) {
    await page.goto(p);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), p).toBe(false);
  }
  await ctx.close();
});

test('홈 첫 화면: 상태 전광판은 소개 글 오른쪽 끝, 여섯 칸 한 줄, 숫자는 플랩으로 넘어가 멈춘다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const stats = page.locator('.plans-stats');
  await expect(stats).toBeVisible({ timeout: 20_000 });
  const m = await page.evaluate(() => {
    const foot = document.querySelector('.plans-hero-foot')!.getBoundingClientRect();
    const s = document.querySelector('.plans-stats')!.getBoundingClientRect();
    const t = document.querySelector('.plans-hero-text')!.getBoundingClientRect();
    const tops = [...document.querySelectorAll('.plans-stats > div')].map((d) => Math.round(d.getBoundingClientRect().top));
    return { rightGap: foot.right - s.right, besideText: s.left > t.left + 300 && s.top < t.bottom, rows: new Set(tops).size, cells: tops.length };
  });
  // 예전에는 제목 옆 자리가 모자라 숫자판이 아래 왼쪽으로 밀렸고, 여섯째 칸은 둘째 줄로 떨어졌다
  expect(Math.abs(m.rightGap)).toBeLessThan(1);
  expect(m.besideText).toBe(true);
  expect(m.cells).toBe(6);
  expect(m.rows).toBe(1);
  // 계획이 있는 '언젠가' 칸은 등이 켜지고, 플랩이 숫자로 멈춘다
  const dream = stats.locator('.tone-dream');
  await expect(dream).toHaveClass(/is-lit/);
  const n = (await dream.locator('.visually-hidden').textContent())!.replace('개', '');
  await expect.poll(() => dream.locator('.flap .fh-t:not(.fold-t) i').allTextContents().then((a) => String(Number(a.join(''))))).toBe(n);
});

test('홈: 다녀온 내 여행은 사진 몇 장과 사진첩·여행기로 가는 길, \'시간 났다!\'는 없다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url, id } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await uploadPhoto(page, browser, '#e66', 0);
  await uploadPhoto(page, browser, '#69c', 1);
  await page.goto('/');
  const sec = page.locator('.trips-album');
  await expect(sec).toBeVisible({ timeout: 20_000 });
  const trip = sec.locator('.ta-trip').filter({ has: page.locator(`a[href*="/p/${id}/"]`) });
  await expect(trip.locator('.ta-ph img')).toHaveCount(2);
  await expect(trip.getByRole('link', { name: '사진첩 →' })).toHaveAttribute('href', new RegExp(`/p/${id}/.*#album$`));
  await expect(trip.getByRole('link', { name: '여행기 쓰기' })).toHaveAttribute('href', new RegExp(`/p/${id}/.*#review$`));
  await expect(page.locator('.matcher')).toHaveCount(0);
  await expect(page.locator('[data-pick]')).toHaveCount(0);
  // 다른 사람(내 계획이 아님)에게는 이 여행 사진이 홈에 나오지 않는다
  const { page: g, ctx } = await newPerson(browser);
  await g.goto('/');
  await g.waitForTimeout(1500);
  await expect(g.locator(`.trips-album a[href*="/p/${id}/"]`)).toHaveCount(0);
  await ctx.close();
});
