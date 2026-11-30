// 여행 단계: 날짜로 계산 (출발 전 · 여행 중 · 일정 끝 · 다녀옴)
import { describe, expect, it } from 'vitest';
import { tripPhase } from '../src/blog/plans-lib.js';
import { ddayLabel } from '../src/blog/ticket.js';
import { seoulToday } from '../src/blog/util.js';

/** 서울 오늘에서 n일 뒤(음수면 전) 'YYYY-MM-DD' */
const day = (n: number) => new Date(Date.parse(seoulToday()) + n * 86_400_000).toISOString().slice(0, 10);
const plan = (target: string | null, days = 5, status = 'booked') => ({ target, days, status });

describe('tripPhase', () => {
  it('날짜가 없으면 언젠가, 다녀옴이면 날짜와 상관없이 다녀옴', () => {
    expect(tripPhase(plan(null))).toEqual({ phase: 'someday' });
    expect(tripPhase(plan(day(3), 5, 'done'))).toEqual({ phase: 'done' });
  });
  it('출발 전', () => {
    expect(tripPhase(plan(day(6)))).toEqual({ phase: 'before', d: 6 });
  });
  it('여행 중: 출발일이 1일째, 마지막 날까지', () => {
    expect(tripPhase(plan(day(0)))).toEqual({ phase: 'during', day: 1, days: 5 });
    expect(tripPhase(plan(day(-1)))).toEqual({ phase: 'during', day: 2, days: 5 });
    expect(tripPhase(plan(day(-4)))).toEqual({ phase: 'during', day: 5, days: 5 });
  });
  it('일정이 끝나고 아직 다녀옴으로 바꾸지 않음', () => {
    expect(tripPhase(plan(day(-5)))).toEqual({ phase: 'after', since: 1 });
    expect(tripPhase(plan(day(-12), 3))).toEqual({ phase: 'after', since: 10 });
  });
});

describe('탑승권 D-day 글자', () => {
  it('여행 중에는 "다녀왔나요?"가 아니라 며칠째인지', () => {
    expect(ddayLabel(plan(day(0)))).toEqual({ big: 'DAY 1', small: '오늘 출발!' });
    expect(ddayLabel(plan(day(-2)))).toEqual({ big: 'DAY 3', small: '여행 중 · 5일 중' });
    expect(ddayLabel(plan(day(-7)))).toEqual({ big: 'D+7', small: '다녀왔나요?' });
    expect(ddayLabel(plan(day(4)))).toEqual({ big: 'D-4', small: '출발까지' });
  });
});
