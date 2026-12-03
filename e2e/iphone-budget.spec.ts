// 아이폰 사파리 엔진(WebKit): 계획 화면의 예상 경비 칸이 화면 폭 안에 들어오고, 손가락으로 더하고 고칠 수 있다
// 2026-12-03 점검: 아이폰 15(393px)에서 경비 칸이 451px로 그려져 '추가'·'+'·'다 같이'·지우기 단추가 화면 밖에 있었다.
// html·body가 overflow-x: clip이라 화면 전체는 옆으로 밀리지 않고 잘리기만 한다: 단추의 오른쪽 끝을 직접 잰다.
import { devices, type Page } from '@playwright/test';
import { test, expect, createPlan, newPerson, boardAsGuest } from './fixtures';

/** 경비 칸까지 스크롤하고 넘친 곳을 잰다 */
async function measure(page: Page) {
  const bb = page.locator('#budget');
  await bb.scrollIntoViewIfNeeded();
  return bb.evaluate((box) => {
    const vw = innerWidth;
    const right = (sel: string) => {
      const e = box.querySelector(sel);
      return e ? Math.round(e.getBoundingClientRect().right * 10) / 10 : null;
    };
    // 화면 밖으로 나간 것 (많이 나간 것부터): 실패했을 때 무엇이 넘쳤는지 보인다
    const out = [...box.querySelectorAll<HTMLElement>('*')]
      .map((e) => ({ e, over: Math.round(e.getBoundingClientRect().right - vw) }))
      .filter((x) => x.over > 0)
      .sort((a, b) => b.over - a.over)
      .slice(0, 6)
      .map(({ e, over }) => `${e.tagName.toLowerCase()}${e.className ? `.${String(e.className).trim().split(/\s+/).join('.')}` : ''} +${over}px`);
    return {
      vw,
      page: document.documentElement.scrollWidth - vw,
      box: box.scrollWidth - box.clientWidth,
      width: Math.round(box.getBoundingClientRect().width),
      add: right('.bb-add button[type=submit]'),
      plus: right('.bb-ppl button[aria-label="한 명 늘리기"]'),
      per: right('.bb-row .b-per'),
      del: right('.bb-row .bb-del'),
      chip: right('.bb-sugg .chip:last-child'),
      send: right('.bb-send .btn--solid'),
      out,
    };
  });
}

/** 화면 안에 다 들어오는지 (없는 단추는 건너뛴다) */
function expectFits(m: Awaited<ReturnType<typeof measure>>, need: ('add' | 'plus' | 'per' | 'del' | 'chip' | 'send')[]) {
  const why = `경비 칸 ${m.width}px · 화면 ${m.vw}px · 넘친 것: ${m.out.join(', ') || '없음'}`;
  expect(m.page, why).toBeLessThanOrEqual(0);
  expect(m.box, why).toBeLessThanOrEqual(0);
  for (const k of need) {
    expect(m[k], `${k} 단추가 없다`).not.toBeNull();
    expect(m[k]!, `${k} 단추 오른쪽 끝 · ${why}`).toBeLessThanOrEqual(m.vw);
  }
}

test('예상 경비: 기장과 승객 모두 화면 안에서 손가락으로 항목을 더하고 합계가 바뀐다', async ({ page, browser }) => {
  const { url } = await createPlan(page, { place: '도쿄', travelers: 2 });
  const bb = page.locator('#budget');

  // 비어 있을 때: 입력 줄 · 인원 · 빠른 항목 줄
  expectFits(await measure(page), ['add', 'plus', 'chip']);

  // 손가락으로 '숙소'를 더하고 금액을 적는다 (숙소는 '다 같이')
  await bb.locator('input[aria-label="예산 항목 추가"]').tap();
  await bb.locator('input[aria-label="예산 항목 추가"]').fill('숙소');
  await bb.locator('.bb-add button[type=submit]').tap();
  const row = bb.locator('.bb-row').last();
  await expect(row.locator('.b-per')).toHaveText('다 같이');
  await row.locator('.bb-amt input').tap();
  await row.locator('.bb-amt input').fill('300000');
  await expect(bb.locator('.bb-sum b').first()).toHaveText('₩150,000');
  await expect(bb.locator('.bb-sum b').nth(1)).toHaveText('₩300,000');
  await expect(bb.locator('.bb-status')).toHaveText(/저장했어요/);
  expectFits(await measure(page), ['add', 'plus', 'per', 'del', 'chip']);

  // 승객도 아이폰으로 탑승해서 같은 칸을 쓴다
  const { page: g, ctx } = await newPerson(browser, { ...devices['iPhone 15'] });
  await boardAsGuest(g, url, '민지');
  const gb = g.locator('#budget');
  await expect(gb.locator('.bb-row')).toHaveCount(1);
  expectFits(await measure(g), ['add', 'plus', 'per', 'del', 'chip']);
  await gb.locator('.bb-sugg .chip', { hasText: '식비' }).tap();
  const meal = gb.locator('.bb-row').last();
  await expect(meal.locator('.bb-name')).toHaveValue('식비');
  await meal.locator('.bb-amt input').tap();
  await meal.locator('.bb-amt input').fill('50000');
  await expect(gb.locator('.bb-sum b').first()).toHaveText('₩200,000');
  await expect(gb.locator('.bb-sum b').nth(1)).toHaveText('₩400,000');
  // 승객의 '제안 보내기' 줄까지 화면 안에
  await expect(gb.locator('.bb-send')).toContainText('변경 1개');
  expectFits(await measure(g), ['add', 'plus', 'per', 'del', 'chip', 'send']);
  await ctx.close();
});
