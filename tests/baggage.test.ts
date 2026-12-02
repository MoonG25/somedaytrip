// 짐 싸기 판정: 대표 물건이 규정대로 나오는지 · 데이터가 빠짐없는지
import { describe, expect, it } from 'vitest';
import { ITEMS, ITEM_GROUPS, judge } from '../src/lib/baggage';

describe('짐 싸기 판정', () => {
  it('보조배터리는 기내만 (위탁 금지, 기내로 옮기라고 알려 준다)', () => {
    expect(judge('powerbank', 'checked')).toMatchObject({ verdict: 'no', move: '기내 가방에 넣으세요' });
    expect(judge('powerbank', 'carry').verdict).toBe('cond');
  });
  it('위스키는 위탁으로 (기내는 100ml 넘으면 금지)', () => {
    expect(judge('whisky', 'carry')).toMatchObject({ verdict: 'no', move: '캐리어에 넣으세요' });
    expect(judge('whisky', 'checked').verdict).toBe('cond');
    expect(judge('whisky', 'checked').note).toContain('5L');
  });
  it('맥미니는 기내가 괜찮고 위탁은 조건', () => {
    expect(judge('macmini', 'carry').verdict).toBe('ok');
    expect(judge('macmini', 'checked').verdict).toBe('cond');
  });
  it('고기는 어느 가방이든 한국 반입 금지', () => {
    expect(judge('meat', 'carry')).toMatchObject({ verdict: 'no', move: '두 가방 모두 안 돼요. 가져가지 마세요' });
    expect(judge('meat', 'checked').note).toContain('한국에 들여올 수 없어요');
  });
  it('화장품: 향수·스프레이는 캐리어도 용기 0.5L·합쳐 2L, 스틱 립스틱은 액체가 아니다', () => {
    expect(judge('perfume', 'carry').verdict).toBe('cond');
    expect(judge('perfume', 'checked')).toMatchObject({ verdict: 'cond' });
    expect(judge('perfume', 'checked').note).toContain('0.5L');
    expect(judge('hairspray', 'checked').note).toContain('캡');
    expect(judge('lipstick', 'carry').verdict).toBe('ok');
    expect(ITEMS.lipstick.liquid).toBeUndefined();
    expect(ITEMS.skin.liquid && ITEMS.toothpaste.liquid && ITEMS.sunscreen.liquid).toBe(true);
  });
  it('헤드폰은 기내 괜찮고, 캐리어는 전원을 끄면', () => {
    expect(judge('headphones', 'carry').verdict).toBe('ok');
    expect(judge('headphones', 'checked')).toMatchObject({ verdict: 'cond' });
    expect(judge('headphones', 'checked').note).toContain('전원');
  });
  it('생수는 보안검색 전에 산 큰 병이면 캐리어로', () => {
    expect(judge('water', 'carry')).toMatchObject({ verdict: 'no', move: '캐리어에 넣으세요' });
  });
  it('모든 물건에 출처가 있고, 묶음에 한 번씩만 들어 있다', () => {
    const grouped = ITEM_GROUPS.flatMap((g) => g.items);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.sort()).toEqual(Object.keys(ITEMS).sort());
    for (const id of grouped) {
      for (const bag of ['carry', 'checked'] as const) {
        const r = judge(id, bag);
        expect(r.sources.length, id).toBeGreaterThan(0);
        expect(r.note.length, id).toBeGreaterThan(3);
        for (const s of r.sources) expect(s.url, id).toMatch(/^https:\/\//);
      }
    }
  });
});
