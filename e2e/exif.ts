// 테스트용: JPEG에 사진 정보(찍은 시각·시차·GPS)를 넣는다 (바이너리 파일을 저장소에 두지 않게)
const ascii = (s: string) => Buffer.from(s + '\0', 'ascii');

export function withExif(jpeg: Buffer, { date, offset, lat, lng }: { date: string; offset: string; lat: number; lng: number }) {
  const t = Buffer.alloc(198);
  let p = 0;
  const u16 = (v: number) => (t.writeUInt16LE(v, p), (p += 2));
  const u32 = (v: number) => (t.writeUInt32LE(v, p), (p += 4));
  const entry = (tag: number, type: number, count: number, value: number | Buffer) => {
    u16(tag);
    u16(type);
    u32(count);
    if (typeof value === 'number') u32(value);
    else (value.copy(t, p), (p += 4));
  };
  t.write('II', 0, 'ascii');
  p = 2;
  u16(42);
  u32(8);
  // IFD0: Exif · GPS 위치
  u16(2);
  entry(0x8769, 4, 1, 38);
  entry(0x8825, 4, 1, 96);
  u32(0);
  // Exif: 찍은 시각 · 시차
  u16(2);
  entry(0x9003, 2, 20, 68);
  entry(0x9011, 2, 7, 88);
  u32(0);
  ascii(date).copy(t, 68);
  ascii(offset).copy(t, 88);
  // GPS
  p = 96;
  u16(4);
  entry(1, 2, 2, Buffer.from(lat >= 0 ? 'N\0\0\0' : 'S\0\0\0', 'ascii'));
  entry(2, 5, 3, 150);
  entry(3, 2, 2, Buffer.from(lng >= 0 ? 'E\0\0\0' : 'W\0\0\0', 'ascii'));
  entry(4, 5, 3, 174);
  u32(0);
  const dms = (v: number, at: number) => {
    const a = Math.abs(v);
    const d = Math.floor(a);
    const m = Math.floor((a - d) * 60);
    const s = Math.round(((a - d) * 60 - m) * 60 * 100);
    [d, 1, m, 1, s, 100].forEach((n, i) => t.writeUInt32LE(n, at + i * 4));
  };
  dms(lat, 150);
  dms(lng, 174);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), t]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}
