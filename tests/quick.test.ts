// 이름 한 줄에서 시각·예약 표시 알아듣기
import { describe, expect, it } from 'vitest';
import { leadTime, trailTag } from '../src/lib/quick';

describe('leadTime', () => {
  it('24시간 표기와 범위', () => {
    expect(leadTime('13:07 점심')).toEqual({ title: '점심', time: '13:07' });
    expect(leadTime('16:40-17:30 체크인')).toEqual({ title: '체크인', time: '16:40', end: '17:30' });
    expect(leadTime('9:05 출발')).toEqual({ title: '출발', time: '09:05' });
    expect(leadTime('25:00 무엇')).toBeNull();
  });
  it('끝 시각을 치는 중에는 떼지 않는다', () => {
    expect(leadTime('16:40 - 1')).toBeNull();
    expect(leadTime('16:40 -')).toBeNull();
  });
  it('오전·오후로 적은 시각', () => {
    expect(leadTime('오후 5시 30분 신주쿠야키니쿠 규탄노레몬 총본점')).toEqual({ title: '신주쿠야키니쿠 규탄노레몬 총본점', time: '17:30' });
    expect(leadTime('오전 11시 Shunnoaji Takishita')).toEqual({ title: 'Shunnoaji Takishita', time: '11:00' });
    expect(leadTime('오후 1시 치이카와 라멘')).toEqual({ title: '치이카와 라멘', time: '13:00' });
    expect(leadTime('오전 4시 택시')).toEqual({ title: '택시', time: '04:00' });
    expect(leadTime('저녁 7시 반 하이볼바')).toEqual({ title: '하이볼바', time: '19:30' });
    expect(leadTime('오후 12시 점심')).toEqual({ title: '점심', time: '12:00' });
    expect(leadTime('밤 12시 야식')).toEqual({ title: '야식', time: '00:00' });
    expect(leadTime('20시 비행기')).toEqual({ title: '비행기', time: '20:00' });
  });
  it('애매하면 떼지 않는다', () => {
    // 오전·오후 없는 5시는 새벽인지 저녁인지 모른다
    expect(leadTime('5시 저녁')).toBeNull();
    // 분을 치는 중
    expect(leadTime('오후 5시 3')).toBeNull();
    // '반'까지만 쳤을 때는 기다린다 (30분인지 이름인지 모른다)
    expect(leadTime('오후 5시 반')).toBeNull();
    // '반'으로 시작하는 이름은 30분이 아니다
    expect(leadTime('오후 5시 반포대교 산책')).toEqual({ title: '반포대교 산책', time: '17:00' });
    expect(leadTime('센소지 구경')).toBeNull();
    expect(leadTime('오후 13시 무엇')).toBeNull();
  });
});

/** 한 글자씩 칠 때 일정 창이 하는 일: 시각이 떼어지면 남은 이름에 이어서 친다 */
function typeIt(text: string) {
  let title = '';
  let time = '';
  for (const ch of text) {
    const v = title + ch;
    const lead = leadTime(v);
    if (lead) {
      title = lead.title;
      time = lead.time;
    } else title = v;
  }
  return { title, time };
}

describe('한 글자씩 칠 때', () => {
  it("'반'이 30분인지 이름인지 정해질 때까지 기다린다", () => {
    expect(typeIt('저녁 7시 반 하이볼바')).toEqual({ title: '하이볼바', time: '19:30' });
    expect(typeIt('오후 5시 반포대교 산책')).toEqual({ title: '반포대교 산책', time: '17:00' });
    expect(typeIt('오후 5시 30분 규탄노레몬')).toEqual({ title: '규탄노레몬', time: '17:30' });
    expect(typeIt('오후 6시 반쯤 도착')).toEqual({ title: '도착', time: '18:30' });
    expect(typeIt('오전 11시 타키시타')).toEqual({ title: '타키시타', time: '11:00' });
  });
  it('끝 시각을 한글로 이어 적으면 건드리지 않는다 (이름에 찌꺼기를 남기지 않는다)', () => {
    expect(typeIt('오후 5시 ~ 7시 산책')).toEqual({ title: '오후 5시 ~ 7시 산책', time: '' });
    expect(typeIt('15시 - 체크인')).toEqual({ title: '15시 - 체크인', time: '' });
  });
  it('밤 1시는 새벽, 낮 11시는 오전', () => {
    expect(leadTime('밤 1시 돈키호테')).toEqual({ title: '돈키호테', time: '01:00' });
    expect(leadTime('밤 10시 야경')).toEqual({ title: '야경', time: '22:00' });
    expect(leadTime('낮 11시 브런치')).toEqual({ title: '브런치', time: '11:00' });
    expect(leadTime('낮 2시 카페')).toEqual({ title: '카페', time: '14:00' });
  });
});

describe('trailTag', () => {
  it('이름 끝의 예약완료를 뗀다', () => {
    expect(trailTag('규탄노레몬 총본점 (예약완료)')).toEqual({ title: '규탄노레몬 총본점', tag: 'booked' });
    expect(trailTag('택시 예약 완료')).toEqual({ title: '택시', tag: 'booked' });
    expect(trailTag('센소지 구경')).toEqual({ title: '센소지 구경' });
    // 낱말의 뒷부분이면 떼지 않는다 (뜻이 반대가 된다)
    expect(trailTag('투어 미예약함')).toEqual({ title: '투어 미예약함' });
    expect(trailTag('수영장 사전예약함')).toEqual({ title: '수영장 사전예약함' });
    // 이름이 그것뿐이면 그대로 둔다
    expect(trailTag('예약완료')).toEqual({ title: '예약완료' });
  });
});
