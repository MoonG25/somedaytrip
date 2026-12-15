// 여행 사진첩: 출발일이 되면 열린다 · 사진 정보로 날짜와 가까운 일정 장소가 붙는다 · 올린 사람이 지운다
import type { Page } from '@playwright/test';
import { test, expect, createPlan, addItem, newPerson, boardAsGuest, finishTrip, makeJpeg, sampleColors } from './fixtures';
import type { Photo } from '../src/lib/types';
import { withExif } from './exif';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(Date.now());

test('출발일이 되면 사진첩이 열리고, 찍은 시각·장소대로 꽂힌다', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '도쿄' });
  await addItem(page, { day: 1, title: '센소지', place: '센소지' });
  // 출발 전(언젠가)에는 사진첩이 없다
  await expect(page.locator('#album')).toHaveCount(0);

  // 승객이 출발일을 오늘로 고치자고 하고, 기장이 반영
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '민지');
  await g.click('text=정보 고치자고 하기');
  await g.locator('.sdt-modal[open] input[type=date]').fill(today());
  await g.locator('.sdt-modal[open] input[placeholder="예: 민지"]').fill('민지');
  await g.locator('.sdt-modal[open] button[type=submit]').click();
  await page.reload();
  await page.locator('.meta-pend li button:has-text("반영")').click();
  await expect(page.locator('#album')).toBeVisible();
  await expect(page.locator('#album .album-empty')).toBeVisible();

  // 승객이 사진을 올린다: 센소지 근처 · 오늘 10:30 (도쿄 시각)
  await g.reload();
  await g.setContent('<div style="width:640px;height:480px;background:linear-gradient(120deg,#f6a,#6cf)"></div>');
  const raw = await g.screenshot({ type: 'jpeg', clip: { x: 0, y: 0, width: 640, height: 480 } });
  const jpg = withExif(raw, { date: `${today().replace(/-/g, ':')} 10:30:00`, offset: '+09:00', lat: 35.7149, lng: 139.7966 });
  await g.goto(url);
  await g.locator('#album .album-up input').setInputFiles({ name: 'tokyo.jpg', mimeType: 'image/jpeg', buffer: jpg });
  await expect(g.locator('#album .eyebrow')).toContainText('1장');
  // 3D 갤러리
  await expect(g.locator('#album canvas.album-gl')).toBeVisible();

  // 모아 보기: 첫날 묶음
  await g.locator('#album [role=radio]:has-text("모아 보기")').click();
  await expect(g.locator('.ag-day h3')).toContainText('DAY 01');
  await g.locator('.ag-card').first().click();
  const lb = g.locator('.lightbox');
  await expect(lb).toContainText('센소지');
  await expect(lb).toContainText('오전 10:30');
  await expect(lb).toContainText('민지님이 올림');
  await expect(lb.locator('a[href*="google.com/maps"]')).toHaveAttribute('href', /35\.71/);
  await lb.locator('.lb-cap').fill('첫 사진');
  await lb.locator('.lb-cap').press('Enter');
  await lb.locator('.lb-close').click();

  // 기장도 보인다 (설명 포함)
  await page.reload();
  await expect(page.locator('#album .eyebrow')).toContainText('1장');

  // 다른 승객은 못 지운다, 올린 사람은 지운다
  const { page: h, ctx: c2 } = await newPerson(browser);
  await boardAsGuest(h, url, '준호');
  await h.locator('#album [role=radio]:has-text("모아 보기")').click();
  await h.locator('.ag-card').first().click();
  await expect(h.locator('.lightbox')).toContainText('첫 사진');
  await expect(h.locator('.lightbox .lb-del')).toHaveCount(0);
  await c2.close();

  await g.reload();
  await g.locator('#album [role=radio]:has-text("모아 보기")').click();
  await g.locator('.ag-card').first().click();
  await g.locator('.lightbox .lb-del').click();
  await expect(g.locator('#album .album-empty')).toBeVisible();
  await ctx.close();
});

/** 회색인가 (흑백), 밝기 */
const gray = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b) < 14;
const lum = ([r, g, b]: number[]) => (r + g + b) / 3;
const photosOf = async (page: Page, id: string) => (await (await page.request.get(`/api/p/${id}/photos`)).json()).photos as Photo[];
/** 그림 주소에서 받은 바이트 (화면에 보이는 사진 파일 그대로) */
const bytesOf = async (page: Page, src: string) => Buffer.from(await (await page.request.get(src)).body());

