// e2e 공용 도우미: 장소 검색 고정 응답 · 계획 만들기 · 탑승 · 일정 추가 · 가입
// 섬데트는 회원제: 계획을 만드는 사람은 기장 계정으로, 링크로 온 승객도 가입하고 탑승한다 (비회원은 둘러보기만)
import { withExif } from './exif';
import { test as base, expect, type Page, type BrowserContext } from '@playwright/test';

type Hit = { name: string; en?: string; address?: string; country?: string; countryCode?: string; city?: string; lat: number; lng: number; kind: 'region' | 'poi'; source: string };
const region = (name: string, en: string, country: string, countryCode: string, lat: number, lng: number): Hit => ({ name, en, country, countryCode, lat, lng, kind: 'region', source: 'list' });
const poi = (name: string, en: string, lat: number, lng: number, address = ''): Hit => ({ name, en, address, lat, lng, kind: 'poi', source: 'osm' });

/** 외부 검색 대신 쓰는 고정 결과 (검색어 → 결과) */
export const PLACES: Record<string, Hit[]> = {
  도쿄: [region('도쿄', 'Tokyo', '일본', 'JP', 35.6812, 139.7671)],
  오사카: [region('오사카', 'Osaka', '일본', 'JP', 34.6937, 135.5023)],
  런던: [region('런던', 'London', '영국', 'GB', 51.5074, -0.1278)],
  후쿠오카: [region('후쿠오카', 'Fukuoka', '일본', 'JP', 33.5902, 130.4017)],
  리스본: [region('리스본', 'Lisbon', '포르투갈', 'PT', 38.7223, -9.1393)],
  강릉: [region('강릉', 'Gangneung', '대한민국', 'KR', 37.7519, 128.8761)],
  제주: [region('제주', 'Jeju', '대한민국', 'KR', 33.4996, 126.5312)],
  삿포로: [region('삿포로', 'Sapporo', '일본', 'JP', 43.0618, 141.3545)],
  센소지: [poi('센소지', 'Sensō-ji', 35.7148, 139.7967, '浅草, 다이토구, 도쿄도')],
  시부야: [poi('시부야 스크램블', 'Shibuya Crossing', 35.6595, 139.7005, '시부야구, 도쿄도')],
  츠키지: [poi('츠키지 장외시장', 'Tsukiji Outer Market', 35.6655, 139.7707, '주오구, 도쿄도')],
  하네다: [poi('하네다공항', 'Haneda Airport', 35.5494, 139.7798, '오타구, 도쿄도')],
  스카이트리: [poi('도쿄 스카이트리', 'Tokyo Skytree', 35.7101, 139.8107, '스미다구, 도쿄도')],
  // 띄어쓰기 없는 긴 일본 주소 (좁은 화면에서 장소 칸이 넘치지 않는지 볼 때)
  캐릭터: [poi('ちいかわらんど TOKYO Station', 'Chiikawa Land Tokyo Station', 35.68125, 139.76724, '東京都千代田区丸の内1-9-1東京駅一番街B1F東京キャラクターストリート')],
};

/** 페이지의 /api/places 요청을 고정 결과로 */
export async function stubPlaces(target: Page | BrowserContext) {
  await target.route('**/api/places?**', async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') || '';
    const key = Object.keys(PLACES).find((k) => q.includes(k));
    await route.fulfill({ json: { hits: key ? PLACES[key] : [] } });
  });
}

export const test = base.extend<{ stubbed: void }>({
  // 모든 테스트에서 검색을 고정한다 (새로 만드는 컨텍스트는 newPerson으로)
  stubbed: [
    async ({ context }, use) => {
      await stubPlaces(context);
      await use();
    },
    { auto: true },
  ],
  // 확인 창(confirm)은 자동으로 수락
  page: async ({ page }, use) => {
    page.on('dialog', (d) => d.accept());
    await use(page);
  },
});
export { expect };

export const uid = () => Math.random().toString(36).slice(2, 7);

