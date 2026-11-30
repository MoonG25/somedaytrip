// 여행 단계: 날짜로 계산 (출발 전 · 여행 중 · 일정 끝 · 다녀옴)
import { describe, expect, it } from 'vitest';
import { tripPhase, shownStatus } from '../src/blog/plans-lib.js';
import { ddayLabel } from '../src/blog/ticket.js';
import { seoulToday } from '../src/blog/util.js';

/** 서울 오늘에서 n일 뒤(음수면 전) 'YYYY-MM-DD' */
const day = (n: number) => new Date(Date.parse(seoulToday()) + n * 86_400_000).toISOString().slice(0, 10);
import type { Status } from '../src/lib/types';
const plan = (target: string | null, days = 5, status: Status = 'booked') => ({ target, days, status });

describe('tripPhase', () => {
  it('날짜가 없으면 언젠가, 다녀옴이면 날짜와 상관없이 다녀옴', () => {
    expect(tripPhase(plan(null))).toEqual({ phase: 'someday' });
    expect(tripPhase(plan(day(3), 5, 'done'))).toEqual({ phase: 'done', auto: false });
  });
  it('출발 전', () => {
    expect(tripPhase(plan(day(6)))).toEqual({ phase: 'before', d: 6 });
  });
  it('여행 중: 출발일이 1일째, 마지막 날까지', () => {
    expect(tripPhase(plan(day(0)))).toEqual({ phase: 'during', day: 1, days: 5 });
    expect(tripPhase(plan(day(-1)))).toEqual({ phase: 'during', day: 2, days: 5 });
    expect(tripPhase(plan(day(-4)))).toEqual({ phase: 'during', day: 5, days: 5 });
  });
  it('일정 기간이 다 지나면 저절로 다녀옴 (3박 4일이면 출발 4일 뒤부터)', () => {
    expect(tripPhase(plan(day(-3), 4))).toEqual({ phase: 'during', day: 4, days: 4 });
    expect(tripPhase(plan(day(-4), 4))).toEqual({ phase: 'done', auto: true });
    expect(tripPhase(plan(day(-20), 4))).toEqual({ phase: 'done', auto: true });
    expect(shownStatus(plan(day(-20), 4))).toBe('done');
    expect(shownStatus(plan(day(3), 4))).toBe('booked');
  });
  it('안 갔어요로 바꾸면 날짜가 지나도 다녀옴이 아니다', () => {
    expect(tripPhase(plan(day(-20), 4, 'skipped'))).toEqual({ phase: 'skipped' });
    expect(shownStatus(plan(day(-20), 4, 'skipped'))).toBe('skipped');
    expect(tripPhase(plan(day(-20), 4, 'done'))).toEqual({ phase: 'done', auto: false });
  });
});

describe('탑승권 D-day 글자', () => {
  it('여행 중에는 "다녀왔나요?"가 아니라 며칠째인지', () => {
    expect(ddayLabel(plan(day(0)))).toEqual({ big: 'DAY 1', small: '오늘 출발!' });
    expect(ddayLabel(plan(day(-2)))).toEqual({ big: 'DAY 3', small: '여행 중 · 5일 중' });
    expect(ddayLabel(plan(day(-7)))).toEqual({ big: '✓', small: '다녀왔어요' });
    expect(ddayLabel(plan(day(-7), 5, 'skipped'))).toEqual({ big: '—', small: '안 갔어요' });
    expect(ddayLabel(plan(day(4)))).toEqual({ big: 'D-4', small: '출발까지' });
  });
});
