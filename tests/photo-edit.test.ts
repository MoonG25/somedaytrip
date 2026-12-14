// 여행기 사진 편집: 사진 줄에 적기·읽기, 돌리기·자르기 틀, 색 계산(CSS filter와 같은 식), 내보내기 번호
import { describe, expect, it } from 'vitest';
import { NO_EDIT, applyOps, colorOps, cssFilter, decodeEdit, dragCrop, encodeEdit, outSize, rotateRight, centeredCrop, type PhotoEdit } from '../src/lib/photo-edit';
import { parseBody, parsePhotoLine, photoLine, photosInOrder, toPlainText } from '../src/lib/review-export';

const E = (x: Partial<PhotoEdit>): PhotoEdit => ({ ...NO_EDIT, ...x });

describe('사진 줄에 편집값', () => {
  it('적고 다시 읽으면 같다 · 이름도 남는다', () => {
    const e = E({ rot: 90, crop: [0.1, 0.05, 0.8, 0.6], f: 'film', b: 1.1, k: 0.95, s: 1.2 });
    const line = photoLine('a1', '센소지 앞', e);
    expect(line).toBe('[[사진:a1 센소지 앞 |r=90;c=0.1,0.05,0.8,0.6;f=film;b=1.1;k=0.95;s=1.2]]');
    expect(parsePhotoLine(line)).toEqual({ id: 'a1', label: '센소지 앞', edit: e });
    expect(parseBody(`가\n\n${line}`)).toEqual([{ t: 'p', text: '가' }, { t: 'photo', id: 'a1', edit: e }]);
  });
  it('편집하지 않으면 예전 줄 그대로 · 이름 없이 편집만 있어도 읽힌다', () => {
    expect(photoLine('a1', '시부야', null)).toBe('[[사진:a1 시부야]]');
    expect(photoLine('a1', '시부야', NO_EDIT)).toBe('[[사진:a1 시부야]]');
    expect(parsePhotoLine('[[사진:a1 |f=mono]]')).toEqual({ id: 'a1', label: '', edit: E({ f: 'mono' }) });
  });
  it('이름에 |가 있는 옛 줄, 틀린 값은 버리고 읽는다', () => {
    expect(parsePhotoLine('[[사진:a1 A|B 카페]]')).toEqual({ id: 'a1', label: 'A|B 카페', edit: null });
    expect(decodeEdit('r=45;f=sparkle;b=9;c=1,2')).toEqual(E({ b: 1.4 }));
    expect(decodeEdit('x=1')).toBeNull();
    // 이름의 |는 새로 적을 때 뺀다
    expect(photoLine('a1', 'A|B')).toBe('[[사진:a1 A B]]');
  });
});

describe('돌리기 · 자르기', () => {
  it('돌린 크기와 자른 크기', () => {
    expect(outSize(1600, 1200, E({ rot: 90 }))).toEqual({ w: 1200, h: 1600 });
    expect(outSize(1600, 1200, E({ crop: [0, 0, 0.5, 0.5] }))).toEqual({ w: 800, h: 600 });
  });
  it('오른쪽으로 돌리면 틀도 같은 부분을 따라 돈다 (네 번 돌리면 제자리)', () => {
    const e = E({ crop: [0.1, 0.2, 0.3, 0.4] });
    const r1 = rotateRight(e);
    expect(r1.rot).toBe(90);
    expect(r1.crop).toEqual([0.4, 0.1, 0.4, 0.3]);
    expect(rotateRight(rotateRight(rotateRight(r1)))).toEqual(e);
  });
  it('비율 틀은 가운데 가장 크게 (1600×1200에 1:1 → 가운데 정사각형)', () => {
    expect(centeredCrop(1600, 1200, 0, 1)).toEqual([0.125, 0, 0.75, 1]);
    expect(centeredCrop(1600, 1200, 0, 4 / 3)).toBeNull();
  });
  it('끌기: 옮기면 사진 밖으로 못 나가고, 모서리는 맞은편을 붙든다', () => {
    expect(dragCrop([0.2, 0.2, 0.5, 0.5], 'move', 0.6, -0.5, null)).toEqual([0.5, 0, 0.5, 0.5]);
    expect(dragCrop([0.2, 0.2, 0.5, 0.5], 'se', -0.1, 0.1, null)).toEqual([0.2, 0.2, 0.4, 0.6]);
    expect(dragCrop([0.2, 0.2, 0.5, 0.5], 'nw', -0.5, -0.5, null)).toEqual([0, 0, 0.7, 0.7]);
    // 너무 작게는 안 된다
    expect(dragCrop([0.2, 0.2, 0.5, 0.5], 'se', -0.9, -0.9, null)).toEqual([0.2, 0.2, 0.05, 0.05]);
  });
  it('끌기: 비율을 지키고, 사진 끝에 닿으면 두 변이 같이 멈춘다', () => {
    const c = dragCrop([0.25, 0.25, 0.5, 0.5], 'se', 0.1, 0, 1)!;
    expect(c[2]).toBeCloseTo(0.6, 3);
    expect(c[3]).toBeCloseTo(0.6, 3);
    const d = dragCrop([0.25, 0.25, 0.5, 0.5], 'se', 0.5, 0, 1)!;
    expect(d).toEqual([0.25, 0.25, 0.75, 0.75]);
  });
});

describe('색', () => {
  it('필터 다음에 손잡이 보정, CSS filter 글', () => {
    expect(cssFilter(E({ f: 'mono', b: 1.2 }))).toBe('grayscale(1) contrast(1.1) brightness(1.2)');
    expect(cssFilter(NO_EDIT)).toBe('');
  });
  it('픽셀 계산이 CSS 정의와 같다: 흑백은 회색, 밝기 1.5는 1.5배, 대비는 가운데를 붙든다', () => {
    const px = new Uint8ClampedArray([200, 100, 50, 255]);
    applyOps(px, colorOps(E({ f: 'mono' })));
    expect(px[0]).toBe(px[1]);
    expect(px[1]).toBe(px[2]);
    const p2 = new Uint8ClampedArray([100, 100, 100, 255]);
    applyOps(p2, colorOps(E({ b: 1.4 })));
    expect([...p2]).toEqual([140, 140, 140, 255]);
    const p3 = new Uint8ClampedArray([128, 64, 192, 255]);
    applyOps(p3, colorOps(E({ k: 0.6 })));
    expect([...p3]).toEqual([128, 89, 166, 255]);
  });
});

describe('내보내기 번호', () => {
  it('같은 사진을 다르게 다듬어 두 번 넣으면 사진 파일도 둘', () => {
    const body = ['[[사진:a1]]', '[[사진:a1 |f=mono]]', '[[사진:a1]]'].join('\n\n');
    const photos = [{ id: 'a1', src: 'x' }];
    const { list } = photosInOrder(parseBody(body), photos);
    expect(list.map((p) => [p.n, p.edit?.f ?? ''])).toEqual([
      [1, ''],
      [2, 'mono'],
    ]);
    expect(toPlainText({ title: 't', blocks: parseBody(body), photos })).toBe('t\n\n[사진 01]\n\n[사진 02]\n\n[사진 01]\n');
  });
});
