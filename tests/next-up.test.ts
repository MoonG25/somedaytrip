// 여행 중 '다음 일정' 고르기: 지금은 여행지 시간대로 재고, 시각이 지난 일정 바로 다음 순서가 '다음'
import { describe, expect, it } from 'vitest';
import { localNow, nextUp } from '../src/blog/plans-lib.js';
import type { GoMode, Item, Kind } from '../src/lib/types';

const place = (name: string, lat: number, lng: number) => ({ name, lat, lng });
const item = (id: string, day: number | null, order: number, title: string, o: { time?: string; end?: string; kind?: Kind; go?: GoMode; place?: ReturnType<typeof place> | null; memo?: string } = {}): Item => ({
  id,
  day,
  order,
  title,
  en: '',
  time: o.time ?? '',
  end: o.end ?? '',
  kind: o.kind ?? 'see',
  go: o.go ?? '',
  place: o.place === undefined ? place(title, 35.6, 139.7) : o.place,
  memo: o.memo ?? '',
  cost: null,
});

// 도쿄 계획 첫날을 닮은 하루: 시각 있는 일정 사이에 시각 없는 이동 구간이 끼어 있다
const ITEMS: Item[] = [
  item('a', 1, -1, '김포공항 출발', { time: '07:45', place: place('김포공항', 37.56, 126.8) }),
  item('b', 1, 0, '✈ 김포 → 하네다', { time: '07:45', end: '09:45', kind: 'move', go: 'flight', place: place('하네다공항', 35.55, 139.78) }),
  item('c', 1, 1, '하네다공항 → 요코하마', { kind: 'move', go: 'transit', place: place('요코하마역', 35.47, 139.62), memo: '게이큐 · 약 30분\n환승 주의' }),
  item('d', 1, 1.3, '요코하마 → 오다와라', { kind: 'move', go: 'transit', place: place('오다와라역', 35.26, 139.15) }),
  item('e', 1, 2, '텐세이엔 체크인', { time: '12:00', kind: 'stay', place: place('텐세이엔', 35.23, 139.1) }),
  item('f', 1, 3, '하츠하나 소바', { kind: 'eat', place: null }),
  item('g', 1, 5, '텐세이엔으로 (택시)', { time: '15:40', kind: 'move', go: 'car', place: place('텐세이엔', 35.23, 139.1) }),
  // 3일째: 시각이 하나도 없는 날
  item('h', 3, 1, '센소지', { place: place('센소지', 35.71, 139.79) }),
  item('i', 3, 0, '아사쿠사 몬자', { place: place('몬자', 35.71, 139.8) }),
  item('j', 3, 2, '아키하바라', { go: 'transit', place: place('아키하바라', 35.7, 139.77) }),
  // 날짜 미정
  item('z', null, 0, '언젠가 갈 곳'),
];
const TOKYO = { target: '2026-12-06', days: 5, tz: 'Asia/Tokyo' };
/** 도쿄 시각 → 시각(ms) */
const tokyo = (iso: string) => Date.parse(`${iso}+09:00`);
const pick = (now: number, plan = TOKYO, items = ITEMS) => {
  const n = nextUp(items, plan, now)!;
  return { day: n.day, next: n.next?.id ?? null, after: n.after?.id ?? null, from: n.from?.id ?? null, ended: n.ended };
};

describe('localNow', () => {
  it('계획의 시간대로 날짜와 시각을 잰다', () => {
    const t = Date.parse('2026-12-06T23:30:00Z');
    expect(localNow(t, 'Asia/Tokyo')).toEqual({ date: '2026-12-07', time: '08:30' });
    expect(localNow(t, 'Europe/Lisbon')).toEqual({ date: '2026-12-06', time: '23:30' });
    expect(localNow(Date.parse('2026-12-06T15:00:00Z'), 'Asia/Tokyo')).toEqual({ date: '2026-12-07', time: '00:00' });
  });
  it('시간대 이름이 틀리면 서울', () => {
    expect(localNow(Date.parse('2026-12-06T23:30:00Z'), 'Mars/Base')).toEqual({ date: '2026-12-07', time: '08:30' });
  });
});