test('크게 보기에서 사진 다듬기: 사진첩·여행기에 바로 · 원본에서 다시 · 원래대로 · 올린 사람과 기장만', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const { url } = await createPlan(page, { place: '도쿄' });
  const id = url.split('/p/')[1].split('/')[0];
  await finishTrip(page, browser, url);
  // 왼쪽 빨강 · 오른쪽 파랑 (800×600) 한 장과 초록 한 장
  await page.locator('#album .album-up input').setInputFiles({ name: 'rb.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, 'linear-gradient(90deg, #d22 50%, #22d 50%)', 800, 600) });
  await expect(page.locator('#album .eyebrow')).toContainText('1장');
  await page.locator('#album .album-up input').setInputFiles({ name: 'g.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(browser, '#2a2', 640, 480) });
  await expect(page.locator('#album .eyebrow')).toContainText('2장');
  const rb = (await photosOf(page, id)).find((p) => p.w === 800)!;

  // 여행기 쓰는 칸도 열어 둔다 (같은 화면에서 다듬은 사진이 바로 바뀌는지)
  await page.reload();
  const rv = page.locator('#review');
  await rv.getByRole('button', { name: '✍️ 여행기 쓰기' }).click();
  await rv.getByRole('button', { name: '📷 사진 넣기' }).click();
  await expect(rv.locator(`.rv-picker img[src="${rb.thumb}"]`)).toHaveCount(1);

  const al = page.locator('#album');
  await al.locator('[role=radio]:has-text("모아 보기")').click();
  await al.locator(`.ag-card:has(img[src="${rb.thumb}"])`).click();
  const lb = page.locator('.lightbox');
  const pos = (await lb.locator('.lb-by').innerText()).trim();
  await lb.getByRole('button', { name: '사진 편집' }).click();
  const dlg = page.locator('.pe-modal[open]');
  await dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  // 편집 창 바깥을 누르면 편집 창만 닫힌다 (크게 보기는 그대로)
  await page.mouse.click(6, 6);
  await expect(dlg).toHaveCount(0);
  await expect(lb).toBeVisible();
  await lb.getByRole('button', { name: '사진 편집' }).click();
  await dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  await dlg.getByRole('radio', { name: '1:1' }).click();
  await dlg.getByRole('tab', { name: '필터' }).click();
  await dlg.getByRole('radio', { name: '흑백' }).click();
  // 화살표 키는 편집 창의 것: 크게 보기가 다음 사진으로 넘어가지 않는다
  await dlg.getByRole('tab', { name: '보정' }).click();
  await dlg.getByRole('slider', { name: '밝기' }).focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await dlg.getByRole('button', { name: '적용' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(lb).toBeVisible();
  expect((await lb.locator('.lb-by').innerText()).trim()).toBe(pos);

  // 사진첩의 사진이 다듬은 사진으로: 600×600, 원본과 다듬은 값은 따로 남는다
  const ed = (await photosOf(page, id)).find((p) => p.id === rb.id)!;
  expect([ed.w, ed.h]).toEqual([600, 600]);
  expect(ed.edit).toBe('c=0.125,0,0.75,1;f=mono;b=1.05');
  expect(ed.orig).toEqual({ src: rb.src, thumb: rb.thumb, w: 800, h: 600 });
  expect(ed.src).not.toBe(rb.src);
  // 크게 보기 · 모아 보기 · 여행기 고르기 칸이 새로 고치지 않아도 다듬은 사진
  await expect(lb.locator('.lb-card img')).toHaveAttribute('src', ed.src);
  await expect(al.locator(`.ag-card img[src="${ed.thumb}"]`)).toHaveCount(1);
  await expect(rv.locator(`.rv-picker img[src="${ed.thumb}"]`)).toHaveCount(1);
  // 구운 파일: 큰 사진 600×600 흑백, 왼쪽(빨강이던 곳)이 오른쪽(파랑)보다 밝다 · 작은 사진 480×480
  const big = await sampleColors(page, await bytesOf(page, ed.src), [
    [0.2, 0.5],
    [0.8, 0.5],
  ]);
  expect([big.w, big.h]).toEqual([600, 600]);
  expect(big.px.every(gray)).toBe(true);
  expect(lum(big.px[0]) - lum(big.px[1])).toBeGreaterThan(12);
  const small = await sampleColors(page, await bytesOf(page, ed.thumb), [[0.5, 0.5]]);
  expect([small.w, small.h]).toEqual([480, 480]);

  // 다시 열면 원본(800×600)과 지난 값으로: 틀은 가운데 정사각형, 흑백이 골라져 있다
  await lb.getByRole('button', { name: '사진 편집' }).click();
  await dlg.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const st = (await dlg.locator('.pe-stage').boundingBox())!;
  const cb = (await dlg.locator('.pe-crop').boundingBox())!;
  expect(st.width / st.height).toBeCloseTo(800 / 600, 1);
  expect(cb.width / st.width).toBeCloseTo(0.75, 1);
  await dlg.getByRole('tab', { name: '필터' }).click();
  await expect(dlg.getByRole('radio', { name: '흑백' })).toHaveAttribute('aria-checked', 'true');
  // 원래대로 → 적용: 원본으로 돌아오고, 구운 파일은 지워진다
  await dlg.getByRole('button', { name: '원래대로' }).click();
  await dlg.getByRole('button', { name: '적용' }).click();
  await expect(dlg).toHaveCount(0);
  const back = (await photosOf(page, id)).find((p) => p.id === rb.id)!;
  expect([back.src, back.thumb, back.w, back.h, back.edit, back.orig]).toEqual([rb.src, rb.thumb, 800, 600, undefined, undefined]);
  await expect(lb.locator('.lb-card img')).toHaveAttribute('src', rb.src);
  expect((await page.request.get(ed.src)).status()).toBe(404);
  await lb.locator('.lb-close').click();

  // 다른 승객: 편집 단추가 없고, 직접 보내도 막힌다
  const { page: h, ctx } = await newPerson(browser);
  await boardAsGuest(h, url, '준호');
  await h.locator('#album [role=radio]:has-text("모아 보기")').click();
  await h.locator('.ag-card').first().click();
  await expect(h.locator('.lightbox')).toBeVisible();
  await expect(h.locator('.lightbox').getByRole('button', { name: '사진 편집' })).toHaveCount(0);
  const r = await h.request.put(`/api/p/${id}/photos/${rb.id}`, { multipart: { edit: 'f=mono' } });
  expect(r.status()).toBe(403);
  await ctx.close();
  expect(errors).toEqual([]);
});