/** 새 브라우저(다른 사람) — 검색 고정 · 확인 창 자동 수락 */
export async function newPerson(browser: import('@playwright/test').Browser, opts: Parameters<import('@playwright/test').Browser['newContext']>[0] = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', ...opts });
  await stubPlaces(ctx);
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  return { ctx, page };
}

export const acceptDialogs = (page: Page) => page.on('dialog', (d) => d.accept());

/** 이 브라우저가 로그인해 있는지 */
export const authed = async (page: Page) => (await page.context().cookies()).some((c) => c.name === 'sdt_authed' && !!c.value);

/** 새 계정으로 가입 (닉네임은 겹치지 않게 짧은 꼬리를 붙인다). 이메일·닉네임을 돌려준다 */
export async function join(page: Page, name = '승객') {
  const nick = `${name}${uid()}`.slice(0, 20);
  const email = `${uid()}${uid()}@example.com`;
  await signup(page, { email, nick });
  return { email, nick };
}

/** 발권 흐름으로 계획 만들기. 로그인하지 않았으면 기장 계정부터 만든다.
 *  owner: 탑승권에 찍히는 기장 이름 (null이면 계정 닉네임 그대로). pw는 예전 호출과 맞추려고 받기만 한다 */
export async function createPlan(page: Page, { place = '도쿄', pw: _pw, owner = '기장', someday = true, travelers = 0 }: { place?: string; pw?: string | null; owner?: string | null; someday?: boolean; travelers?: number } = {}) {
  const account = (await authed(page)) ? null : await join(page, owner || '기장');
  await page.goto('/new');
  await page.locator('.composer-form').waitFor();
  await page.fill('input[name=q]', place);
  await page.locator('.ac-list li[data-i]').first().waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.dest-card:not([hidden])').waitFor();
  if (someday) await page.click('[data-when="someday"]');
  if (travelers) await page.click(`[data-qppl="${travelers}"]`);
  await page.click('.composer-actions [data-save]');
  await page.locator('.issue-modal[open]').waitFor();
  if (owner) await page.fill('.issue-modal input[name=ownerName]', owner);
  await page.click('[data-issue]');
  await page.waitForURL(/\/p\/\w+\//, { timeout: 20_000 });
  await page.locator('.sdt-modal[open]').waitFor();
  await page.click('.sdt-modal[open] .sdt-modal-head button');
  const url = page.url().split('?')[0];
  return { url, id: url.split('/p/')[1].split('/')[0], email: account?.email ?? '', nick: account?.nick ?? '' };
}

/** 링크로 온 승객(회원): 로그인하지 않았으면 가입부터 → 탑승 수속 → 스텁 뜯기. 닉네임을 돌려준다 */
export async function boardAsGuest(page: Page, url: string, name?: string) {
  const account = (await authed(page)) ? null : await join(page, name || '승객');
  await page.goto(url);
  await page.locator('.boarding-gate .ticket').waitFor();
  await page.click('text=탑승권 받기');
  await page.click('text=뜯고 탑승하기');
  await page.locator('.boarding-gate').waitFor({ state: 'detached' });
  return account?.nick ?? '';
}

/** 링크만 가진 비회원: 둘러보기 → 스텁 뜯기 (읽기만) */
export async function viewAsVisitor(page: Page, url: string) {
  await page.goto(url);
  await page.locator('.boarding-gate .ticket').waitFor();
  await page.getByRole('button', { name: '둘러보기', exact: true }).click();
  await page.click('text=뜯고 탑승하기');
  await page.locator('.boarding-gate').waitFor({ state: 'detached' });
}

/** 수속 없이 바로 들어가기 (홈에서 탑승권을 뜯고 온 것처럼) */
export async function skipGate(ctx: BrowserContext) {
  await ctx.addInitScript(() => {
    try {
      const m = location.pathname.match(/^\/p\/([^/]+)/);
      if (m) sessionStorage.setItem('sdt:tore', m[1]);
    } catch {}
  });
}

export async function setTime(page: Page, t: string) {
  const [h, m] = t.split(':');
  await page.selectOption('.sdt-modal[open] select[aria-label="시"]', h);
  await page.selectOption('.sdt-modal[open] select[aria-label="분"]', m);
}

/** 일정 창의 "더 적기"를 편다 (종류·상태·끝 시각·비용·메모) */
export async function openMore(page: Page) {
  const d = page.locator('.sdt-modal[open] .more-fields');
  if (!(await d.evaluate((e) => (e as HTMLDetailsElement).open))) await d.locator('summary').click();
}

/** 그날 일정 추가 (기장은 바로, 승객은 바구니로) */
export async function addItem(page: Page, { day = 1, title, time, place, memo }: { day?: number; title: string; time?: string; place?: string; memo?: string }) {
  const dayEl = page.locator('.itin-day').nth(day - 1);
  // 좁은 화면에서는 그린 뒤에 첫날 말고는 접힌다: 추가 단추가 안 보이면 그날을 펴고 넣는다
  const add = dayEl.locator('.itin-add');
  try {
    await add.click({ timeout: 3000 });
  } catch {
    await dayEl.locator('.itin-fold[aria-expanded="false"]').click();
    await add.click();
  }
  await page.locator('.sdt-modal[open] .item-form').waitFor();
  await page.locator('.sdt-modal[open] .item-form input.inp').first().fill(title);
  if (time) await setTime(page, time);
  if (place) {
    await page.fill('.sdt-modal[open] input[aria-label="장소 검색"]', place);
    await page.locator('.sdt-modal[open] .ac-list li[data-i]').first().click();
  }
  if (memo) {
    await openMore(page);
    await page.fill('.sdt-modal[open] [placeholder="예: 새벽 6시 반 출발"]', memo);
  }
  await page.click('.sdt-modal[open] button[type=submit]');
  await page.locator('.sdt-modal[open] .item-form').waitFor({ state: 'detached' });
}

/** 바구니의 제안 보내기 */
export async function sendBasket(page: Page, message = '') {
  await page.click('.basket .btn--solid');
  await page.locator('.sdt-modal[open] .opcards').waitFor();
  if (message) await page.fill('.sdt-modal[open] textarea', message);
  await page.click('.sdt-modal[open] button[type=submit]');
  await page.locator('.basket').waitFor({ state: 'detached' });
}

export async function signup(page: Page, { email, nick, pw = 'pass12345' }: { email: string; nick: string; pw?: string }) {
  await page.goto('/signup');
  await page.fill('input[type=email]', email);
  await page.fill('input[autocomplete=nickname]', nick);
  await page.fill('input[autocomplete=new-password]', pw);
  await page.check('.auth-agree input');
  await expect(page.locator('#h-email')).toContainText('쓸 수 있는');
  await expect(page.locator('#h-nick')).toContainText('쓸 수 있는');
  await page.click('.auth-submit');
  await page.waitForURL(/\/account/);
}

export async function login(page: Page, email: string, pw = 'pass12345') {
  await page.goto('/login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', pw);
  await page.click('.auth-submit');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

/** 페이지 오류 모으기 */
export function collectErrors(page: Page) {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(e.message));
  return errs;
}

/* ---------- 다녀온 여행 만들기 (여행기·사진 테스트) ---------- */
export const seoulDay = (n: number) => new Date(Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(Date.now())) + n * 86_400_000).toISOString().slice(0, 10);

