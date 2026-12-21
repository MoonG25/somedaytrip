// 여행기: 계획 위쪽 목록 → 쓰기 페이지(임시저장·발행) → 읽기 페이지(고치기·내보내기·지우기) · 승객도 한 편 · 쓰던 글 보관
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { test, expect, createPlan, newPerson, boardAsGuest, viewAsVisitor, finishTrip, uploadPhoto, makeJpeg, sampleColors, seedTrip, collectErrors, signup, login, uid, openWriter, publish } from './fixtures';

/** 쓰는 칸·읽는 글의 차례: 글(첫 줄) · 소제목 · 인용 · 구분선 · 사진 */
const order = (box: Locator) =>
  box.evaluate((el) =>
    [...el.children].map((c) => {
      if (c.tagName === 'FIGURE') return c.classList.contains('is-pending') ? '올리는 중' : '사진';
      if (c.classList.contains('rv-slides')) return `슬라이드:${c.querySelectorAll('figure').length}`;
      if (c.tagName === 'HR' || c.classList.contains('rv-hr')) return '구분선';
      const v = ((c as HTMLTextAreaElement).value ?? c.textContent ?? '').split('\n')[0];
      if (c.tagName === 'H2' || c.classList.contains('rv-h')) return `소제목:${v}`;
      if (c.tagName === 'BLOCKQUOTE' || c.classList.contains('rv-q')) return `인용:${v}`;
      return `글:${v}`;
    })
  );
const bar = (p: Page) => p.locator('.wr-bar');
const tools = (p: Page) => p.locator('.wr-tools');
const body = (p: Page) => p.locator('.wr .rv-body');
const savedBody = (p: Page, id: string) => p.evaluate(async (pid) => (await (await fetch(`/api/p/${pid}/reviews`)).json()).reviews.find((r: { mine?: boolean }) => r.mine) as { title: string; body: string; draft?: { title: string; body: string }; published?: boolean }, id);

