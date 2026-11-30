// 마우스 커서는 어디서나 정확히 하나: 기본 커서를 숨기고 자체 커서(점·고리)를 그리는 사이트라,
// 규칙이 어긋나면 둘 다 사라지거나(커서가 안 보임) 둘 다 보인다. 화면·상태별로 보이는 모든 요소를 훑는다.
//  - 창(dialog)·팝오버 안: 자체 커서가 꺼지므로 기본 커서가 보여야 한다
//  - 그 밖: 자체 커서가 숨는 곳(입력칸·지도 등)에서만 기본 커서가 보여야 한다
import type { Page } from '@playwright/test';
import { test, expect, createPlan, addItem, newPerson, boardAsGuest, openMore } from './fixtures';
import { withExif } from './exif';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const M = '.sdt-modal[open]';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(Date.now());

/** 지금 화면에서 커서가 안 보이는 요소(none)와 둘 다 보이는 요소(both) */
async function audit(page: Page) {
  // 자체 커서는 마우스가 한 번 움직여야 켜진다
  await page.mouse.move(640, 300);
  await page.mouse.move(650, 320);
  return page.evaluate(() => {
    const html = document.documentElement;
    const cur = document.querySelector<HTMLElement>('.cursor');
    if (!html.classList.contains('has-cursor') || !cur) return { active: false, none: [] as string[], both: [] as string[] };
    const shown = getComputedStyle(cur).display !== 'none';
    const top = [...document.querySelectorAll('dialog[open], :popover-open')];
    const modal = document.querySelector('dialog[open]');
    // cursor.js가 자체 커서를 숨기는 곳
    const HIDE = 'input, textarea, .leaflet-container, canvas.drawable, [data-cursor-hide]';
    const CURSOR_Z = Number(getComputedStyle(cur.querySelector('.cursor-plane')!).zIndex) || 9500;
    const above = (el: Element) => {
      for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.position !== 'static' && s.zIndex !== 'auto' && Number(s.zIndex) > CURSOR_Z) return true;
      }
      return false;
    };
    const name = (el: Element) => {
      const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      const role = el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : '';
      const host = el.closest('dialog[open]') ? 'dialog ' : el.closest(':popover-open') ? 'popover ' : '';
      return `${host}${el.tagName.toLowerCase()}${cls}${role}`;
    };
    const none = new Set<string>();
    const both = new Set<string>();
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('.cursor, script, style, noscript, template, head')) continue;
      if (modal && !modal.contains(el)) continue; // 창이 떠 있으면 바깥은 눌리지 않는다
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (!r.width || !r.height || s.display === 'none' || s.visibility === 'hidden' || s.pointerEvents === 'none') continue;
      const native = s.cursor !== 'none';
      const custom = shown && !el.closest(HIDE) && !top.some((t) => t.contains(el)) && !above(el);
      if (!native && !custom) none.add(name(el));
      if (native && custom) both.add(`${name(el)} (${s.cursor})`);
    }
    return { active: true, none: [...none].sort(), both: [...both].sort() };
  });
}

const problems: Record<string, { none: string[]; both: string[] }> = {};
async function check(page: Page, label: string) {
  const r = await audit(page);
  expect(r.active, `${label}: 자체 커서가 켜져 있어야 한다`).toBe(true);
  if (r.none.length || r.both.length) problems[label] = { none: r.none, both: r.both };
}
test.afterEach(() => {
  const found = { ...problems };
  for (const k of Object.keys(problems)) delete problems[k];
  expect(found, '커서가 안 보이거나(none) 둘 다 보이는(both) 요소').toEqual({});
});

