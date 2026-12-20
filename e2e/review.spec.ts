// 여행기: 다녀온 여행에서 쓰기 · 사진 넣기 · 쓰던 글 보관 · 내보내기(글자·서식·ZIP) · 승객도 한 편
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Locator } from '@playwright/test';
import { test, expect, createPlan, newPerson, boardAsGuest, viewAsVisitor, finishTrip, uploadPhoto, makeJpeg, sampleColors, seedTrip, collectErrors, signup, login, uid } from './fixtures';

/** 쓰는 칸·읽는 글의 차례: 글 조각(첫 줄)과 사진 */
const order = (box: Locator) =>
  box.evaluate((el) =>
    [...el.children].map((c) => (c.tagName === 'FIGURE' ? (c.classList.contains('is-pending') ? '올리는 중' : '사진') : `글:${((c as HTMLTextAreaElement).value ?? c.textContent ?? '').split('\n')[0]}`))
  );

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
  const first = rv.locator('.rv-seg').first();
  await first.fill('첫날은 비가 왔다.\n우산을 샀다.');
  await first.press('End');
  // 사진 넣기: 커서 자리에 사진이 그림으로 들어가고, 이어 쓰는 칸이 그 뒤에 생긴다
  await rv.getByRole('button', { name: '📷 사진 넣기' }).click();
  await rv.locator('.rv-picker li button').first().click();
  await expect(rv.locator('.rv-fig img')).toHaveCount(1);
  await expect(first).toHaveValue('첫날은 비가 왔다.\n우산을 샀다.');
  // 마우스로 쓰면 넣은 사진 바로 뒤 칸에서 그대로 이어 쓴다
  await page.keyboard.type('둘째 날은 맑았다.');
  await expect(rv.locator('.rv-seg').nth(1)).toHaveValue('둘째 날은 맑았다.');
  await rv.locator('.rv-picker li button').nth(1).click();
  await expect(rv.locator('.rv-picker .is-used')).toHaveCount(2);
  expect(await order(rv.locator('.rv-body'))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:둘째 날은 맑았다.', '사진', '글:']);
  // 글 칸은 내용만큼 늘어나 잘리지 않는다
  for (const t of await rv.locator('.rv-seg').all()) expect(await t.evaluate((el: HTMLTextAreaElement) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  // 사진 사이 틈을 누르면 그 아래 글 칸 맨 앞에서 쓴다 (맨 끝으로 튀지 않는다). 넣은 사진을 보여 주는 스크롤이 멈춘 뒤 잰다
  await page.waitForFunction(() => {
    const w = window as unknown as { __y?: number };
    const same = w.__y === scrollY;
    w.__y = scrollY;
    return same;
  }, null, { polling: 150 });
  const fig = (await rv.locator('.rv-fig').first().boundingBox())!;
  await page.mouse.click(fig.x + fig.width / 2, fig.y + fig.height + 4);
  await page.keyboard.type('그리고 ');
  await expect(rv.locator('.rv-seg').nth(1)).toHaveValue('그리고 둘째 날은 맑았다.');
  await page.keyboard.press('Backspace');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');

  // 저장 전에 새로 고쳐도 쓰던 글이 남는다 (사진도 그 자리에)
  await page.reload();
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await expect(rv.locator('.rv-title-in')).toHaveValue('비 오는 도쿄');
  await expect(rv.locator('.rv-seg').nth(1)).toHaveValue('둘째 날은 맑았다.');
  await expect(rv.locator('.rv-fig img')).toHaveCount(2);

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
  await grv.locator('.rv-seg').first().fill('라멘이 맛있었다.');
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

test('사진첩이 비어도 쓰던 자리에서 바로 올려 넣는다 · 빼기 · 붙여 넣기', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  const rv = page.locator('#review');
  await expect(page.locator('#album .eyebrow')).toContainText('0장');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await rv.locator('.rv-title-in').fill('사진 많은 도쿄');
  const first = rv.locator('.rv-seg').first();
  await first.fill('첫날은 비가 왔다.\n우산을 샀다.');
  // 첫 줄 끝에 커서를 두고 (사진 넣기를 누르면 칸을 떠나도 그 자리를 기억한다)
  await first.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(10, 10);
  });
  await rv.getByRole('button', { name: '📷 사진 넣기' }).click();
  const up = rv.locator('.rv-up');
  await expect(up).toContainText('사진 올리기');
  await up.locator('input').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#e66') },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#69c') },
  ]);
  // 올리는 동안 그 자리에 자리가 먼저 생기고, 다 올라가면 사진이 된다. 그동안 저장은 잠근다
  await expect(rv.getByRole('button', { name: '사진 올리는 중…' })).toBeDisabled();
  await expect(rv.locator('.rv-fig:not(.is-pending) img')).toHaveCount(2);
  await expect(rv.locator('.rv-fig.is-pending')).toHaveCount(0);
  expect(await order(rv.locator('.rv-body'))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:', '사진', '글:우산을 샀다.']);
  // 같은 화면의 사진첩에도 바로 꽂히고, 고르기 칸에는 넣은 표시
  await expect(page.locator('#album .eyebrow')).toContainText('2장');
  await expect(rv.locator('.rv-picker .is-used')).toHaveCount(2);

  // 빼기: 글에서만 빠지고(사진첩엔 남음) 앞뒤 글이 이어진다
  await rv.locator('.rv-fig').nth(1).getByRole('button', { name: /사진 빼기/ }).click();
  await expect(rv.locator('.rv-fig')).toHaveCount(1);
  expect(await order(rv.locator('.rv-body'))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:우산을 샀다.']);
  await expect(rv.locator('.rv-picker .is-used')).toHaveCount(1);
  await expect(page.locator('#album .eyebrow')).toContainText('2장');

  // 복사한 사진을 글 끝에 붙여 넣는다
  const last = rv.locator('.rv-seg').last();
  const jpeg = (await makeJpeg(browser, '#5b5')).toString('base64');
  await last.evaluate((el: HTMLTextAreaElement, b64: string) => {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'paste.jpg', { type: 'image/jpeg' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, jpeg);
  await expect(rv.locator('.rv-fig:not(.is-pending) img')).toHaveCount(2);
  expect(await order(rv.locator('.rv-body'))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:우산을 샀다.', '사진', '글:']);
  await expect(page.locator('#album .eyebrow')).toContainText('3장');

  await rv.getByRole('button', { name: '저장', exact: true }).click();
  const card = rv.locator('.rv-card').first();
  await expect(card.locator('.rv-article figure img')).toHaveCount(2);
  expect(await order(card.locator('.rv-article'))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:우산을 샀다.', '사진']);
  // 저장한 본문은 예전 규칙 그대로 (내보내기·다른 기기에서 읽기)
  const id = url.split('/p/')[1].split('/')[0];
  const saved = await page.evaluate(async (pid) => (await (await fetch(`/api/p/${pid}/reviews`)).json()).reviews[0].body as string, id);
  expect(saved).toMatch(/^첫날은 비가 왔다\.\n\n\[\[사진:[\w-]+[^\]]*\]\]\n\n우산을 샀다\.\n\n\[\[사진:[\w-]+[^\]]*\]\]$/);
});

/** 회색인가 (흑백 필터), 밝기 */
const gray = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b) < 14;
const lum = ([r, g, b]: number[]) => (r + g + b) / 3;

test('사진 편집: 끌어 자르기 · 1:1 · 돌리기 · 흑백 · 밝기가 쓰는 칸·읽는 글·내려받은 사진에 그대로', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await rv.locator('.rv-title-in').fill('다듬은 사진');
  await rv.locator('.rv-seg').first().fill('첫날');
  await rv.getByRole('button', { name: '📷 사진 넣기' }).click();
  // 왼쪽 빨강 · 오른쪽 파랑 (800×600): 오른쪽으로 돌리면 빨강이 위, 파랑이 아래
  await rv.locator('.rv-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(rv.locator('.rv-fig:not(.is-pending) img')).toHaveCount(1);

  await rv.getByRole('button', { name: /사진 편집/ }).click();
  const dlg = page.locator('.pe-modal[open]');
  await expect(dlg.getByRole('heading', { name: '사진 편집' })).toBeVisible();
  // 창이 떠오르는 움직임(0.4초)이 끝난 뒤 잰다
  await dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const stage = dlg.locator('.pe-stage');
  const crop = dlg.locator('.pe-crop');
  // 오른쪽 아래 모서리를 안쪽으로 끌면 틀이 줄어든다 (왼쪽 위는 그대로)
  const st = (await stage.boundingBox())!;
  const se = (await dlg.locator('.pe-se').boundingBox())!;
  await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
  await page.mouse.down();
  await page.mouse.move(se.x + se.width / 2 - st.width * 0.3, se.y + se.height / 2 - st.height * 0.3, { steps: 6 });
  await page.mouse.up();
  const cb = (await crop.boundingBox())!;
  expect(cb.width / st.width).toBeCloseTo(0.7, 1);
  expect(cb.x).toBeCloseTo(st.x, 0);
  // 1:1 → 가운데 정사각형, 돌리기 → 세로로 선 사진
  await dlg.getByRole('radio', { name: '1:1' }).click();
  const sq = (await crop.boundingBox())!;
  expect(sq.width / sq.height).toBeCloseTo(1, 1);
  await dlg.getByRole('button', { name: '↻ 돌리기' }).click();
  const st2 = (await stage.boundingBox())!;
  expect(st2.height).toBeGreaterThan(st2.width);
  await dlg.getByRole('tab', { name: '필터' }).click();
  await dlg.getByRole('radio', { name: '흑백' }).click();
  await dlg.getByRole('tab', { name: '보정' }).click();
  const bright = dlg.getByRole('slider', { name: '밝기' });
  await bright.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await expect(dlg.locator('.pe-slider', { hasText: '밝기' }).locator('output')).toHaveText('+10');
  await dlg.getByRole('button', { name: '적용' }).click();
  await expect(dlg).toHaveCount(0);

  // 쓰는 칸: 정사각형, 흑백, 위(빨강이던 곳)가 아래(파랑이던 곳)보다 밝다
  const card = rv.locator('.rv-fig .ph-ed');
  const box = (await card.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(1, 1);
  const shot = await sampleColors(page, await card.screenshot(), [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  expect(shot.px.every(gray)).toBe(true);
  expect(lum(shot.px[0]) - lum(shot.px[1])).toBeGreaterThan(12);

  await rv.getByRole('button', { name: '저장', exact: true }).click();
  const art = rv.locator('.rv-card').first().locator('.rv-article');
  await expect(art.locator('.ph-ed')).toHaveCount(1);
  const ab = (await art.locator('.ph-ed').boundingBox())!;
  expect(ab.width / ab.height).toBeCloseTo(1, 1);
  // 편집값은 이 글의 사진 줄에만 (사진첩 원본은 그대로)
  const id = url.split('/p/')[1].split('/')[0];
  const saved = await page.evaluate(async (pid) => (await (await fetch(`/api/p/${pid}/reviews`)).json()).reviews[0].body as string, id);
  expect(saved).toMatch(/^첫날\n\n\[\[사진:[\w-]+ [^|\]]* \|r=90;c=0,0\.125,1,0\.75;f=mono;b=1\.1\]\]$/);
  const album = await page.evaluate(async (pid) => (await (await fetch(`/api/p/${pid}/photos`)).json()).photos[0], id);
  expect([album.w, album.h]).toEqual([800, 600]);

  // 내려받은 사진은 다듬은 그대로 구워진다: 600×600 흑백, 위가 더 밝다
  await rv.locator('.rv-card').first().getByRole('button', { name: '⇪ 내보내기' }).click();
  const dl = page.waitForEvent('download');
  await rv.getByRole('button', { name: /사진 1장 \+ 글 내려받기/ }).click();
  const dir = mkdtempSync(path.join(tmpdir(), 'rv-ed-'));
  const zip = path.join(dir, 'a.zip');
  await (await dl).saveAs(zip);
  const b64 = execFileSync('python3', ['-I', '-c', 'import zipfile,sys,base64; print(base64.b64encode(zipfile.ZipFile(sys.argv[1]).read("photo-01.jpg")).decode())', zip]).toString().trim();
  const baked = await sampleColors(page, Buffer.from(b64, 'base64'), [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  expect([baked.w, baked.h]).toEqual([600, 600]);
  expect(baked.px.every(gray)).toBe(true);
  expect(lum(baked.px[0]) - lum(baked.px[1])).toBeGreaterThan(12);
});

test('여행기를 쓰면서 일정 보기: 글 옆에 붙어 따라오고, 날짜를 고르고, 켜고 끈 것을 기억한다', async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const errs = collectErrors(page);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await seedTrip(page);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  // 넓은 화면은 처음부터 글 옆에 켜져 있다
  const chip = rv.getByRole('button', { name: '🗓 일정' });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  const side = rv.locator('.rv-itin.is-side');
  await expect(side).toBeVisible();
  await expect(side.locator('.ip-day')).toHaveCount(3);
  await expect(side.locator('.ip-day').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(side.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
  await expect(side.locator('.ip-time')).toHaveText(['10:00', '12:30']);
  // 메모가 있는 줄은 누르면 펼쳐진다
  await side.getByRole('button', { name: /아사쿠사 산책/ }).click();
  await expect(side.locator('.ip-memo')).toHaveText('센소지 앞에서 사진');
  // 글 칸은 넉넉하게 남는다
  expect((await rv.locator('.rv-write').boundingBox())!.width).toBeGreaterThan(700);
  // 긴 글 한가운데에서도 일정이 화면 안에 붙어 있다 (위로 굴려 올라가지 않아도)
  const first = rv.locator('.rv-seg').first();
  await first.fill(Array.from({ length: 80 }, (_, i) => `줄 ${i + 1} 오늘은 이런 일이 있었다.`).join('\n'));
  await page.evaluate(() => {
    const r = document.querySelector('.rv-seg')!.getBoundingClientRect();
    scrollTo(0, scrollY + r.top + r.height / 2 - innerHeight / 2);
  });
  const vh = page.viewportSize()!.height;
  await expect
    .poll(async () => {
      const b = (await side.boundingBox())!;
      return b.y >= 0 && b.y < 120 && b.y + b.height <= vh;
    })
    .toBe(true);
  await page.screenshot({ path: `e2e/out/itin-peek-1216/${info.project.name}-side.png` });
  // 다른 날짜: 그날 일정, 비운 날은 비었다고
  await side.locator('.ip-day').nth(2).click();
  await expect(side.locator('.ip-empty')).toHaveText('이날 적은 일정이 없어요');
  await side.locator('.ip-day').nth(1).click();
  await expect(side.locator('.ip-title')).toHaveText(['시부야 스카이']);
  // 다시 열면 고른 날짜 그대로
  await rv.getByRole('button', { name: '닫기' }).click();
  await rv.getByRole('button', { name: /여행기 쓰기|내 여행기 고치기/ }).click();
  await expect(side.locator('.ip-day').nth(1)).toHaveAttribute('aria-pressed', 'true');
  // 끄면 글 칸이 넓어지고, 새로 고쳐도 꺼진 채로
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(rv.locator('.rv-itin')).toHaveCount(0);
  await page.reload();
  await rv.getByRole('button', { name: /여행기 쓰기|내 여행기 고치기/ }).click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(rv.locator('.rv-itin')).toHaveCount(0);
  await chip.click();
  await expect(side).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errs).toEqual([]);
});

test('기장이 쓴 여행기는 다른 기기에서도 기장 계정으로 로그인하면 고친다 (글은 한 편 그대로, 승객은 못 고치고, 비회원에게는 여행기가 없다)', async ({ page, browser }) => {
  const { url, id, email } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await rv.locator('.rv-title-in').fill('기장의 도쿄');
  await rv.locator('.rv-seg').first().fill('컴퓨터에서 쓴 첫 줄.');
  await rv.getByRole('button', { name: '저장', exact: true }).click();
  await expect(rv.locator('.rv-card')).toHaveCount(1);

  // 다른 기기(폴드): 기장 계정으로 로그인하면 수속 없이 기장이고, 내 글로 알아본다
  const { page: m, ctx } = await newPerson(browser, { viewport: { width: 416, height: 581 }, isMobile: true, hasTouch: true });
  await login(m, email);
  await m.goto(url);
  await expect(m.locator('.boarding-gate')).toHaveCount(0);
  const mrv = m.locator('#review');
  await expect(mrv.getByRole('button', { name: '내 여행기 고치기' })).toBeVisible();
  await expect(mrv.locator('.rv-by')).toContainText('(나)');
  await mrv.getByRole('button', { name: '내 여행기 고치기' }).click();
  await expect(mrv.locator('.rv-title-in')).toHaveValue('기장의 도쿄');
  await mrv.locator('.rv-seg').first().fill('컴퓨터에서 쓴 첫 줄.\n폴드에서 고친 둘째 줄.');
  await mrv.getByRole('button', { name: '저장', exact: true }).click();
  await expect(mrv.locator('.rv-card')).toHaveCount(1);
  await expect(mrv.locator('.rv-card .rv-article')).toContainText('폴드에서 고친 둘째 줄.');
  await ctx.close();

  // 처음 쓴 기기에서도 여전히 내 글, 한 편 그대로
  await page.reload();
  await expect(rv.locator('.rv-card')).toHaveCount(1);
  await expect(rv.getByRole('button', { name: '내 여행기 고치기' })).toBeVisible();

  // 승객(다른 회원)은 기장 글을 고칠 수 없다
  const { page: g, ctx: gctx } = await newPerson(browser);
  await boardAsGuest(g, url, '준호');
  await expect(g.locator('#review').getByRole('button', { name: '✍️ 여행기 쓰기' })).toBeVisible();
  await g.locator('#review .rv-card .rv-head').click();
  await expect(g.locator('#review').getByRole('button', { name: '고치기' })).toHaveCount(0);
  await gctx.close();

  // 링크만 가진 비회원: 여행기 칸이 없고, 여행기 API도 막힌다
  const { page: v, ctx: vctx } = await newPerson(browser);
  await viewAsVisitor(v, url);
  await expect(v.locator('#review')).toHaveCount(0);
  expect((await v.request.get(`/api/p/${id}/reviews`)).status()).toBe(401);
  expect((await v.request.put(`/api/p/${id}/reviews`, { data: { title: '몰래', body: '쓰기' } })).status()).toBe(401);
  await vctx.close();
});

test('기장 a와 승객 b가 한 계획에 각자 여행기: b는 a가 올린 글을 읽고, 둘이 동시에 써도 서로 덮지 않는다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  const rv = page.locator('#review');
  const card = (root: Locator, title: string) => root.locator('.rv-card', { hasText: title });

  // a(기장)가 먼저 써서 올린다
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await rv.locator('.rv-title-in').fill('기장의 도쿄');
  await rv.locator('.rv-seg').first().fill('기장이 쓴 첫 줄.');
  await rv.getByRole('button', { name: '저장', exact: true }).click();
  await expect(rv.locator('.rv-card')).toHaveCount(1);

  // b(승객, 계정으로 로그인)는 a의 글을 읽을 수 있고, 고치기는 없다
  const { page: g, ctx } = await newPerson(browser);
  const email = `b-${uid()}@example.com`;
  await signup(g, { email, nick: `준호${uid()}` });
  await boardAsGuest(g, url, '준호');
  const grv = g.locator('#review');
  await card(grv, '기장의 도쿄').locator('.rv-head').click();
  await expect(card(grv, '기장의 도쿄').locator('.rv-article')).toContainText('기장이 쓴 첫 줄.');
  await expect(card(grv, '기장의 도쿄').locator('.rv-by')).not.toContainText('(나)');
  await expect(grv.getByRole('button', { name: '고치기', exact: true })).toHaveCount(0);

  // 둘이 동시에 쓰는 칸을 연다: b의 칸은 빈 새 글(a의 글이 아니다)
  await rv.getByRole('button', { name: '내 여행기 고치기' }).click();
  await grv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await expect(grv.locator('.rv-title-in')).toHaveValue('');
  await rv.locator('.rv-seg').first().fill('기장이 쓴 첫 줄.\n기장이 고친 둘째 줄.');
  await grv.locator('.rv-title-in').fill('준호의 도쿄');
  await grv.locator('.rv-seg').first().fill('준호가 쓴 첫 줄.');
  // b가 먼저 저장하고, 칸을 열어 둔 a가 이어서 저장한다
  await grv.getByRole('button', { name: '저장', exact: true }).click();
  await expect(grv.locator('.rv-card')).toHaveCount(2);
  await rv.getByRole('button', { name: '저장', exact: true }).click();
  await expect(card(rv, '기장의 도쿄').locator('.rv-article')).toContainText('기장이 고친 둘째 줄.');

  // 새로 열면 둘 다 두 편: 자기 글만 (나), 내용은 각자 마지막으로 저장한 그대로
  for (const [p, mine, other] of [
    [page, '기장의 도쿄', '준호의 도쿄'],
    [g, '준호의 도쿄', '기장의 도쿄'],
  ] as const) {
    await p.reload();
    const r = p.locator('#review');
    await expect(r.locator('.rv-card')).toHaveCount(2);
    await expect(card(r, mine).locator('.rv-by')).toContainText('(나)');
    await expect(card(r, other).locator('.rv-by')).not.toContainText('(나)');
    await card(r, '기장의 도쿄').locator('.rv-head').click();
    await expect(card(r, '기장의 도쿄').locator('.rv-article')).toContainText('기장이 고친 둘째 줄.');
    await card(r, '준호의 도쿄').locator('.rv-head').click();
    await expect(card(r, '준호의 도쿄').locator('.rv-article')).toContainText('준호가 쓴 첫 줄.');
  }
  await ctx.close();

  // b가 휴대폰에서 같은 계정으로 들어오면 b의 글을 고친다 (a의 글이 아니다)
  const { page: m, ctx: mctx } = await newPerson(browser, { viewport: { width: 416, height: 581 }, isMobile: true, hasTouch: true });
  await login(m, email);
  await boardAsGuest(m, url);
  const mrv = m.locator('#review');
  await mrv.getByRole('button', { name: '내 여행기 고치기' }).click();
  await expect(mrv.locator('.rv-title-in')).toHaveValue('준호의 도쿄');
  await mctx.close();
});

test('내 여행기 고치기는 저장한 글로 열린다: 빈 쓰기 칸 흔적·오래된 초안은 덮지 않고, 고치던 글만 되살린다', async ({ page, browser }) => {
  const { url, id } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await rv.locator('.rv-title-in').fill('도쿄 4박 5일');
  await rv.locator('.rv-seg').first().fill('저장한 본문.');
  await rv.getByRole('button', { name: '저장', exact: true }).click();
  await expect(rv.locator('.rv-card')).toHaveCount(1);
  const key = `sdt:review-draft:${id}`;
  const reopen = async () => {
    await page.reload();
    await rv.getByRole('button', { name: '내 여행기 고치기' }).click();
  };
  // 예전에 빈 쓰기 칸을 열었다 닫은 흔적 (휴대폰에서 겪은 일)
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ title: '', body: '' })), key);
  await reopen();
  await expect(rv.locator('.rv-title-in')).toHaveValue('도쿄 4박 5일');
  await expect(rv.locator('.rv-seg').first()).toHaveValue('저장한 본문.');
  // 다른 저장본 위에서 쓰던 오래된 초안도 덮지 않는다
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ title: '옛 초안', body: '옛 글', base: 1 })), key);
  await reopen();
  await expect(rv.locator('.rv-title-in')).toHaveValue('도쿄 4박 5일');
  // 열기만 하고 닫으면 흔적이 남지 않는다
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  // 저장한 글 위에서 고치다 떠난 것은 되살린다
  await rv.locator('.rv-seg').first().fill('저장한 본문.\n고치던 줄.');
  await reopen();
  await expect(rv.locator('.rv-seg').first()).toHaveValue('저장한 본문.\n고치던 줄.');
});