test('다녀온 여행: 쓰기 페이지에서 쓰고 사진을 넣어 발행하면 읽기 페이지로, 글자·서식·ZIP으로 내보낸다', async ({ page, browser, context }) => {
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
  await expect(rv.locator('.rv-empty')).toBeVisible();
  // 여행기 칸은 계획 위쪽: 일정보다 먼저
  expect((await rv.boundingBox())!.y).toBeLessThan((await page.locator('#itinerary').boundingBox())!.y);
  await openWriter(page);
  await page.locator('.rv-title-in').fill('비 오는 도쿄');
  const first = page.locator('.rv-seg').first();
  await first.fill('첫날은 비가 왔다.\n우산을 샀다.');
  await first.press('End');
  // 사진 넣기: 커서 자리에 사진이 그림으로 들어가고, 이어 쓰는 칸이 그 뒤에 생긴다
  await tools(page).getByRole('button', { name: '사진' }).click();
  await page.locator('.rv-picker li button').first().click();
  await expect(page.locator('.rv-fig img')).toHaveCount(1);
  await expect(first).toHaveValue('첫날은 비가 왔다.\n우산을 샀다.');
  // 마우스로 쓰면 넣은 사진 바로 뒤 칸에서 그대로 이어 쓴다
  await page.keyboard.type('둘째 날은 맑았다.');
  await expect(page.locator('.rv-seg').nth(1)).toHaveValue('둘째 날은 맑았다.');
  await page.locator('.rv-picker li button').nth(1).click();
  await expect(page.locator('.rv-picker .is-used')).toHaveCount(2);
  expect(await order(body(page))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:둘째 날은 맑았다.', '사진', '글:']);
  // 글 칸은 내용만큼 늘어나 잘리지 않는다
  for (const t of await page.locator('.rv-seg').all()) expect(await t.evaluate((el: HTMLTextAreaElement) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  // 사진 사이 틈을 누르면 그 아래 글 칸 맨 앞에서 쓴다 (맨 끝으로 튀지 않는다). 고르기 칸을 닫고, 스크롤이 멈춘 뒤 잰다
  await tools(page).getByRole('button', { name: '사진' }).click();
  await expect(page.locator('.rv-picker')).toHaveCount(0);
  await page.locator('.rv-fig').first().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const w = window as unknown as { __y?: number };
    const y = document.querySelector('.wr-scroll')!.scrollTop;
    const same = w.__y === y;
    w.__y = y;
    return same;
  }, null, { polling: 150 });
  const fig = (await page.locator('.rv-fig').first().boundingBox())!;
  await page.mouse.click(fig.x + fig.width / 2, fig.y + fig.height + 4);
  await page.keyboard.type('그리고 ');
  await expect(page.locator('.rv-seg').nth(1)).toHaveValue('그리고 둘째 날은 맑았다.');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');

  // 저장 전에 새로 고쳐도 쓰던 글이 이 기기에 남는다 (사진도 그 자리에)
  await expect(bar(page)).toContainText('이 기기에 보관 중');
  await page.reload();
  await expect(page.locator('.rv-title-in')).toHaveValue('비 오는 도쿄');
  await expect(page.locator('.rv-seg').nth(1)).toHaveValue('둘째 날은 맑았다.');
  await expect(page.locator('.rv-fig img')).toHaveCount(2);

  // 발행: 읽기 페이지로 간다 (제목 · 쓴 사람 · 읽는 시간 · 사진 두 장이 글 사이에)
  await publish(page);
  await expect(page.locator('.rv-post-head h1')).toHaveText('비 오는 도쿄');
  await expect(page.locator('.rv-meta')).toContainText('분 읽기');
  await expect(page.locator('.rv-article p').first()).toContainText('우산을 샀다');
  await expect(page.locator('.rv-article figure img')).toHaveCount(2);
  const readUrl = page.url();

  // 내보내기
  await page.getByRole('button', { name: '⇪ 내보내기' }).click();
  await page.getByRole('button', { name: /글자만 복사/ }).click();
  // 복사는 비동기라 클립보드에 들어올 때까지 기다린다
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('[사진 01]');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('비 오는 도쿄');
  expect(text).toContain('[사진 02]');
  await page.getByRole('button', { name: /글 복사 \(서식째\)/ }).click();
  const readHtml = () =>
    page.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return item.types.includes('text/html') ? (await item.getType('text/html')).text() : '';
    });
  await expect.poll(readHtml).toContain('<h1>비 오는 도쿄</h1>');
  const html = await readHtml();
  // 사진은 붙여 넣지 않고 자리 표시만 (네이버는 붙여 넣은 사진이 안 보일 수 있다, 우리 저장소 주소를 남의 블로그에 걸지 않는다)
  expect(html).toContain('[사진 02]');
  expect(html).not.toContain('<img');

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /사진 2장 \+ 글 내려받기/ }).click();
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

  // 승객: 목록에서 기장 글을 눌러 읽지만 고치거나 지울 수 없고, 자기 글을 한 편 쓴다
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '준호');
  await g.locator('#review .rv-card', { hasText: '비 오는 도쿄' }).click();
  await g.waitForURL(readUrl);
  await expect(g.locator('.rv-article figure img')).toHaveCount(2);
  await expect(g.getByRole('link', { name: '고치기' })).toHaveCount(0);
  await expect(g.getByRole('button', { name: '지우기' })).toHaveCount(0);
  await g.goBack();
  await openWriter(g);
  await expect(g.locator('.rv-title-in')).toHaveValue('');
  await g.locator('.rv-title-in').fill('준호의 도쿄');
  await g.locator('.rv-seg').first().fill('라멘이 맛있었다.');
  await publish(g);
  await expect(g.locator('.rv-more')).toContainText('비 오는 도쿄');
  await g.goto(url);
  await expect(g.locator('#review .rv-card')).toHaveCount(2);
  await expect(g.locator('#review .sec-head .eyebrow')).toContainText('2편');
  await ctx.close();

  // 기장은 승객 글도 지울 수 있다 (스팸 정리): 읽기 페이지에서 지우면 계획으로 돌아간다
  await page.goto(url);
  await page.locator('#review .rv-card', { hasText: '준호의 도쿄' }).click();
  await page.getByRole('button', { name: '지우기' }).click();
  await page.waitForURL(/#review$/);
  await expect(page.locator('#review .rv-card')).toHaveCount(1);
});

