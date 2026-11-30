// 일정 이름 한 줄에서 시각·예약 표시를 알아듣는다 (칸을 따로 채우지 않아도 되게).
//  "13:07 점심" · "16:40-17:30 체크인" · "오후 5시 30분 규탄노레몬" · "오전 11시 타키시타" · "… (예약완료)"
import type { ItemTag } from './types';

// 이름 칸이 구분자(-–~→)로 시작하면 아직 끝 시각을 치는 중이라 떼지 않는다 ("16:40 - 17:30 체크인"을 한 글자씩 칠 때)
const LEAD_HM = /^\s*(\d{1,2}):([0-5]\d)(?:\s*[-–~→]\s*(\d{1,2}):([0-5]\d))?\s+(?![-–~→])(\S[\s\S]*)$/;
// "오후 5시 30분 …" · "오전 11시 …" · "저녁 7시 반 …". 이름이 숫자로 시작하면 아직 분을 치는 중일 수 있어 떼지 않는다
const LEAD_KO = /^\s*(오전|오후|아침|새벽|낮|저녁|밤)?\s*(\d{1,2})시\s*(?:([0-5]?\d)분|(반)(?=\s))?\s+(?!\d)(\S[\s\S]*)$/;
const AM = new Set(['오전', '아침', '새벽']);

const hhmm = (h: number, m: number) => (h >= 0 && h < 24 && m >= 0 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null);

export interface Lead {
  title: string;
  time: string;
  end?: string;
}

/** 이름 앞의 시각을 뗀다. 없거나 애매하면 null (오전·오후 없이 12시 이하면 애매해서 떼지 않는다) */
export function leadTime(text: string): Lead | null {
  const m = text.match(LEAD_HM);
  if (m) {
    const time = hhmm(Number(m[1]), Number(m[2]));
    const end = m[3] ? hhmm(Number(m[3]), Number(m[4])) : null;
    if (!time || (m[3] && !end)) return null;
    return { title: m[5], time, ...(end ? { end } : {}) };
  }
  const k = text.match(LEAD_KO);
  if (!k) return null;
  let h = Number(k[2]);
  const min = k[4] ? 30 : k[3] ? Number(k[3]) : 0;
  // "오후 5시 반"까지만 친 상태: '반'이 30분인지 이름의 첫 글자인지 아직 모른다
  if (!k[3] && !k[4] && k[5] === '반') return null;
  if (!k[1]) {
    if (h < 13) return null;
  } else if (AM.has(k[1])) {
    if (h > 12) return null;
    if (h === 12) h = 0;
  } else {
    if (h > 12) return null;
    // 낮·오후 12시는 정오, 밤 12시는 자정
    if (h === 12) h = k[1] === '밤' ? 0 : 12;
    else h += 12;
  }
  const time = hhmm(h, min);
  return time ? { title: k[5], time } : null;
}

const BOOKED = /\s*[([（]?\s*예약\s*(완료|됨|했음|함)\s*[)\]）]?\s*$/;

/** 이름 끝의 "(예약완료)"를 떼고 예약 완료로 표시한다 */
export function trailTag(title: string): { title: string; tag?: ItemTag } {
  if (!BOOKED.test(title)) return { title };
  const t = title.replace(BOOKED, '').trim();
  return t ? { title: t, tag: 'booked' } : { title };
}
