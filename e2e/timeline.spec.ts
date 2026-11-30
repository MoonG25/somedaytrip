// 타임라인: 이름 한 줄로 넣기(시각·예약 표시를 알아듣는다) · 줄을 눌러 펼치기 · 접힌 줄은 한 줄 요약
import { test, expect, createPlan, addItem } from './fixtures';

const M = '.sdt-modal[open]';

test('이름 한 줄로 넣기: "오후 5시 30분 … (예약완료)"가 시각·예약 완료로 들어간다', async ({ page }) => {
  await createPlan(page);
  await page.locator('.itin-day').first().locator('.itin-add').click();
  const title = page.locator(`${M} .item-form input.inp`).first();
  // 처음엔 세 가지만 묻는다: 무엇을 · 언제 · 장소. 나머지는 "더 적기"에 접혀 있다
  await expect(page.locator(`${M} .more-fields`)).not.toHaveAttribute('open', '');
  await expect(page.locator(`${M} [aria-label="종류"]`)).toBeHidden();
  await title.pressSequentially('오후 5시 30분 규탄노레몬 (예약완료)', { delay: 10 });
  await expect(title).toHaveValue('규탄노레몬 (예약완료)');
  await expect(page.locator(`${M} select[aria-label="시"]`)).toHaveValue('17');
  await expect(page.locator(`${M} select[aria-label="분"]`)).toHaveValue('30');
  await title.press('Enter');
  await expect(page.locator(`${M} .item-form`)).toHaveCount(0);

  const row = page.locator('.tl-row').first();
  await expect(row.locator('.tl-time')).toHaveText('17:30');
  await expect(row.locator('.tl-title strong')).toHaveText('규탄노레몬');
  await expect(row.locator('.tl-tag')).toContainText('예약 완료');
});

test('줄을 누르면 펼쳐져 메모 전체와 버튼이 나오고, 다시 누르면 접힌다', async ({ page }) => {
  await createPlan(page);
  await addItem(page, { title: '센소지', time: '10:00', place: '센소지', memo: '가미나리몬에서 사진\n나카미세 구경' });
  await addItem(page, { title: '점심', time: '12:00' });
  const row = page.locator('.tl-row').filter({ hasText: '센소지' });
  // 접힌 줄: 메모 첫 줄만. 점 안의 번호는 지도 핀 번호(1)
  await expect(row.locator('.tl-sub')).toHaveText('가미나리몬에서 사진');
  await expect(row.locator('.tl-dot')).toHaveText('1');
  // 장소가 없는 일정은 번호 없는 점
  await expect(page.locator('.tl-row').filter({ hasText: '점심' }).locator('.tl-dot')).toHaveText('');
  await expect(row.locator('.tl-more')).toHaveCount(0);

  await row.locator('.tl-title').click();
  await expect(row).toHaveClass(/\bon\b/);
  await expect(row.locator('.tl-memo')).toHaveText('가미나리몬에서 사진\n나카미세 구경');
  await expect(row.locator('.tl-acts [aria-label=고치기]')).toContainText('고치기');
  await expect(row.locator('.tl-acts a[href*="google.com/maps"]')).toBeVisible();
  // 지도 핀도 같은 번호
  await expect(page.locator('.route-map .leaflet-marker-icon').first()).toContainText('1');

  await row.locator('.tl-title').click();
  await expect(row).not.toHaveClass(/\bon\b/);
  await expect(row.locator('.tl-more')).toHaveCount(0);
});