test('블로그처럼 쓰기: 소제목·인용·구분선이 쓰는 그대로 보이고, 임시저장은 나만 보며 다른 기기에서 이어 쓴다', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const errs = collectErrors(page);
  const { url, id, email } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-title-in').fill('도쿄 4박 5일');
  // 제목에서 Enter를 치면 본문으로
  await page.locator('.rv-title-in').press('Enter');
  await expect(page.locator('.rv-seg').first()).toBeFocused();
  await page.keyboard.type('첫날 이야기.');
  // 단추: 쓰던 줄을 소제목으로, 한 번 더 누르면 보통 글로 (한 단추로 켜고 끈다)
  const hBtn = tools(page).getByRole('button', { name: '소제목' });
  await hBtn.click();
  await expect(page.locator('.rv-h')).toHaveValue('첫날 이야기.');
  await expect(page.locator('.rv-h')).toBeFocused();
  await expect(hBtn).toHaveAttribute('aria-pressed', 'true');
  await hBtn.click();
  await expect(page.locator('.rv-h')).toHaveCount(0);
  await expect(page.locator('.rv-seg').first()).toHaveValue('첫날 이야기.');
  // 자판으로: 줄 맨 앞 "## " → 소제목, Enter → 아래 문단, "> " → 인용, 빈 줄에서 Enter → 인용 끝, "---" Enter → 구분선
  await page.locator('.rv-seg').first().press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('## 둘째 날');
  await expect(page.locator('.rv-h')).toHaveValue('둘째 날');
  await page.keyboard.press('Enter');
  await page.keyboard.type('맑았다.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> 여행은 사람이다');
  await expect(page.locator('.rv-q')).toHaveValue('여행은 사람이다');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('---');
  await page.keyboard.press('Enter');
  await page.keyboard.type('끝.');
  expect(await order(body(page))).toEqual(['글:첫날 이야기.', '소제목:둘째 날', '글:맑았다.', '인용:여행은 사람이다', '글:', '구분선', '글:끝.']);
  // 구분선 바로 뒤에서 지우기(Backspace)를 누르면 구분선이 빠진다 (맥 크롬은 Home이 줄 맨 앞으로 가지 않아 자리를 직접 둔다)
  const toStart = (l: Locator) =>
    l.evaluate((el: HTMLTextAreaElement) => {
      el.focus();
      el.setSelectionRange(0, 0);
    });
  await toStart(page.locator('.rv-seg').last());
  await page.keyboard.press('Backspace');
  await expect(page.locator('.rv-hr')).toHaveCount(0);
  await toStart(page.locator('.rv-seg').last());
  await tools(page).getByRole('button', { name: '구분선' }).click();
  await expect(page.locator('.rv-hr')).toHaveCount(1);
  // 위 막대(임시저장·발행)는 긴 글을 굴려 내려가도 늘 화면 위에 있다
  await page.locator('.rv-seg').last().fill(Array.from({ length: 120 }, (_, i) => `줄 ${i + 1}`).join('\n'));
  await page.locator('.wr-scroll').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const vh = page.viewportSize()!.height;
  const b = (await bar(page).boundingBox())!;
  expect(b.y).toBeGreaterThanOrEqual(-0.5);
  expect(b.y).toBeLessThan(4);
  const t = (await tools(page).boundingBox())!;
  expect(t.y + t.height).toBeLessThanOrEqual(vh + 0.5);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.locator('.rv-seg').last().fill('끝.');

  // 임시저장: 서버에 나만 보는 글로. 처음 쓰는 글이면 남의 목록에는 없다
  await bar(page).getByRole('button', { name: '임시저장' }).click();
  await expect(bar(page)).toContainText('임시저장');
  await expect(bar(page)).not.toContainText('이 기기에 보관 중');
  const draft = await savedBody(page, id);
  expect(draft.published).toBe(false);
  expect(draft.draft!.body).toBe('첫날 이야기.\n\n## 둘째 날\n\n맑았다.\n\n> 여행은 사람이다\n\n---\n\n끝.');
  const { page: g, ctx } = await newPerson(browser);
  await signup(g, { email: `g-${uid()}@example.com`, nick: `준호${uid()}` });
  await boardAsGuest(g, url, '준호');
  await expect(g.locator('#review .rv-card')).toHaveCount(0);

  // 다른 기기(폴드)에서 기장 계정으로: 목록에 '임시저장'으로 보이고, 쓰기 페이지는 임시저장한 글로 열린다
  const { page: m, ctx: mctx } = await newPerson(browser, { viewport: { width: 416, height: 581 }, isMobile: true, hasTouch: true });
  await login(m, email);
  await m.goto(url);
  await expect(m.locator('#review .rv-card .rv-badge')).toHaveText('임시저장');
  await openWriter(m);
  await expect(m.locator('.rv-title-in')).toHaveValue('도쿄 4박 5일');
  expect(await order(body(m))).toEqual(['글:첫날 이야기.', '소제목:둘째 날', '글:맑았다.', '인용:여행은 사람이다', '글:', '구분선', '글:끝.']);
  await m.locator('.rv-seg').last().fill('끝.\n폴드에서 더 쓴 줄.');
  await publish(m);
  // 읽기 페이지: 쓰는 그대로 (소제목 · 인용 · 구분선)
  expect(await order(m.locator('.rv-article'))).toEqual(['글:첫날 이야기.', '소제목:둘째 날', '글:맑았다.', '인용:여행은 사람이다', '구분선', '글:끝.']);
  await mctx.close();

  // 발행하면 승객 목록에도
  await g.reload();
  await expect(g.locator('#review .rv-card')).toHaveCount(1);
  await g.locator('#review .rv-card').click();
  await expect(g.locator('.rv-article blockquote')).toHaveText('여행은 사람이다');

  // 발행한 글을 고치다 임시저장하면: 남에게는 발행한 글 그대로, 나에게는 '고치는 중', 버리면 발행한 글로
  await page.goto(url);
  await openWriter(page);
  await expect(page.locator('.rv-seg').last()).toHaveValue('끝.\n폴드에서 더 쓴 줄.');
  await page.locator('.rv-title-in').fill('도쿄 4박 5일 (고치는 중)');
  await bar(page).getByRole('button', { name: '임시저장' }).click();
  await expect(bar(page)).not.toContainText('이 기기에 보관 중');
  await g.reload();
  await expect(g.locator('.rv-post-head h1')).toHaveText('도쿄 4박 5일');
  await page.goto(url);
  await expect(page.locator('#review .rv-card .rv-badge')).toHaveText('고치는 중');
  await page.locator('#review .rv-card').click();
  await expect(page.locator('.rv-note')).toContainText('임시저장한 글이 있어요');
  await page.getByRole('button', { name: '임시저장 버리기' }).click();
  await expect(page.locator('.rv-note')).toHaveCount(0);
  await openWriterFromRead(page);
  await expect(page.locator('.rv-title-in')).toHaveValue('도쿄 4박 5일');
  await ctx.close();
  expect(errs).toEqual([]);
});
/** 읽기 페이지의 '고치기'로 쓰기 페이지에 */
async function openWriterFromRead(page: Page) {
  await page.getByRole('link', { name: /고치기|이어 쓰기/ }).first().click();
  await page.waitForURL(/\/review\/write$/);
}

