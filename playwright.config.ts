// 브라우저 테스트. 테스트 서버는 개발용 파일 저장소(.e2e-data)만 쓴다: 운영 DB에 절대 붙지 않게 DATABASE_URL을 비운다.
// 장소 검색(외부 API)은 테스트마다 정해 둔 응답으로 바꿔 끼운다 (e2e/fixtures.ts).
// 로컬: npm run e2e (먼저 npm run build) · 실제 검색으로 일본 시간표 87줄: npm run e2e:japan
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 3300);

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [
    { name: 'chromium', testIgnore: /(iphone|fold)(-[a-z]+)?\.spec\.ts/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
    // 아이폰 사파리 엔진(WebKit)으로만 나는 배치 문제를 본다 (크롬에서는 멀쩡한 넘침 등)
    { name: 'iphone', testMatch: /iphone(-[a-z]+)?\.spec\.ts/, use: { ...devices['iPhone 15'] } },
    // 기장의 휴대폰 갤럭시 Z 폴드8 (Playwright에 폴드8 설정이 없어 폴드7 설정에 폴드8 추정 크기: 접음 416×657, 펼침 816×616, 배율 3, 브라우저 막대 76px 뺌)
    { name: 'fold-cover', testMatch: /fold(-[a-z]+)?\.spec\.ts/, use: { ...devices['Galaxy Z Fold 7 Cover'], viewport: { width: 416, height: 581 }, screen: { width: 416, height: 657 }, deviceScaleFactor: 3 } },
    { name: 'fold-open', testMatch: /fold(-[a-z]+)?\.spec\.ts/, use: { ...devices['Galaxy Z Fold 7'], viewport: { width: 816, height: 540 }, screen: { width: 816, height: 616 }, deviceScaleFactor: 3 } },
    // 맥 사파리에서도 커서가 어디서나 하나인지 (창 안에서 커서가 사라진 적이 있다)
    { name: 'safari', testMatch: /cursor\.spec\.ts/, use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    command: `rm -rf .e2e-data && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { DATABASE_URL: '', SDT_DATA_DIR: '.e2e-data', SDT_NO_LIMIT: '1', NEXT_PUBLIC_SITE_URL: `http://localhost:${PORT}` },
  },
});
