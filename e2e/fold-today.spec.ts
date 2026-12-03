// 갤럭시 Z 폴드8 (기장의 휴대폰, 접음·펼침): 여행 중에 계획을 열면 첫 화면에 오늘 · 다음 일정 한 칸.
// 2026-12-03 점검 때는 접은 화면에서 오늘 첫 일정이 3,760px, 펼친 화면에서 2,915px 아래였다.
import { test } from './fixtures';
import { todayScenario } from './today';

test('여행 중: 스크롤 없이 다음 일정이 보이고 시각이 지나면 바뀐다 (기장·승객)', async ({ page, browser }) => {
  await todayScenario(page, browser, test.info());
});