/** 승객이 날짜를 지난주로 고치자고 하고 기장이 반영 → 다녀온 여행 */
export async function finishTrip(page: Page, browser: import('@playwright/test').Browser, url: string) {
  const { page: g, ctx } = await newPerson(browser);
  await boardAsGuest(g, url, '민지');
  await g.click('text=정보 고치자고 하기');
  await g.locator('.sdt-modal[open] input[type=date]').fill(seoulDay(-6));
  await g.locator('.sdt-modal[open] input[type=number]').first().fill('3');
  await g.locator('.sdt-modal[open] button[type=submit]').click();
  await expect(g.locator('.meta-pend li').first()).toBeVisible();
  await ctx.close();
  await page.goto(url);
  while (await page.locator('.meta-pend li button:has-text("반영")').count()) {
    const n = await page.locator('.meta-pend li').count();
    await page.locator('.meta-pend li button:has-text("반영")').first().click();
    await expect(page.locator('.meta-pend li')).toHaveCount(n - 1);
  }
}

/** JPEG 한 장 (기본 640×480, 바탕은 CSS background 값: 단색이나 반반 그림). 폰 설정을 물려받지 않게 데스크톱 크기로 찍는다 */
export async function makeJpeg(browser: import('@playwright/test').Browser, color: string, w = 640, h = 480) {
  const p2 = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  await p2.setContent(`<body style="margin:0"><div style="width:${w}px;height:${h}px;background:${color}"></div></body>`);
  const raw = await p2.screenshot({ type: 'jpeg', quality: 95, clip: { x: 0, y: 0, width: w, height: h } });
  await p2.close();
  return raw;
}

