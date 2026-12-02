// 여행기: 다녀온 여행에서 쓰기 · 사진 넣기 · 쓰던 글 보관 · 내보내기(글자·서식·ZIP) · 승객도 한 편
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, expect, createPlan, newPerson, boardAsGuest, finishTrip, uploadPhoto } from './fixtures';

test('다녀온 여행: 여행기를 쓰고 사진을 넣고, 글자·서식·ZIP으로 내보낸다', async ({ page, browser, context }) => {
  test.setTimeout(180_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { url } = await createPlan(page, { place: '도쿄' });
  // 출발 전에는 여행기 칸이 없다
  await expect(page.locator('#review')).toHaveCount(0);
  await finishTrip(page, browser, url);
  await uploadPhoto(page, browser, '#e66', 0);
  await uploadPhoto(page, browser, '#69c', 1);
  await page.reload();

  const rv = page.locator('#review');
  await expect(rv).toBeVisible();
  await expect(rv.locator('.rv-empty')).toBeVisible();
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await rv.locator('.rv-title-in').fill('비 오는 도쿄');
  const body = rv.locator('.rv-body');
  await body.fill('첫날은 비가 왔다.\n우산을 샀다.');
  await body.press('End');
  // 사진 넣기: 커서 자리에 사진 줄이 들어간다
  await rv.getByRole('button', { name: '📷 사진 넣기' }).click();
  await rv.locator('.rv-picker li button').first().click();
  await expect(body).toHaveValue(/우산을 샀다\.\n\n\[\[사진:[\w-]+[^\]]*\]\]/);
  await body.press('End');
  await body.pressSequentially('\n\n둘째 날은 맑았다.');
  await rv.locator('.rv-picker li button').nth(1).click();
  await expect(rv.locator('.rv-picker .is-used')).toHaveCount(2);

  // 저장 전에 새로 고쳐도 쓰던 글이 남는다
  await page.reload();
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await expect(rv.locator('.rv-title-in')).toHaveValue('비 오는 도쿄');
  await expect(rv.locator('.rv-body')).toHaveValue(/둘째 날은 맑았다/);

  // 미리 보기: 사진 두 장이 글 사이에
  await rv.getByRole('button', { name: '미리 보기' }).click();
  await expect(rv.locator('.rv-preview figure img')).toHaveCount(2);
  await rv.getByRole('button', { name: '저장', exact: true }).click();
  const card = rv.locator('.rv-card').first();
  await expect(card.locator('.rv-title')).toHaveText('비 오는 도쿄');
  await expect(card.locator('.rv-article p').first()).toContainText('우산을 샀다');
  await expect(card.locator('.rv-article figure img')).toHaveCount(2);

  // 내보내기
  await card.getByRole('button', { name: '⇪ 내보내기' }).click();
  await card.getByRole('button', { name: /글자만 복사/ }).click();
  // 복사는 비동기라 클립보드에 들어올 때까지 기다린다
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('[사진 01]');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('비 오는 도쿄');
  expect(text).toContain('[사진 01]');
  expect(text).toContain('[사진 02]');
  await card.getByRole('button', { name: /글 복사 \(서식째\)/ }).click();
  const readHtml = () =>
    page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return item.types.includes('text/html') ? (await item.getType('text/html')).text() : '';
    });
  await expect.poll(readHtml).toContain('<h1>비 오는 도쿄</h1>');
  const html = await readHtml();
  // 사진은 붙여 넣지 않고 자리 표시만 (네이버는 붙여 넣은 사진이 안 보일 수 있다, 우리 저장소 주소를 남의 블로그에 걸지 않는다)
  expect(html).toContain('[사진 01]');
  expect(html).toContain('[사진 02]');
  expect(html).not.toContain('<img');

  const dl = page.waitForEvent('download');
  await card.getByRole('button', { name: /사진 2장 \+ 글 내려받기/ }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('비 오는 도쿄.zip');
  const dir = mkdtempSync(path.join(tmpdir(), 'rv-'));
  const zip = path.join(dir, 'a.zip');
  await file.saveAs(zip);
  // 파이썬 zipfile로 열어 본다: 사진은 JPEG(WebP는 바꿔서), 글 파일 셋
  const py = 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("|".join(i.filename for i in z.infolist())); print(z.read("photo-01.jpg")[:3].hex()); print(z.read("여행기.html").decode().count("<img src=\\"photo-0"))';
  const out = execFileSync('python3', ['-I', '-c', py, zip]).toString().trim().split('\n');
  expect(out[0]).toBe('photo-01.jpg|photo-02.jpg|여행기.txt|여행기.html|여행기.md');
  expect(out[1]).toBe('ffd8ff');
  expect(out[2]).toBe('2');

  // 승객: 기장 글을 읽을 수 있지만 고치거나 지울 수 없고, 자기 글을 한 편 쓴다
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '준호');
  const grv = g.locator('#review');
  await grv.locator('.rv-card .rv-head').first().click();
  await expect(grv.locator('.rv-card').first().locator('.rv-article figure img')).toHaveCount(2);
  await expect(grv.getByRole('button', { name: '고치기' })).toHaveCount(0);
  await expect(grv.getByRole('button', { name: '지우기' })).toHaveCount(0);
  await grv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await grv.locator('.rv-title-in').fill('준호의 도쿄');
  await grv.locator('.rv-body').fill('라멘이 맛있었다.');
  await grv.getByRole('button', { name: '저장', exact: true }).click();
  await expect(grv.locator('.rv-card')).toHaveCount(2);
  await expect(grv.locator('.sec-head .eyebrow')).toContainText('2편');
  await ctx.close();

  // 기장은 승객 글도 지울 수 있다 (스팸 정리)
  await page.reload();
  await rv.locator('.rv-card', { hasText: '준호의 도쿄' }).locator('.rv-head').click();
  // 확인 창은 테스트 공통 설정이 자동으로 수락한다
  await rv.locator('.rv-card', { hasText: '준호의 도쿄' }).getByRole('button', { name: '지우기' }).click();
  await expect(rv.locator('.rv-card')).toHaveCount(1);
});
