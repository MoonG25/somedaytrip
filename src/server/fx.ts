// 홈 환율 전광판: 여행 많이 가는 나라 통화의 원화 값.
// 출처는 ExchangeRate-API 무료판(키 없음, 하루 한 번 갱신, 출처 표시 필요, 너무 자주 부르면 20분 막힘).
// 서버가 한 시간에 한 번만 받아 두고(Next 데이터 캐시) 모든 방문자에게 같은 값을 보여 준다.
// 확인한 곳: https://www.exchangerate-api.com/docs/free (2026-12-02)
import 'server-only';

export interface FxRow {
  code: string;
  ko: string;
  /** 몇 단위당 원 (엔·동은 100) */
  unit: number;
  /** 원 */
  rate: number;
}
export interface Fx {
  /** 출처가 값을 갱신한 시각 (ISO) */
  at: string;
  rows: FxRow[];
}

const LIST: [string, string, number][] = [
  ['USD', '미국 달러', 1],
  ['JPY', '일본 엔', 100],
  ['EUR', '유로', 1],
  ['CNY', '중국 위안', 1],
  ['TWD', '대만 달러', 1],
  ['HKD', '홍콩 달러', 1],
  ['THB', '태국 바트', 1],
  ['VND', '베트남 동', 100],
  ['PHP', '필리핀 페소', 1],
  ['SGD', '싱가포르 달러', 1],
  ['GBP', '영국 파운드', 1],
  ['AUD', '호주 달러', 1],
];

export async function getFx(): Promise<Fx | null> {
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/KRW', { next: { revalidate: 3600 }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const d = (await r.json()) as { result?: string; time_last_update_unix?: number; rates?: Record<string, number> };
    if (d.result !== 'success' || !d.rates) return null;
    const rows = LIST.flatMap(([code, ko, unit]) => {
      const per = d.rates![code];
      return per > 0 ? [{ code, ko, unit, rate: Math.round((unit / per) * 100) / 100 }] : [];
    });
    if (!rows.length) return null;
    return { at: new Date((d.time_last_update_unix || 0) * 1000).toISOString(), rows };
  } catch {
    return null;
  }
}
