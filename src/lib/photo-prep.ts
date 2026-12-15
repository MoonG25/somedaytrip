// 사진 올리기 전 준비 (브라우저): 사진 정보(찍은 시각·위치)를 읽고, 크기를 줄인다.
// 줄인 사진에는 사진 정보가 남지 않는다 (위치는 따로 보내서 사진첩에만 쓴다).

export interface Prepared {
  full: Blob;
  thumb: Blob;
  w: number;
  h: number;
  takenAt: number | null;
  lat: number | null;
  lng: number | null;
}

async function readMeta(file: File) {
  try {
    const exifr = (await import('exifr')).default;
    const m = await exifr.parse(file, { tiff: true, exif: true, gps: true, pick: ['DateTimeOriginal', 'CreateDate', 'OffsetTimeOriginal', 'latitude', 'longitude'] });
    if (!m) return { takenAt: null, lat: null, lng: null };
    let takenAt: number | null = null;
    const d = m.DateTimeOriginal || m.CreateDate;
    if (d instanceof Date && !isNaN(+d)) {
      takenAt = +d;
      // 찍은 곳의 시차가 적혀 있으면 정확한 시각으로 (없으면 휴대폰 시계 그대로)
      const off = typeof m.OffsetTimeOriginal === 'string' && m.OffsetTimeOriginal.match(/^([+-])(\d{2}):(\d{2})$/);
      if (off) {
        const wall = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
        takenAt = wall - (off[1] === '-' ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) * 60_000;
      }
    }
    const ok = (v: unknown, lim: number) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim && v !== 0;
    return { takenAt, lat: ok(m.latitude, 90) ? (m.latitude as number) : null, lng: ok(m.longitude, 180) ? (m.longitude as number) : null };
  } catch {
    return { takenAt: null, lat: null, lng: null };
  }
}

async function load(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(/hei[cf]/i.test(file.type || file.name) ? 'HEIC 사진은 이 브라우저에서 열 수 없어요. 휴대폰에서 올리거나 JPG로 바꿔 주세요' : '사진을 열 수 없어요');
  }
  URL.revokeObjectURL(url);
  return img;
}

export function encode(canvas: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((res, rej) =>
    canvas.toBlob(
      (b) => {
        // 사파리 등 webp로 못 만들면 jpg로
        if (b && b.type === 'image/webp') return res(b);
        canvas.toBlob((j) => (j ? res(j) : rej(new Error('사진을 줄이지 못했어요'))), 'image/jpeg', q);
      },
      'image/webp',
      q
    )
  );
}

function draw(img: HTMLImageElement, max: number) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * s));
  c.height = Math.max(1, Math.round(img.naturalHeight * s));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** 그린 판(다듬은 사진 등)을 긴 변 max 안으로 줄인 새 판 */
export function fit(src: HTMLCanvasElement, max: number) {
  const s = Math.min(1, max / Math.max(src.width, src.height));
  if (s === 1) return src;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(src.width * s));
  c.height = Math.max(1, Math.round(src.height * s));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export async function preparePhoto(file: File): Promise<Prepared> {
  const [meta, img] = await Promise.all([readMeta(file), load(file)]);
  const big = draw(img, 1600);
  const [full, thumb] = await Promise.all([encode(big, 0.82), encode(draw(img, 480), 0.78)]);
  // 사진 정보에 시각이 없으면 파일 시각 (카톡으로 받은 사진 등은 이것도 받은 시각이라 참고만)
  return { full, thumb, w: big.width, h: big.height, ...meta, takenAt: meta.takenAt ?? (file.lastModified || null) };
}