test('계획 화면(기장): 타임라인 · 일정 창 · 메뉴 · 예산', async ({ page }) => {
  await page.route(/tile\.openstreetmap\.org|opentopomap\.org|arcgisonline\.com/, (r) => r.fulfill({ body: PNG, contentType: 'image/png' }));
  await createPlan(page, { place: '도쿄' });
  await addItem(page, { title: '센소지', time: '10:00', place: '센소지', memo: '가미나리몬\n나카미세' });
  await addItem(page, { title: '스카이트리', place: '스카이트리' });
  await check(page, '계획 화면');
  // 줄 펼치기 + 가는 방법
  const row = page.locator('.tl-row').filter({ hasText: '스카이트리' });
  await row.locator('.tl-title').click();
  await row.locator('.tl-goset [role=radio]', { hasText: '걸어서' }).click();
  await expect(page.locator('.tl-go')).toHaveCount(1);
  await page.locator('.tl-row').filter({ hasText: '스카이트리' }).locator('.tl-title').click().catch(() => {});
  await check(page, '펼친 줄');
  // 일정 창: 더 적기를 펴고, 장소를 고르고, 지도에서 찍기까지
  await page.locator('.itin-day').first().locator('.itin-add').click();
  await page.locator(`${M} .item-form`).waitFor();
  await check(page, '일정 창');
  await openMore(page);
  await page.fill(`${M} input[aria-label="장소 검색"]`, '센소지');
  await page.locator(`${M} .ac-list li[data-i]`).first().waitFor();
  await check(page, '일정 창 · 더 적기 · 장소 목록');
  await page.locator(`${M} .ac-list li[data-i]`).first().click();
  await page.locator(`${M} .pick-toggle`).click();
  await page.locator(`${M} .pick-map.leaflet-container`).waitFor();
  await check(page, '일정 창 · 장소 고름 · 지도에서 찍기');
  // '더 적기' 위에 실제로 마우스를 올려 본다 (신고된 곳)
  await page.locator(`${M} .pick-toggle`).click();
  const sum = page.locator(`${M} .more-fields summary`);
  await sum.hover();
  expect(await sum.evaluate((e) => getComputedStyle(e).cursor)).toBe('pointer');
  expect(await page.locator(`${M} select[aria-label="시"]`).evaluate((e) => getComputedStyle(e).cursor)).not.toBe('none');
  await page.click(`${M} .sdt-modal-head button`);
  // 기장 메뉴 · 공유 창 · 기록
  await page.locator('.owner-menu summary').click();
  await check(page, '기장 메뉴');
  await page.locator('.owner-menu summary').click();
  await page.locator('.role-actions button', { hasText: '공유' }).click();
  await page.locator(`${M}`).waitFor();
  await check(page, '공유 창');
  await page.click(`${M} .sdt-modal-head button`);
  await page.locator('#budget .chip').first().click();
  await page.locator('details.history summary').click();
  await check(page, '예산 · 기록');
  // 색상 팝오버 (헤더는 아래로 내리면 숨으니 맨 위로 올라가서)
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.locator('#accent-pop')).toBeHidden();
  await page.locator('[aria-label="포인트 색상 바꾸기"]').click();
  await expect(page.locator('#accent-pop')).toBeVisible();
  await check(page, '색상 팝오버');
});

test('승객: 탑승 수속 · 바구니 · 제안 창 · 사진첩과 크게 보기', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '도쿄' });
  await addItem(page, { title: '센소지', place: '센소지' });
  const { page: g, ctx } = await newPerson(browser);
  await g.goto(url);
  await g.locator('.boarding-gate .ticket').waitFor();
  await check(g, '탑승 수속');
  await boardAsGuest(g, url, '민지');
  await check(g, '승객 화면');
  // 출발일을 오늘로 (정보 제안 창) → 기장 반영 → 사진첩
  await g.click('text=정보 고치자고 하기');
  await g.locator(`${M} input[type=date]`).fill(today());
  await g.locator(`${M} input[placeholder="예: 민지"]`).fill('민지');
  await check(g, '정보 제안 창');
  await g.locator(`${M} button[type=submit]`).click();
  await expect(g.locator('.meta-pend li')).toHaveCount(1);
  await page.reload();
  await page.locator('.meta-pend li button:has-text("반영")').click();
  await expect(page.locator('#album')).toBeVisible();
  // 바구니 + 제안 보내기 창
  await g.reload();
  await addItem(g, { title: '승객이 더한 곳' });
  await g.locator('.basket').waitFor();
  await check(g, '바구니');
  await g.click('.basket .btn--solid');
  await g.locator(`${M} .opcards`).waitFor();
  await check(g, '제안 보내기 창');
  await g.click(`${M} .sdt-modal-head button`);
  // 사진 올리고 갤러리 · 모아 보기 · 크게 보기
  await g.setContent('<div style="width:640px;height:480px;background:linear-gradient(120deg,#f6a,#6cf)"></div>');
  const raw = await g.screenshot({ type: 'jpeg', clip: { x: 0, y: 0, width: 640, height: 480 } });
  await g.goto(url);
  await g.locator('#album .album-up input').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: withExif(raw, { date: `${today().replace(/-/g, ':')} 10:30:00`, offset: '+09:00', lat: 35.7149, lng: 139.7966 }) });
  await expect(g.locator('#album .eyebrow')).toContainText('1장');
  await g.locator('#album canvas.album-gl').waitFor();
  await check(g, '사진첩 갤러리');
  await g.locator('#album [role=radio]:has-text("모아 보기")').click();
  await check(g, '사진첩 모아 보기');
  await g.locator('.ag-card').first().click();
  await g.locator('.lightbox').waitFor();
  await check(g, '사진 크게 보기');
  await ctx.close();
});

