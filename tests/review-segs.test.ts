// 여행기 쓰기 조각: 본문 ↔ [글, 사진, 글 …] 왕복, 쓰는 자리에 사진 끼우기·빼기, 올리는 중인 사진
import { describe, expect, it } from 'vitest';
import { parseBody } from '../src/lib/review-export';
import { exitWords, fromSegs, insertAt, removeAt, segRuns, settle, toSegs, toText, toWords, type Seg } from '../src/lib/review-segs';

const shape = (s: Seg[]) => s.map((x) => (x.t === 'text' ? `T:${x.v}` : x.t === 'photo' ? `P:${x.id}` : x.t === 'h' ? `H:${x.v}` : x.t === 'q' ? `Q:${x.v}` : x.t === 'hr' ? 'R' : 'U'));
const photo = (id: string): Seg => ({ k: `p-${id}`, t: 'photo', id, line: `[[사진:${id} 센소지]]` });

describe('본문 ↔ 조각', () => {
  it('글과 사진이 번갈아 오고, 붙은 사진 사이에도 빈 글 조각이 있다', () => {
    const body = '첫날은 비가 왔다.\n우산을 샀다.\n\n[[사진:a1 시부야]]\n[[사진:b2]]\n\n## 둘째 날\n맑았다.';
    expect(shape(toSegs(body))).toEqual(['T:첫날은 비가 왔다.\n우산을 샀다.', 'P:a1', 'T:', 'P:b2', 'T:', 'H:둘째 날', 'T:맑았다.']);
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

describe('소제목 · 인용 · 구분선', () => {
  it('본문의 "## "·"# " 줄은 소제목, 이어지는 "> " 줄은 인용 한 덩이, "---"는 구분선 (저장은 "## "로 맞춘다)', () => {
    const body = '# 12월 6일\n첫날.\n\n> 여행은\n> 사람이다\n\n---\n\n#해시태그는 글\n>_< 도 글';
    expect(shape(toSegs(body))).toEqual(['T:', 'H:12월 6일', 'T:첫날.', 'Q:여행은\n사람이다', 'T:', 'R', 'T:#해시태그는 글\n>_< 도 글']);
    const back = fromSegs(toSegs(body));
    expect(back).toBe('## 12월 6일\n\n첫날.\n\n> 여행은\n> 사람이다\n\n---\n\n#해시태그는 글\n>_< 도 글');
    expect(parseBody(back)).toEqual(parseBody(body));
  });
  it('쓰던 줄을 소제목으로, 한 번 더 누르면 원래 글로 (앞뒤 글은 그대로)', () => {
    const segs = toSegs('가 줄\n나 줄\n다 줄');
    const r = toWords(segs, { i: 0, pos: 6 }, 'h');
    expect(shape(r.segs)).toEqual(['T:가 줄', 'H:나 줄', 'T:다 줄']);
    expect(r.caret).toEqual({ i: 1, pos: 2 });
    const back = toText(r.segs, r.segs[1].k, 2);
    expect(fromSegs(back.segs)).toBe('가 줄\n\n나 줄\n\n다 줄');
    expect(back.caret).toEqual({ i: 0, pos: '가 줄\n\n'.length + 2 });
  });
  it('인용은 쓰던 문단 통째로, 빈 줄에서는 빈 인용 하나', () => {
    const segs = toSegs('앞 문단\n\n인용할 첫 줄\n둘째 줄\n\n뒤 문단');
    const r = toWords(segs, { i: 0, pos: 8 }, 'q');
    expect(shape(r.segs)).toEqual(['T:앞 문단', 'Q:인용할 첫 줄\n둘째 줄', 'T:뒤 문단']);
    const e = toWords([{ k: 't', t: 'text', v: '맑았다.\n' }], { i: 0, pos: 5 }, 'q');
    expect(shape(e.segs)).toEqual(['T:맑았다.', 'Q:', 'T:']);
  });
  it('소제목에서 빠져나오면 아래 글 앞에 새 문단 자리 (안 쓰면 저장에 흔적 없음)', () => {
    const segs = toSegs('## 둘째 날\n맑았다.');
    const r = exitWords(segs, segs[1].k);
    expect(shape(r.segs)).toEqual(['T:', 'H:둘째 날', 'T:\n\n맑았다.']);
    expect(r.caret).toEqual({ i: 2, pos: 0 });
    expect(fromSegs(r.segs)).toBe('## 둘째 날\n\n맑았다.');
  });
  it('구분선도 사진처럼 쓰는 자리에 끼우고 뺀다', () => {
    const segs = toSegs('가\n나');
    const r = insertAt(segs, { i: 0, pos: 1 }, [{ k: 'r1', t: 'hr' }]);
    expect(fromSegs(r.segs)).toBe('가\n\n---\n\n나');
    expect(fromSegs(removeAt(r.segs, 'r1').segs)).toBe('가\n\n나');
  });
  it('비어 있는 소제목·인용은 저장하지 않는다', () => {
    expect(fromSegs([{ k: 'a', t: 'text', v: '가' }, { k: 'b', t: 'h', v: '  ' }, { k: 'c', t: 'text', v: '' }, { k: 'd', t: 'q', v: '' }, { k: 'e', t: 'text', v: '나' }])).toBe('가\n\n나');
  });
});

describe('쓰는 화면의 한 줄 슬라이드', () => {
  const shape = (segs: Seg[]) => segRuns(segs).map((x) => (x.t === 'run' ? `묶음:${x.list.map(({ s }) => (s.t === 'photo' ? s.id : '올리는 중')).join(',')}` : x.s.t));
  it('사이 글이 빈 사진은 묶고, 글이 있으면 따로', () => {
    expect(shape(toSegs('가\n\n[[사진:a]]\n\n[[사진:b]]\n\n나\n\n[[사진:c]]'))).toEqual(['text', '묶음:a,b', 'text', 'photo', 'text']);
  });
  it('한꺼번에 끼운 사진(올리는 중 포함)은 끼우자마자 한 묶음', () => {
    const segs = toSegs('첫날.');
    const { segs: next } = insertAt(segs, { i: 0, pos: 3 }, [
      { k: 'p1', t: 'pending' },
      { k: 'p2', t: 'pending' },
      { k: 'p3', t: 'photo', id: 'c', line: '[[사진:c]]' },
    ]);
    expect(shape(next)).toEqual(['text', '묶음:올리는 중,올리는 중,c', 'text']);
  });
  it('묶음이 읽는 글과 같다: 저장하면 사진 줄이 붙는다', () => {
    const segs = toSegs('가\n\n[[사진:a]]\n\n[[사진:b]]');
    expect(fromSegs(segs)).toBe('가\n\n[[사진:a]]\n\n[[사진:b]]');
  });
});