describe('nextUp: 시각이 있는 일정과 없는 일정이 섞인 날', () => {
  it('아직 아무것도 지나지 않았으면 그날 첫 일정', () => {
    expect(pick(tokyo('2026-12-06T06:00'))).toEqual({ day: 1, next: 'a', after: 'b', from: null, ended: false });
  });
  it('시각이 지난 일정 바로 다음 순서: 시각 없는 이동 구간이 다음이 된다 (하네다 → 요코하마)', () => {
    const n = nextUp(ITEMS, TOKYO, tokyo('2026-12-06T08:30'))!;
    expect(n.next?.title).toBe('하네다공항 → 요코하마');
    expect(n.next?.kind).toBe('move');
    // 출발지는 바로 앞 장소(하네다), 그다음은 다음 이동 구간
    expect(n.from?.id).toBe('b');
    expect(n.after?.id).toBe('d');
    expect(n.time).toBe('08:30');
  });
  it('시각이 지금과 같은 일정은 아직 다음 (지금 시작)', () => {
    expect(pick(tokyo('2026-12-06T07:45')).next).toBe('a');
    expect(pick(tokyo('2026-12-06T07:46')).next).toBe('c');
  });
  it('시각 없는 일정은 다음 시각 일정이 지나야 지난 것으로 본다', () => {
    expect(pick(tokyo('2026-12-06T11:59')).next).toBe('c');
    // 12:00 체크인이 지나면 그 뒤 소바집. 장소 없는 일정이어도 다음이 되고, 그 뒤 택시까지의 출발지는 체크인한 곳
    expect(pick(tokyo('2026-12-06T12:01'))).toEqual({ day: 1, next: 'f', after: 'g', from: 'e', ended: false });
  });
});

describe('nextUp: 마지막 일정이 지난 뒤 · 오늘 일정이 없는 날', () => {
  it('마지막 일정의 시각까지 지나면 다음 없음 (오늘 일정 끝)', () => {
    // 15:40 택시가 시작하는 때까지는 그 앞의 시각 없는 소바집이 다음
    expect(pick(tokyo('2026-12-06T15:40')).next).toBe('f');
    expect(pick(tokyo('2026-12-06T15:41'))).toEqual({ day: 1, next: null, after: null, from: null, ended: true });
    expect(pick(tokyo('2026-12-06T23:59')).ended).toBe(true);
  });
  it('오늘 적은 일정이 없으면 다음 없음 · 끝난 것도 아님', () => {
    expect(pick(tokyo('2026-12-07T09:00'))).toEqual({ day: 2, next: null, after: null, from: null, ended: false });
  });
  it('시각이 없는 날은 순서대로 첫 일정. 출발지는 일정이 있던 전날의 마지막 장소', () => {
    expect(pick(tokyo('2026-12-08T07:00'))).toEqual({ day: 3, next: 'i', after: 'h', from: 'g', ended: false });
    expect(pick(tokyo('2026-12-08T22:00')).next).toBe('i');
  });
  it('시각을 순서와 다르게 적었어도 아직 안 온 시각이 남았으면 그것', () => {
    const odd = [item('p', 1, 0, '저녁', { time: '18:00' }), item('q', 1, 1, '아침', { time: '09:00' })];
    expect(pick(tokyo('2026-12-06T10:00'), TOKYO, odd)).toEqual({ day: 1, next: 'p', after: null, from: null, ended: false });
  });
});

describe('nextUp: 여행지 시간 자정 앞뒤', () => {
  it('도쿄 23:59는 그날, 00:01은 다음 날', () => {
    expect(pick(Date.parse('2026-12-07T14:59:00Z')).day).toBe(2);
    const n = pick(Date.parse('2026-12-07T15:01:00Z'));
    expect(n).toEqual({ day: 3, next: 'i', after: 'h', from: 'g', ended: false });
  });
  it('서울과 다른 시간대: 리스본은 서울이 이미 다음 날이어도 아직 그날', () => {
    const lisbon = { ...TOKYO, tz: 'Europe/Lisbon' };
    // 서울 12/7 08:30 = 리스본 12/6 23:30 → 1일째, 마지막 일정까지 지남
    expect(pick(Date.parse('2026-12-06T23:30:00Z'), lisbon)).toEqual({ day: 1, next: null, after: null, from: null, ended: true });
    // 리스본 자정을 넘기면 2일째 (일정 없음)
    expect(pick(Date.parse('2026-12-07T00:01:00Z'), lisbon).day).toBe(2);
  });
  it('출발 전날 밤·마지막 날 다음 날 0시는 여행 중이 아니다', () => {
    expect(nextUp(ITEMS, TOKYO, tokyo('2026-12-05T23:59'))).toBeNull();
    expect(nextUp(ITEMS, TOKYO, tokyo('2026-12-10T23:59'))?.day).toBe(5);
    expect(nextUp(ITEMS, TOKYO, tokyo('2026-12-11T00:00'))).toBeNull();
    expect(nextUp(ITEMS, { target: null, days: 5, tz: 'Asia/Tokyo' }, tokyo('2026-12-06T09:00'))).toBeNull();
  });
});