test('홈 · 계획 쓰기 · 로그인 · 가입', async ({ page }) => {
  await page.goto('/');
  await page.locator('main').waitFor();
  await check(page, '홈');
  await page.goto('/new');
  await page.locator('.composer-form').waitFor();
  await check(page, '계획 쓰기');
  await page.fill('input[name=q]', '도쿄');
  await page.locator('.ac-list li[data-i]').first().waitFor();
  await check(page, '계획 쓰기 · 목적지 목록');
  await page.keyboard.press('Enter');
  await page.locator('.dest-card:not([hidden])').waitFor();
  await page.click('[data-when="someday"]');
  await check(page, '계획 쓰기 · 목적지 고름');
  await page.click('.composer-actions [data-save]');
  await page.locator('.issue-modal[open]').waitFor();
  await check(page, '발권 창');
  for (const path of ['/login', '/signup', '/forgot', '/privacy']) {
    await page.goto(path);
    await page.locator('main').waitFor();
    await check(page, path);
  }
});

test('실제로 마우스를 움직여 본다: 창을 닫은 뒤에도 커서가 돌아온다', async ({ page }) => {
  await createPlan(page, { place: '도쿄' });
  await addItem(page, { title: '센소지', place: '센소지' });
  const cursor = page.locator('.cursor');
  const state = () =>
    cursor.evaluate((c) => ({ shown: getComputedStyle(c).display !== 'none', hidden: c.classList.contains('hidden'), hover: c.classList.contains('hover') }));
  const native = (sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).cursor);

  // 일정 줄 위(이름 옆 빈 곳 포함): 자체 커서만, 누를 수 있는 곳이라 고리가 커진다
  await page.locator('.tl-row .tl-title').first().hover();
  expect(await state()).toEqual({ shown: true, hidden: false, hover: true });
  expect(await native('.tl-row')).toBe('none');
  // 입력칸 위: 자체 커서는 숨고 기본 커서
  const input = page.locator('#budget input[aria-label="예산 항목 추가"]');
  await input.hover();
  expect((await state()).hidden).toBe(true);
  expect(await native('#budget input[aria-label="예산 항목 추가"]')).not.toBe('none');

  // 창 안: 자체 커서는 꺼지고, 어디에 올려도 기본 커서가 보인다
  await page.locator('.itin-day').first().locator('.itin-add').click();
  await page.locator(`${M} .item-form`).waitFor();
  expect((await state()).shown).toBe(false);
  for (const sel of ['.more-fields summary', 'select[aria-label="시"]', '.day-chips .chip', 'label.lbl', 'input.inp', '.sdt-modal-head button', '.pick-toggle']) {
    await page.locator(`${M} ${sel}`).first().hover();
    expect(await native(`${M} ${sel}`), `창 안 ${sel}`).not.toBe('none');
  }
  // 입력칸에 마우스를 둔 채 Esc로 닫는다 → 마우스를 조금만 움직여도 자체 커서가 돌아온다
  const box = (await page.locator(`${M} input.inp`).first().boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.keyboard.press('Escape');
  await expect(page.locator(`${M}`)).toHaveCount(0);
  await page.mouse.move(box.x + 42, box.y + box.height / 2 + 1);
  const under = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('input, textarea, .leaflet-container'), [box.x + 42, box.y + box.height / 2 + 1]);
  const after = await state();
  expect(after.shown).toBe(true);
  expect(after.hidden).toBe(under);
});

test('비행기 커서: 코끝이 마우스 위치이고, 가는 쪽으로 기수를 돌리며 비행운을 남긴다', async ({ page }) => {
  await page.goto('/');
  await page.locator('main').waitFor();
  const plane = page.locator('.cursor-plane');
  const read = () =>
    plane.evaluate((p) => {
      const m = (p as HTMLElement).style.transform.match(/translate3d\(([-\d.]+)px, ([-\d.]+)px, 0(?:px)?\) rotate\(([-\d.]+)deg\)/)!;
      return { x: +m[1], y: +m[2], deg: (((+m[3] % 360) + 360) % 360) };
    });
  const trailing = () => page.evaluate(() => document.getAnimations().filter((a) => ((a.effect as KeyframeEffect | null)?.target as Element | null)?.closest?.('.cursor-trail')).length);
  const fly = async (from: [number, number], to: [number, number]) => {
    for (let i = 0; i <= 40; i++) {
      await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 40, from[1] + ((to[1] - from[1]) * i) / 40);
      await page.waitForTimeout(8);
    }
  };
  // 오른쪽으로: 기수는 오른쪽(90도), 코끝은 마우스가 있는 바로 그 점
  await fly([200, 300], [600, 300]);
  let r = await read();
  expect([r.x, r.y]).toEqual([600, 300]);
  expect(Math.abs(r.deg - 90)).toBeLessThan(20);
  expect(await trailing()).toBeGreaterThan(0);
  // 아래로: 기수는 아래(180도)
  await fly([600, 300], [600, 460]);
  r = await read();
  expect(Math.abs(r.deg - 180)).toBeLessThan(20);
  // 멈추면 화살표 커서처럼 왼쪽 위(315도)로 돌아오고, 비행운은 사라진다
  await expect.poll(async () => (await read()).deg, { timeout: 4000 }).toBeGreaterThan(305);
  await expect.poll(trailing, { timeout: 4000 }).toBe(0);
  expect((await read()).x).toBe(600);
});