/** 그림(PNG·JPEG 바이트)의 몇 군데 색: 점은 폭·높이에 대한 비율 [x, y] */
export async function sampleColors(page: Page, bytes: Buffer, points: [number, number][]) {
  return page.evaluate(
    async ([b64, pts]) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bin]));
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext('2d')!;
      g.drawImage(bmp, 0, 0);
      return {
        w: bmp.width,
        h: bmp.height,
        px: pts.map(([x, y]) => [...g.getImageData(Math.min(bmp.width - 1, Math.round(x * bmp.width)), Math.min(bmp.height - 1, Math.round(y * bmp.height)), 1, 1).data].slice(0, 3)),
      };
    },
    [bytes.toString('base64'), points] as const
  );
}

/** 사진첩에 단색 사진 한 장 (i번째, 사진 정보에 찍은 시각·위치) */
export async function uploadPhoto(page: Page, browser: import('@playwright/test').Browser, color: string, i: number) {
  const raw = await makeJpeg(browser, color);
  await page.locator('#album .album-up input').setInputFiles({ name: `p${i}.jpg`, mimeType: 'image/jpeg', buffer: withExif(raw, { date: `${seoulDay(-5).replace(/-/g, ':')} 1${i}:00:00`, offset: '+09:00', lat: 35.71, lng: 139.79 }) });
  await expect(page.locator('#album .eyebrow')).toContainText(`${i + 1}장`);
}


/** 다녀온 여행의 일정 몇 줄 (여행기를 쓰면서 보는 일정 테스트): 첫날 둘(하나는 메모), 둘째 날 하나, 셋째 날은 비운다 */
export async function seedTrip(page: Page) {
  await addItem(page, { day: 1, title: '아사쿠사 산책', time: '10:00', memo: '센소지 앞에서 사진' });
  await addItem(page, { day: 1, title: '점심 라멘', time: '12:30' });
  await addItem(page, { day: 2, title: '시부야 스카이', time: '16:00' });
}

/** 여행기 쓰기 페이지로 (계획 화면 위쪽 여행기 칸의 쓰기·고치기 단추) */
export async function openWriter(page: Page) {
  await page.locator('#review').getByRole('link', { name: /여행기 쓰기|내 여행기 고치기/ }).click();
  await page.waitForURL(/\/review\/write$/);
  await expect(page.locator('.wr .rv-seg').first()).toBeVisible();
}
/** 쓰기 페이지에서 발행하고 읽기 페이지로 */
export async function publish(page: Page) {
  await page.locator('.wr-bar').getByRole('button', { name: '발행', exact: true }).click();
  await page.waitForURL(/\/review\/(?!write)[a-z0-9]+$/);
}
