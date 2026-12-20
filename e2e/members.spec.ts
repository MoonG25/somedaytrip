// 섬데트는 회원제: 링크만 가진 비회원은 일정·정보·예산·준비물을 모두 읽지만,
// 고치기·지우기·쓰기 단추와 사진첩·여행기는 보이지 않고 서버도 쓰기를 막는다
import { test, expect, createPlan, newPerson, boardAsGuest, viewAsVisitor, finishTrip, addItem, collectErrors } from './fixtures';

test('비회원 둘러보기: 읽기는 다 되고, 쓰기 단추·사진첩·여행기는 없다', async ({ page, browser }) => {
  const { url, id } = await createPlan(page, { place: '도쿄' });
  await addItem(page, { day: 1, title: '아사쿠사 산책', time: '10:00', memo: '센소지 앞에서 사진' });
  await page.locator('.bb-add input').fill('숙소');
  await page.locator('.bb-add button[type=submit]').click();
  await expect(page.locator('.bb-status')).toContainText('저장했어요');
  await page.locator('.ck-add input').fill('여권 챙기기');
  await page.locator('.ck-add button[type=submit]').click();
  await expect(page.locator('.checklist li')).toContainText(['여권 챙기기']);
  await finishTrip(page, browser, url);
  await page.reload();
  await expect(page.locator('#album')).toBeVisible();
  await expect(page.locator('#review')).toBeVisible();

  const { page: v, ctx } = await newPerson(browser);
  const errs = collectErrors(v);
  await viewAsVisitor(v, url);
  // 읽기: 일정 · 예산 · 준비물 · 탑승권
  await expect(v.locator('.role-bar')).toContainText('VIEWER');
  await expect(v.locator('#itinerary')).toContainText('아사쿠사 산책');
  await expect(v.locator('.bb-row input.bb-name')).toHaveValue('숙소');
  await expect(v.locator('.checklist')).toContainText('여권 챙기기');
  await expect(v.locator('.ticket--big')).toBeVisible();
  // 쓰기 단추는 없다
  await expect(v.locator('.itin-add, .tl-below, .tl-grip, .time-sort')).toHaveCount(0);
  await v.locator('.tl-row').first().click();
  await expect(v.locator('.tl-acts button')).toHaveCount(0);
  await expect(v.locator('.tl-goset')).toHaveCount(0);
  await expect(v.locator('.bb-add, .bb-del, .bb-ppl')).toHaveCount(0);
  await expect(v.locator('.bb-row input.bb-name')).toHaveAttribute('readonly', '');
  await expect(v.locator('.ck-add, .ck-tools')).toHaveCount(0);
  await expect(v.locator('.checklist input[type=checkbox]').first()).toBeDisabled();
  await expect(v.locator('.pl-add')).toHaveCount(0);
  await expect(v.getByRole('button', { name: /정보 고치자고 하기/ })).toHaveCount(0);
  await expect(v.locator('.save-btn')).toHaveCount(0);
  await expect(v.getByRole('link', { name: '로그인하고 참가' })).toBeVisible();
  // 사진첩 · 여행기는 보이지 않는다
  await expect(v.locator('#album')).toHaveCount(0);
  await expect(v.locator('#review')).toHaveCount(0);
  // 서버도 막는다: 사진·여행기는 읽기부터 로그인
  expect((await v.request.get(`/api/p/${id}/photos`)).status()).toBe(401);
  expect((await v.request.get(`/api/p/${id}/reviews`)).status()).toBe(401);
  expect((await v.request.post(`/api/p/${id}/photos`, { multipart: { caption: 'x' } })).status()).toBe(401);
  // 체크를 억지로 눌러도(disabled를 풀고) 서버가 막아 그대로
  await v.locator('.checklist input[type=checkbox]').first().evaluate((el: HTMLInputElement) => ((el.disabled = false), el.click()));
  await v.waitForTimeout(800);
  await page.reload();
  await expect(page.locator('.checklist input[type=checkbox]').first()).not.toBeChecked();
  expect(errs).toEqual([]);
  expect(await v.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await ctx.close();

  // 로그인한 참가자(회원)는 같은 화면에서 쓰기 단추가 보인다
  const { page: g, ctx: gctx } = await newPerson(browser);
  await boardAsGuest(g, url, '준호');
  await expect(g.locator('.role-bar')).toContainText('PASSENGER');
  await expect(g.locator('.itin-add').first()).toBeVisible();
  await expect(g.locator('.bb-add')).toBeVisible();
  await expect(g.locator('.ck-add')).toBeVisible();
  await expect(g.locator('#album')).toBeVisible();
  await expect(g.locator('#review')).toBeVisible();
  await gctx.close();
});