test('사진첩이 비어도 쓰던 자리에서 바로 올려 넣는다 · 빼기 · 붙여 넣기', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url, id } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await expect(page.locator('#album .eyebrow')).toContainText('0장');
  await openWriter(page);
  await page.locator('.rv-title-in').fill('사진 많은 도쿄');
  const first = page.locator('.rv-seg').first();
  await first.fill('첫날은 비가 왔다.\n우산을 샀다.');
  // 첫 줄 끝에 커서를 두고 (사진 단추를 누르면 칸을 떠나도 그 자리를 기억한다)
  await first.evaluate((el: HTMLTextAreaElement) => {
    el.focus();
    el.setSelectionRange(10, 10);
  });
  await tools(page).getByRole('button', { name: '사진' }).click();
  const up = page.locator('.rv-up');
  await expect(up).toContainText('사진 올리기');
  await expect(up.locator('input')).toHaveAttribute('accept', 'image/*'); // 휴대폰에서 파일 앱 말고 사진 고르기
  await up.locator('input').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#e66') },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#69c') },
  ]);
  // 올리는 동안 그 자리에 자리가 먼저 생기고, 다 올라가면 사진이 된다. 그동안 발행은 잠근다
  await expect(bar(page).getByRole('button', { name: '사진 올리는 중…' })).toBeDisabled();
  await expect(page.locator('.rv-fig:not(.is-pending) img')).toHaveCount(2);
  await expect(page.locator('.rv-fig.is-pending')).toHaveCount(0);
  // 한꺼번에 넣은 두 장은 아래로 쌓지 않고 한 줄 슬라이드 (넘기면 2 / 2)
  expect(await order(body(page))).toEqual(['글:첫날은 비가 왔다.', '슬라이드:2', '글:우산을 샀다.']);
  const slides = body(page).locator('.rv-slides');
  await expect(slides.locator('.rv-slides-count')).toHaveText('1 / 2');
  await slides.getByRole('button', { name: '다음 사진' }).click();
  await expect(slides.locator('.rv-slides-count')).toHaveText('2 / 2');
  await expect(slides.getByRole('button', { name: '다음 사진' })).toBeDisabled();
  await expect(page.locator('.rv-picker .is-used')).toHaveCount(2);

  // 빼기: 글에서만 빠지고(사진첩엔 남음) 앞뒤 글이 이어진다
  await page.locator('.rv-fig').nth(1).getByRole('button', { name: /사진 빼기/ }).click();
  await expect(page.locator('.rv-fig')).toHaveCount(1);
  expect(await order(body(page))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:우산을 샀다.']);
  await expect(page.locator('.rv-picker .is-used')).toHaveCount(1);

  // 복사한 사진을 글 끝에 붙여 넣는다
  const last = page.locator('.rv-seg').last();
  const jpeg = (await makeJpeg(browser, '#5b5')).toString('base64');
  await last.evaluate((el: HTMLTextAreaElement, b64: string) => {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'paste.jpg', { type: 'image/jpeg' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, jpeg);
  await expect(page.locator('.rv-fig:not(.is-pending) img')).toHaveCount(2);
  expect(await order(body(page))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:우산을 샀다.', '사진', '글:']);

  await publish(page);
  await expect(page.locator('.rv-article figure img')).toHaveCount(2);
  expect(await order(page.locator('.rv-article'))).toEqual(['글:첫날은 비가 왔다.', '사진', '글:우산을 샀다.', '사진']);
  // 저장한 본문은 예전 규칙 그대로 (내보내기·다른 기기에서 읽기)
  expect((await savedBody(page, id)).body).toMatch(/^첫날은 비가 왔다\.\n\n\[\[사진:[\w-]+[^\]]*\]\]\n\n우산을 샀다\.\n\n\[\[사진:[\w-]+[^\]]*\]\]$/);
  // 사진첩에도 세 장 다 꽂혔다
  await page.goto(url);
  await expect(page.locator('#album .eyebrow')).toContainText('3장');
  // 목록 카드에는 첫 사진이 대표 그림으로
  await expect(page.locator('#review .rv-card .rv-cover img')).toHaveCount(1);
});

