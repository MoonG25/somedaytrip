// 여행기 내보내기: 본문 읽기 · 사진 번호 · 글자/HTML/마크다운 · ZIP (unzip으로 실제로 풀어 본다)
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32, groupPhotos, makeZip, parseBody, photosInOrder, runAr, toHtmlFragment, toMarkdown, toPlainText } from '../src/lib/review-export';

const body = `첫날은 비가 왔다.
우산을 샀다.

[[사진:a1]]

## 둘째 날
<b>센소지</b>에 갔다.
[[사진:b2 센소지 앞]]
[[사진:a1]]
[[사진:zz]]`;
const photos = [
  { id: 'a1', src: 'https://x/a.webp', caption: '비 오는 시부야', place: '시부야' },
  { id: 'b2', src: 'https://x/b.jpg', caption: '', place: '' },
];

describe('여행기 본문', () => {
  it('문단·소제목·사진 줄로 나눈다 (줄바꿈은 문단 안에 남는다)', () => {
    expect(parseBody(body)).toEqual([
      { t: 'p', text: '첫날은 비가 왔다.\n우산을 샀다.' },
      { t: 'photo', id: 'a1' },
      { t: 'h', text: '둘째 날' },
      { t: 'p', text: '<b>센소지</b>에 갔다.' },
      { t: 'photo', id: 'b2' },
      { t: 'photo', id: 'a1' },
      { t: 'photo', id: 'zz' },
    ]);
  });
  it('사진 줄 이름(id 뒤)은 쓰는 사람용이라 읽을 때 id만 본다', async () => {
    const { photoLine } = await import('../src/lib/review-export');
    expect(photoLine('x1', '센소지 [본당]')).toBe('[[사진:x1 센소지 본당]]');
    expect(photoLine('x1')).toBe('[[사진:x1]]');
    expect(parseBody(photoLine('x1', '12. 5. 10:00'))).toEqual([{ t: 'photo', id: 'x1' }]);
  });
  it('사진 번호는 나온 차례대로, 같은 사진은 한 번호, 사진첩에 없는 것은 뺀다', () => {
    const { list, numberOf } = photosInOrder(parseBody(body), photos);
    expect(list.map((p) => [p.id, p.n])).toEqual([
      ['a1', 1],
      ['b2', 2],
    ]);
    expect(numberOf({ id: 'zz' })).toBe(0);
  });
});

describe('내보내기', () => {
  const doc = { title: '도쿄 <3박>', byline: '민지 · 2026.12.06', blocks: parseBody(body), photos };
  it('글자: 사진 자리는 [사진 01]', () => {
    const t = toPlainText(doc);
    expect(t).toContain('[사진 01]');
    expect(t).toContain('[사진 02]');
    expect(t).toContain('■ 둘째 날');
    expect(t).not.toContain('[[사진:');
  });
  it('HTML: 글자는 이스케이프, 사진은 주어진 주소와 설명', () => {
    const h = toHtmlFragment(doc, (p) => p.src);
    expect(h).toContain('<h1>도쿄 &lt;3박&gt;</h1>');
    expect(h).toContain('&lt;b&gt;센소지&lt;/b&gt;');
    expect(h).toContain('첫날은 비가 왔다.<br>우산을 샀다.');
    expect(h).toContain('<img src="https://x/a.webp" alt="비 오는 시부야 · 시부야">');
    expect(h).toContain('<figcaption>비 오는 시부야 · 시부야</figcaption>');
    expect(h.match(/<img /g)).toHaveLength(3); // a1이 두 번 나온다
  });
  it('서식째 복사용 HTML(주소 없음): 사진 자리에 [사진 01]과 설명, 그림은 넣지 않는다', () => {
    const h = toHtmlFragment(doc);
    expect(h).toContain('<p><b>[사진 01]</b> 비 오는 시부야 · 시부야</p>');
    expect(h).toContain('<p><b>[사진 02]</b></p>');
    expect(h).not.toContain('<img');
  });
  it('ZIP 사진 파일 이름은 영문·숫자 (네이버가 권한다)', async () => {
    const { photoFileName } = await import('../src/lib/review-export');
    expect(photoFileName(3)).toBe('photo-03.jpg');
  });
  it('마크다운: 사진은 ![설명](주소)', () => {
    const m = toMarkdown(doc, (p) => `사진-0${p.n}.jpg`);
    expect(m.startsWith('# 도쿄 <3박>')).toBe(true);
    expect(m).toContain('![비 오는 시부야 · 시부야](사진-01.jpg)');
    expect(m).toContain('![사진 02](사진-02.jpg)');
  });
});

