// 여행기 쓰기 조각: 본문 ↔ [글, 사진, 글 …] 왕복, 쓰는 자리에 사진 끼우기·빼기, 올리는 중인 사진
import { describe, expect, it } from 'vitest';
import { parseBody } from '../src/lib/review-export';
import { fromSegs, insertAt, removeAt, settle, toSegs, type Seg } from '../src/lib/review-segs';

const shape = (s: Seg[]) => s.map((x) => (x.t === 'text' ? `T:${x.v}` : x.t === 'photo' ? `P:${x.id}` : 'U'));
const photo = (id: string): Seg => ({ k: `p-${id}`, t: 'photo', id, line: `[[사진:${id} 센소지]]` });

describe('본문 ↔ 조각', () => {
  it('글과 사진이 번갈아 오고, 붙은 사진 사이에도 빈 글 조각이 있다', () => {
    const body = '첫날은 비가 왔다.\n우산을 샀다.\n\n[[사진:a1 시부야]]\n[[사진:b2]]\n\n## 둘째 날\n맑았다.';
    expect(shape(toSegs(body))).toEqual(['T:첫날은 비가 왔다.\n우산을 샀다.', 'P:a1', 'T:', 'P:b2', 'T:## 둘째 날\n맑았다.']);
  });
  it('다시 본문으로 바꿔도 읽는 글은 같다 (사진 이름도 남는다)', () => {
    const body = '가\n\n[[사진:a1 시부야]]\n\n나\n\n다\n[[사진:b2]]';
    const back = fromSegs(toSegs(body));
    expect(parseBody(back)).toEqual(parseBody(body));
    expect(back).toContain('[[사진:a1 시부야]]');
  });
  it('빈 본문은 빈 글 조각 하나', () => {
    expect(shape(toSegs(''))).toEqual(['T:']);
    expect(fromSegs(toSegs(''))).toBe('');
  });
  it('사진처럼 보여도 한 줄을 다 차지하지 않으면 글이다', () => {
    expect(shape(toSegs('여기 [[사진:a1]] 있다'))).toEqual(['T:여기 [[사진:a1]] 있다']);
  });
});

describe('사진 끼우기', () => {
  it('쓰는 자리에서 글이 둘로 나뉘고, 쓰는 자리는 사진 뒤로 간다', () => {
    const s = toSegs('첫날은 비가 왔다.\n우산을 샀다.');
    const { segs, caret } = insertAt(s, { i: 0, pos: '첫날은 비가 왔다.\n'.length }, [photo('a1')]);
    expect(shape(segs)).toEqual(['T:첫날은 비가 왔다.', 'P:a1', 'T:우산을 샀다.']);
    expect(caret).toEqual({ i: 2, pos: 0 });
    expect(fromSegs(segs)).toBe('첫날은 비가 왔다.\n\n[[사진:a1 센소지]]\n\n우산을 샀다.');
  });
  it('여러 장은 고른 차례대로, 사이에 빈 글 조각', () => {
    const { segs } = insertAt(toSegs('가'), { i: 0, pos: 1 }, [photo('a'), photo('b')]);
    expect(shape(segs)).toEqual(['T:가', 'P:a', 'T:', 'P:b', 'T:']);
  });
  it('쓰는 자리를 모르면 맨 끝에', () => {
    const { segs } = insertAt(toSegs('가\n\n[[사진:x]]\n\n나'), null, [photo('a')]);
    expect(shape(segs)).toEqual(['T:가', 'P:x', 'T:나', 'P:a', 'T:']);
  });
  it('이어서 끼우면 앞 사진 바로 뒤에 (고른 차례가 글의 차례)', () => {
    let r = insertAt(toSegs('가\n나'), { i: 0, pos: 1 }, [photo('a')]);
    r = insertAt(r.segs, r.caret, [photo('b')]);
    expect(shape(r.segs)).toEqual(['T:가', 'P:a', 'T:', 'P:b', 'T:나']);
  });
});

describe('사진 빼기 · 올리는 중', () => {
  it('빼면 앞뒤 글이 한 문단 띄워 이어진다', () => {
    const s = toSegs('가\n\n[[사진:a1]]\n\n나');
    const { segs, caret } = removeAt(s, s[1].k);
    expect(shape(segs)).toEqual(['T:가\n\n나']);
    expect(caret).toEqual({ i: 0, pos: 3 });
  });
  it('올리는 중인 사진은 본문에 들어가지 않고, 다 올라가면 사진이 되며, 실패하면 빠진다', () => {
    const up: Seg = { k: 'u1', t: 'pending' };
    const { segs } = insertAt(toSegs('가\n나'), { i: 0, pos: 1 }, [up]);
    expect(fromSegs(segs)).toBe('가\n\n나');
    expect(fromSegs(settle(segs, 'u1', { id: 'z9', line: '[[사진:z9]]' }))).toBe('가\n\n[[사진:z9]]\n\n나');
    expect(shape(settle(segs, 'u1', null))).toEqual(['T:가\n\n나']);
  });
});