/** 회색인가 (흑백 필터), 밝기 */
const gray = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b) < 14;
const lum = ([r, g, b]: number[]) => (r + g + b) / 3;

test('사진 편집: 끌어 자르기 · 1:1 · 돌리기 · 흑백 · 밝기가 쓰는 칸·읽는 글·내려받은 사진에 그대로', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const { url, id } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-title-in').fill('다듬은 사진');
  await page.locator('.rv-seg').first().fill('첫날');
  await tools(page).getByRole('button', { name: '사진' }).click();
  // 왼쪽 빨강 · 오른쪽 파랑 (800×600): 오른쪽으로 돌리면 빨강이 위, 파랑이 아래
  await page.locator('.rv-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(page.locator('.rv-fig:not(.is-pending) img')).toHaveCount(1);

  await page.getByRole('button', { name: /사진 편집/ }).click();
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
  const card = page.locator('.rv-fig .ph-ed');
  const box = (await card.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(1, 1);
  const shot = await sampleColors(page, await card.screenshot(), [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  expect(shot.px.every(gray)).toBe(true);
  expect(lum(shot.px[0]) - lum(shot.px[1])).toBeGreaterThan(12);

  await publish(page);
  const art = page.locator('.rv-article');
  await expect(art.locator('.ph-ed')).toHaveCount(1);
  const ab = (await art.locator('.ph-ed').boundingBox())!;
  expect(ab.width / ab.height).toBeCloseTo(1, 1);
  // 편집값은 이 글의 사진 줄에만 (사진첩 원본은 그대로)
  expect((await savedBody(page, id)).body).toMatch(/^첫날\n\n\[\[사진:[\w-]+ [^|\]]* \|r=90;c=0,0\.125,1,0\.75;f=mono;b=1\.1\]\]$/);
  const album = await page.evaluate(async (pid) => (await (await fetch(`/api/p/${pid}/photos`)).json()).photos[0], id);
  expect([album.w, album.h]).toEqual([800, 600]);

  // 내려받은 사진은 다듬은 그대로 구워진다: 600×600 흑백, 위가 더 밝다
  await page.getByRole('button', { name: '⇪ 내보내기' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /사진 1장 \+ 글 내려받기/ }).click();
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
  await openWriter(page);
  // 넓은 화면은 처음부터 글 옆에 켜져 있다
  const chip = tools(page).getByRole('button', { name: '일정' });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  const side = page.locator('.rv-itin.is-side');
  await expect(side).toBeVisible();
  await expect(side.locator('.ip-day')).toHaveCount(3);
  await expect(side.locator('.ip-day').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(side.locator('.ip-title')).toHaveText(['아사쿠사 산책', '점심 라멘']);
  await expect(side.locator('.ip-time')).toHaveText(['10:00', '12:30']);
  // 메모가 있는 줄은 누르면 펼쳐진다
  await side.getByRole('button', { name: /아사쿠사 산책/ }).click();
  await expect(side.locator('.ip-memo')).toHaveText('센소지 앞에서 사진');
  // 글 칸은 넉넉하게 남는다
  expect((await page.locator('.wr-col').boundingBox())!.width).toBeGreaterThan(600);
  // 긴 글 한가운데에서도 일정이 화면 안에 붙어 있다 (위로 굴려 올라가지 않아도)
  await page.locator('.rv-seg').first().fill(Array.from({ length: 80 }, (_, i) => `줄 ${i + 1} 오늘은 이런 일이 있었다.`).join('\n'));
  await page.locator('.wr-scroll').evaluate((el) => el.scrollTo(0, el.scrollHeight / 2));
  const vh = page.viewportSize()!.height;
  await expect
    .poll(async () => {
      const b = (await side.boundingBox())!;
      return b.y >= 0 && b.y < 140 && b.y + b.height <= vh;
    })
    .toBe(true);
  await page.screenshot({ path: `e2e/out/review-writer-1220/${info.project.name}-side.png` });
  // 다른 날짜: 그날 일정, 비운 날은 비었다고
  await side.locator('.ip-day').nth(2).click();
  await expect(side.locator('.ip-empty')).toHaveText('이날 적은 일정이 없어요');
  await side.locator('.ip-day').nth(1).click();
  await expect(side.locator('.ip-title')).toHaveText(['시부야 스카이']);
  // 다시 열면 고른 날짜 그대로
  await page.reload();
  await expect(side.locator('.ip-day').nth(1)).toHaveAttribute('aria-pressed', 'true');
  // 끄면 글 칸이 넓어지고, 새로 고쳐도 꺼진 채로
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.rv-itin')).toHaveCount(0);
  await page.reload();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.rv-itin')).toHaveCount(0);
  await chip.click();
  await expect(side).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(errs).toEqual([]);
});

test('기장 글은 다른 기기에서도 기장 계정으로 고친다 (한 편 그대로, 승객은 못 고치고, 비회원에게는 여행기가 없다)', async ({ page, browser }) => {
  const { url, id, email } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-title-in').fill('기장의 도쿄');
  await page.locator('.rv-seg').first().fill('컴퓨터에서 쓴 첫 줄.');
  await publish(page);
  const readUrl = page.url();

  // 다른 기기(폴드): 기장 계정으로 로그인하면 수속 없이 기장이고, 내 글로 알아본다
  const { page: m, ctx } = await newPerson(browser, { viewport: { width: 416, height: 581 }, isMobile: true, hasTouch: true });
  await login(m, email);
  await m.goto(url);
  await expect(m.locator('.boarding-gate')).toHaveCount(0);
  await expect(m.locator('#review').getByRole('link', { name: '내 여행기 고치기' })).toBeVisible();
  await expect(m.locator('#review .rv-by')).toContainText('(나)');
  await openWriter(m);
  await expect(m.locator('.rv-title-in')).toHaveValue('기장의 도쿄');
  await m.locator('.rv-seg').first().fill('컴퓨터에서 쓴 첫 줄.\n폴드에서 고친 둘째 줄.');
  await publish(m);
  expect(m.url()).toBe(readUrl);
  await expect(m.locator('.rv-article')).toContainText('폴드에서 고친 둘째 줄.');
  await ctx.close();

  // 처음 쓴 기기에서도 여전히 내 글, 한 편 그대로
  await page.goto(url);
  await expect(page.locator('#review .rv-card')).toHaveCount(1);
  await expect(page.locator('#review').getByRole('link', { name: '내 여행기 고치기' })).toBeVisible();

  // 승객(다른 회원)은 기장 글을 고칠 수 없다
  const { page: g, ctx: gctx } = await newPerson(browser);
  await boardAsGuest(g, url, '준호');
  await expect(g.locator('#review').getByRole('link', { name: '✍️ 여행기 쓰기' })).toBeVisible();
  await g.goto(readUrl);
  await expect(g.getByRole('link', { name: '고치기' })).toHaveCount(0);
  await gctx.close();

  // 링크만 가진 비회원: 여행기 칸이 없고, 읽기·쓰기 페이지와 여행기 API도 막힌다
  const { page: v, ctx: vctx } = await newPerson(browser);
  await viewAsVisitor(v, url);
  await expect(v.locator('#review')).toHaveCount(0);
  await v.goto(readUrl);
  await expect(v.locator('.rv-locked h1')).toHaveText('로그인하면 읽을 수 있어요');
  await expect(v.locator('.rv-article')).toHaveCount(0);
  await v.goto(`/p/${id}/review/write`);
  await v.waitForURL(/\/login\?next=/);
  expect((await v.request.get(`/api/p/${id}/reviews`)).status()).toBe(401);
  expect((await v.request.put(`/api/p/${id}/reviews`, { data: { title: '몰래', body: '쓰기' } })).status()).toBe(401);
  await vctx.close();
});

test('기장 a와 승객 b가 한 계획에 각자 여행기: b는 a가 올린 글을 읽고, 둘이 동시에 써도 서로 덮지 않는다', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { url } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  const card = (p: Page, title: string) => p.locator('#review .rv-card', { hasText: title });

  // a(기장)가 먼저 써서 올린다
  await openWriter(page);
  await page.locator('.rv-title-in').fill('기장의 도쿄');
  await page.locator('.rv-seg').first().fill('기장이 쓴 첫 줄.');
  await publish(page);

  // b(승객, 계정으로 로그인)는 a의 글을 읽을 수 있고, 고치기는 없다
  const { page: g, ctx } = await newPerson(browser);
  const email = `b-${uid()}@example.com`;
  await signup(g, { email, nick: `준호${uid()}` });
  await boardAsGuest(g, url, '준호');
  await card(g, '기장의 도쿄').click();
  await expect(g.locator('.rv-article')).toContainText('기장이 쓴 첫 줄.');
  await expect(g.locator('.rv-meta')).not.toContainText('(나)');
  await expect(g.getByRole('link', { name: '고치기', exact: true })).toHaveCount(0);

  // 둘이 동시에 쓰기 페이지를 연다: b의 칸은 빈 새 글(a의 글이 아니다)
  await page.goto(url);
  await openWriter(page);
  await g.goto(url);
  await openWriter(g);
  await expect(g.locator('.rv-title-in')).toHaveValue('');
  await page.locator('.rv-seg').first().fill('기장이 쓴 첫 줄.\n기장이 고친 둘째 줄.');
  await g.locator('.rv-title-in').fill('준호의 도쿄');
  await g.locator('.rv-seg').first().fill('준호가 쓴 첫 줄.');
  // b가 먼저 발행하고, 칸을 열어 둔 a가 이어서 발행한다
  await publish(g);
  await publish(page);
  await expect(page.locator('.rv-article')).toContainText('기장이 고친 둘째 줄.');

  // 새로 열면 둘 다 두 편: 자기 글만 (나), 내용은 각자 마지막으로 발행한 그대로
  for (const [p, mine, other] of [
    [page, '기장의 도쿄', '준호의 도쿄'],
    [g, '준호의 도쿄', '기장의 도쿄'],
  ] as const) {
    await p.goto(url);
    await expect(p.locator('#review .rv-card')).toHaveCount(2);
    await expect(card(p, mine).locator('.rv-by')).toContainText('(나)');
    await expect(card(p, other).locator('.rv-by')).not.toContainText('(나)');
    await card(p, '기장의 도쿄').click();
    await expect(p.locator('.rv-article')).toContainText('기장이 고친 둘째 줄.');
    await p.goto(url);
    await card(p, '준호의 도쿄').click();
    await expect(p.locator('.rv-article')).toContainText('준호가 쓴 첫 줄.');
  }
  await ctx.close();

  // b가 휴대폰에서 같은 계정으로 들어오면 b의 글을 고친다 (a의 글이 아니다)
  const { page: m, ctx: mctx } = await newPerson(browser, { viewport: { width: 416, height: 581 }, isMobile: true, hasTouch: true });
  await login(m, email);
  await boardAsGuest(m, url);
  await openWriter(m);
  await expect(m.locator('.rv-title-in')).toHaveValue('준호의 도쿄');
  await mctx.close();
});

test('내 여행기 고치기는 저장한 글로 열린다: 빈 쓰기 칸 흔적·오래된 초안은 덮지 않고, 고치던 글만 되살린다', async ({ page, browser }) => {
  const { url, id } = await createPlan(page, { place: '도쿄' });
  await finishTrip(page, browser, url);
  await page.reload();
  await openWriter(page);
  await page.locator('.rv-title-in').fill('도쿄 4박 5일');
  await page.locator('.rv-seg').first().fill('저장한 본문.');
  await publish(page);
  const key = `sdt:review-draft:${id}`;
  const reopen = async () => {
    await page.goto(`/p/${id}/review/write`);
    await expect(page.locator('.rv-seg').first()).toBeVisible();
  };
  // 예전에 빈 쓰기 칸을 열었다 닫은 흔적 (휴대폰에서 겪은 일)
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ title: '', body: '' })), key);
  await reopen();
  await expect(page.locator('.rv-title-in')).toHaveValue('도쿄 4박 5일');
  await expect(page.locator('.rv-seg').first()).toHaveValue('저장한 본문.');
  // 다른 저장본 위에서 쓰던 오래된 초안도 덮지 않는다
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ title: '옛 초안', body: '옛 글', base: 1 })), key);
  await reopen();
  await expect(page.locator('.rv-title-in')).toHaveValue('도쿄 4박 5일');
  // 열기만 하고 닫으면 흔적이 남지 않는다
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  // 저장한 글 위에서 고치다 떠난 것은 되살린다
  await page.locator('.rv-seg').first().fill('저장한 본문.\n고치던 줄.');
  await reopen();
  await expect(page.locator('.rv-seg').first()).toHaveValue('저장한 본문.\n고치던 줄.');
});