describe('ZIP', () => {
  it('CRC32가 표준값과 같다', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('한글 이름 파일이 그대로 풀린다', () => {
    const files = [
      { name: '여행기.txt', data: new TextEncoder().encode('안녕 도쿄\n') },
      { name: '사진-01.jpg', data: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) },
    ];
    const dir = mkdtempSync(path.join(tmpdir(), 'zip-'));
    const zip = path.join(dir, 'a.zip');
    writeFileSync(zip, makeZip(files));
    // 파이썬 zipfile로 푼다 (UTF-8 이름 표시를 읽는다. macOS의 오래된 unzip 명령은 이 표시를 무시해 한글이 깨지지만, Finder·Windows 탐색기는 읽는다)
    const py = 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("|".join(i.filename for i in z.infolist())); z.extractall(sys.argv[2])';
    expect(execFileSync('python3', ['-I', '-c', py, zip, path.join(dir, 'out')]).toString().trim()).toBe('여행기.txt|사진-01.jpg');
    expect(readFileSync(path.join(dir, 'out', '여행기.txt'), 'utf8')).toBe('안녕 도쿄\n');
    expect([...readFileSync(path.join(dir, 'out', '사진-01.jpg'))]).toEqual([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  });
});

describe('인용 · 구분선 · # 소제목', () => {
  const b2 = '# 12월 6일\n첫날.\n\n> 여행은\n> 사람이다\n\n---\n\n끝.';
  it('읽기: 이어지는 인용 줄은 한 덩이, "---"는 구분선, "# "도 소제목', () => {
    expect(parseBody(b2)).toEqual([{ t: 'h', text: '12월 6일' }, { t: 'p', text: '첫날.' }, { t: 'q', text: '여행은\n사람이다' }, { t: 'hr' }, { t: 'p', text: '끝.' }]);
  });
  it('내보내기: 글자는 “ ”·* * *, HTML은 blockquote·hr, 마크다운은 > ·---', () => {
    const d = { title: '도쿄', blocks: parseBody(b2), photos: [] };
    expect(toPlainText(d)).toBe('도쿄\n\n■ 12월 6일\n\n첫날.\n\n“여행은\n사람이다”\n\n* * *\n\n끝.\n');
    expect(toHtmlFragment(d)).toContain('<blockquote><p>여행은<br>사람이다</p></blockquote>\n<hr>');
    expect(toMarkdown(d, () => '')).toContain('> 여행은  \n> 사람이다  \n\n---\n\n끝.');
  });
});

describe('한꺼번에 넣은 사진은 한 줄 슬라이드로 묶는다', () => {
  const shape = (body: string, keep?: (id: string) => boolean) =>
    groupPhotos(parseBody(body), keep && ((b) => keep(b.id))).map((x) => (x.t === 'run' ? `묶음:${x.photos.map((p) => p.id).join(',')}` : x.t === 'photo' ? `사진:${x.id}` : x.t));
  it('글 없이 붙은 사진 둘 이상은 한 묶음, 한 장은 그대로', () => {
    expect(shape('가\n\n[[사진:a]]\n\n[[사진:b 센소지]]\n\n나\n\n[[사진:c]]')).toEqual(['p', '묶음:a,b', 'p', '사진:c']);
  });
  it('소제목·구분선·인용이 끼면 따로', () => {
    expect(shape('[[사진:a]]\n## 둘째 날\n[[사진:b]]\n---\n[[사진:c]]\n> 좋았다\n[[사진:d]]')).toEqual(['사진:a', 'h', '사진:b', 'hr', '사진:c', 'q', '사진:d']);
  });
  it('사진첩에서 지운 사진은 빼고 묶는다', () => {
    expect(shape('[[사진:a]]\n\n[[사진:b]]\n\n[[사진:c]]', (id) => id !== 'b')).toEqual(['묶음:a,c']);
    expect(shape('[[사진:a]]\n\n[[사진:b]]', (id) => id !== 'b')).toEqual(['사진:a']);
  });
  it('틀 비율은 가장 세로로 긴 사진에 맞추고 0.8 ~ 1.78 사이', () => {
    expect(runAr([1.5, 0.75, 1.78])).toBe(0.8);
    expect(runAr([1.5, 1.2])).toBe(1.2);
    expect(runAr([3, 2.5])).toBe(1.78);
    expect(runAr([undefined, 1.6])).toBe(1.5);
  });
});
