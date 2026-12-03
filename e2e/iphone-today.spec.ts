// 아이폰 15 (동행): 여행 중에 계획을 열면 첫 화면에 오늘 · 다음 일정 한 칸 (점검 때는 3,890px 아래)
import { test } from './fixtures';
import { todayScenario } from './today';

test('여행 중: 스크롤 없이 다음 일정이 보이고 시각이 지나면 바뀐다 (기장·승객)', async ({ page, browser }) => {
  await todayScenario(page, browser, test.info());
});
