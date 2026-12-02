// 홈 환율 전광판: 원화 값 표기 · 내 여행 통화에 불 · 값이 없으면 칸을 안 그린다 · 출처 표시
import { describe, expect, it } from 'vitest';
import { fxBoard } from '../src/blog/plans-page.js';
import { seoulToday } from '../src/blog/util.js';

const day = (n: number) => new Date(Date.parse(seoulToday()) + n * 86_400_000).toISOString().slice(0, 10);
const fx = {
  at: '2026-12-02T00:02:32.000Z',
  rows: [
    { code: 'USD', ko: '미국 달러', unit: 1, rate: 1328.02 },
    { code: 'JPY', ko: '일본 엔', unit: 100, rate: 829.66 },
    { code: 'VND', ko: '베트남 동', unit: 100, rate: 5.12 },
  ],
};
const plan = (id: string, currency: string, target: string | null, days = 4) => ({ id, currency, target, days, status: 'booked' });

describe('환율 전광판', () => {
  it('원화 값은 쉼표·소수 둘째 자리, 자리 수를 맞춰 오른쪽 정렬', () => {
    const h = fxBoard(fx, []);
    expect(h).toContain('data-fx="1,328.02"');
    expect(h).toContain('data-fx="  829.66"');
    expect(h).toContain('data-fx="    5.12"');
    expect(h).toContain('일본 엔 <small>100</small>');
    expect(h).toContain('12월 2일 09:02 기준');
    expect(h).toContain('Rates By Exchange Rate API');
  });
  it('내 계획이 쓰는 통화(다녀온 여행은 빼고)에 불이 켜진다', () => {
    const list = [plan('a', 'JPY', day(4)), plan('b', 'USD', day(-30)), plan('c', 'VND', day(10))];
    const h = fxBoard(fx, list, new Set(['a', 'b']));
    expect(h).toMatch(/fx-row is-lit"><span class="fx-code" data-fx="JPY"/);
    expect(h).not.toMatch(/fx-row is-lit"><span class="fx-code" data-fx="USD"/); // 다녀옴
    expect(h).not.toMatch(/fx-row is-lit"><span class="fx-code" data-fx="VND"/); // 내 계획이 아님
  });
  it('값을 못 받았으면 아무것도 그리지 않는다', () => {
    expect(fxBoard(null, [])).toBe('');
    expect(fxBoard({ at: '', rows: [] }, [])).toBe('');
  });
});
