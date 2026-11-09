// 여행 사진첩: 출발일이 되면 열린다 · 사진 정보로 날짜와 가까운 일정 장소가 붙는다 · 올린 사람이 지운다
import { test, expect, createPlan, addItem, newPerson, boardAsGuest } from './fixtures';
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
