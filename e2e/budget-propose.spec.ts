// 승객도 예산·계획 정보를 고친다: 모아서 제안 → 기장이 반영해야 바뀐다. 줄마다 담당·예약 끝
import { test, expect, createPlan, newPerson, boardAsGuest } from './fixtures';

test('승객이 예산을 더하고 담당을 적어 제안 → 기장이 반영', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '강릉' });
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '민지');
  const bb = g.locator('#budget');
  await bb.locator('input[aria-label="예산 항목 추가"]').fill('숙소');
  await bb.locator('.bb-add button[type=submit]').click();
  await bb.locator('.bb-row').last().locator('.bb-amt input').fill('300000');
  await bb.locator('.bb-row').last().locator('.bb-booked').click();
  await bb.locator('.bb-row').last().locator('input[aria-label="숙소 담당"]').fill('민지');
  const bar = bb.locator('.bb-send');
  await expect(bar).toContainText('변경 1개');
  await bar.locator('input[aria-label="제안하는 사람 이름"]').fill('민지');
  await bar.locator('button:has-text("제안 보내기")').click();
  await expect(bb.locator('.bb-pend li')).toHaveCount(1);
  await expect(bb.locator('.bb-pend li')).toContainText("예산 '숙소'");
  await expect(bb.locator('.bb-row')).toHaveCount(0);

  // 기장: 대기 중인 예산 제안을 반영
  await page.reload();
  const ob = page.locator('#budget');
  await expect(ob.locator('.bb-pend li')).toContainText('민지의 제안');
  await ob.locator('.bb-pend li button:has-text("반영")').click();
  await expect(ob.locator('.bb-row')).toHaveCount(1);
  await expect(ob.locator('.bb-row input[aria-label="숙소 담당"]')).toHaveValue('민지');
  await expect(ob.locator('.bb-row .bb-booked')).toHaveText('✓ 예약 끝');
  await expect(ob.locator('.bb-pend li')).toHaveCount(0);
  await ctx.close();
});

test('승객이 계획 정보(출발일)를 고치자고 하면 기장이 위에서 반영', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '강릉' });
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '준호');
  await g.click('text=정보 고치자고 하기');
  const m = g.locator('.sdt-modal[open]');
  await m.locator('input[type=date]').fill('2026-12-06');
  await m.locator('input[placeholder="예: 민지"]').fill('준호');
  await m.locator('button[type=submit]').click();
  await expect(g.locator('.meta-pend li')).toContainText('출발일');

  await page.reload();
  await page.locator('.meta-pend li button:has-text("반영")').click();
  await expect(page.locator('.meta-pend')).toHaveCount(0);
  await expect(page.locator('.ticket--big')).toContainText(/12/);
  await ctx.close();
});
