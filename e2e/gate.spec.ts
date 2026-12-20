// 탑승 수속: 링크로 처음 오면 탑승권 → 회원은 내 이름으로, 비회원은 둘러보기나 로그인 → 스텁 뜯고 입장
import { test, expect, createPlan, newPerson, join } from './fixtures';

test('승객: 처음엔 수속, 스텁을 잡아 뜯으면 입장, 다시 오면 바로', async ({ page, browser }) => {
  const { url } = await createPlan(page);
  const { page: g, ctx } = await newPerson(browser);
  const { nick } = await join(g, '지민');
  await g.goto(url);
  await expect(g.locator('.boarding-gate h2')).toContainText('기장');
  await expect(g.locator('.bg-role')).toHaveCount(1); // 회원은 내 이름으로 탑승하는 칸 하나
  await g.click('text=탑승권 받기');
  await expect(g.locator('.bg-pass')).toContainText(nick);
  // 절취선은 점선이 아니라 구멍 줄 (스텁 가장자리를 파낸다)
  expect(await g.locator('.boarding-gate .ticket-link .tk-stub').evaluate((e) => getComputedStyle(e).maskImage)).toContain('radial-gradient');
  // 조금만 당기면 절취선 한쪽 끝만 찢기고 입장하지 않는다. 놓아도 찢긴 데는 다시 붙지 않는다
  const box = (await g.locator('.boarding-gate .tk-stub').boundingBox())!;
  await g.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await g.mouse.down();
  await g.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 5);
  await g.mouse.up();
  await expect(g.locator('.boarding-gate')).toBeVisible();
  await g.waitForTimeout(500); // 놓은 조각이 눕는 움직임(0.24초)이 끝난 뒤
  await expect(g.locator('.boarding-gate .tk-flap')).toHaveCount(1);
  const torn = await g.locator('.boarding-gate .ticket-link .tk-stub').evaluate((e) => e.style.clipPath);
  expect(torn).toMatch(/^inset\(\d/); // 위쪽 끝부터 찢겼다 (아래로 비스듬히 당겼으니)
  // 충분히 당기면 끝까지 찢겨 떨어진다
  await g.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await g.mouse.down();
  for (let i = 1; i <= 8; i++) await g.mouse.move(box.x + box.width / 2 + i * 18, box.y + box.height / 2 + i * 10);
  await g.mouse.up();
  await expect(g.locator('.boarding-gate')).toHaveCount(0);
  await expect(g.locator('.tk-tear-layer')).toHaveCount(0); // 날아간 조각이 남지 않는다
  await expect(g.locator('.role-bar.is-guest')).toContainText('PASSENGER');
  await g.reload();
  await expect(g.locator('.boarding-gate')).toBeHidden();
  await ctx.close();
});

test('기장: 다른 기기에서 수속의 로그인으로 들어오면 기장 (비밀번호 칸은 없다)', async ({ page, browser }) => {
  const { url, email } = await createPlan(page);
  const { page: c, ctx } = await newPerson(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await c.goto(url);
  await expect(c.locator('[aria-label="기장 비밀번호"]')).toHaveCount(0);
  await expect(c.locator('[aria-label="승객 이름"]')).toHaveCount(0);
  await expect(c.getByRole('button', { name: '둘러보기', exact: true })).toBeVisible();
  await c.locator('.boarding-gate').getByRole('link', { name: '로그인', exact: true }).click();
  await c.waitForURL(/\/login\?next=/);
  await c.fill('input[type=email]', email);
  await c.fill('input[type=password]', 'pass12345');
  await c.click('.auth-submit');
  await c.waitForURL((u) => u.pathname.startsWith('/p/'));
  await expect(c.locator('.role-bar.is-owner')).toBeVisible();
  await expect(c.locator('.boarding-gate')).toHaveCount(0);
  expect(await c.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await ctx.close();
});

test('홈에서 탑승권을 뜯고 오면 수속을 건너뛴다', async ({ page, browser }) => {
  // 기장이 전체 공개로 바꾼 계획이 홈에 뜬다
  const { id } = await createPlan(page);
  await page.goto(`/p/${id}/edit`);
  await page.click('[data-vis="public"]');
  await page.click('.composer-actions [data-save]');
  await page.waitForURL((u) => !u.pathname.endsWith('/edit'));
  const { page: g, ctx } = await newPerson(browser);
  await g.goto('/');
  await g.locator(`.tickets .ticket .ticket-link[href^="/p/${id}"]`).click();
  await g.waitForURL(/\/p\//);
  await expect(g.locator('.boarding-gate')).toBeHidden();
  await ctx.close();
});

test('승객: 가입하고 돌아오면 같은 수속에서 내 이름으로 탑승한다', async ({ page, browser }) => {
  const { url } = await createPlan(page);
  const { page: g, ctx } = await newPerson(browser);
  await g.goto(url);
  await g.locator('.boarding-gate').getByRole('link', { name: '가입', exact: true }).click();
  await g.waitForURL(/\/signup\?next=/);
  await g.fill('input[type=email]', `j_${Date.now()}@example.com`);
  await g.fill('input[autocomplete=nickname]', `준${Date.now() % 100000}`);
  await g.fill('input[autocomplete=new-password]', 'pass12345');
  await g.check('.auth-agree input');
  await expect(g.locator('#h-nick')).toContainText('쓸 수 있는');
  await g.click('.auth-submit');
  await g.waitForURL((u) => u.pathname.startsWith('/p/'));
  await expect(g.locator('.boarding-gate .bg-role b')).toContainText('님으로 탑승');
  await g.click('text=탑승권 받기');
  await g.click('text=뜯고 탑승하기');
  await expect(g.locator('.role-bar.is-guest')).toContainText('PASSENGER');
  await expect(g.locator('.save-btn')).toContainText('지갑에 있음');
  await ctx.close();
});
