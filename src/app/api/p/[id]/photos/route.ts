// 사진 올리기·목록. 회원만 보고 올린다 (링크만 가진 비회원에게는 사진첩을 보여 주지 않는다). 지우기는 올린 사람과 기장만.
// 브라우저가 먼저 줄여서(큰 사진 1600px · 작은 사진 480px, 사진 정보는 떼고) 보내고, 찍은 시각·위치는 따로 받는다.
import { NextResponse } from 'next/server';
import { repo } from '@/server';
import { authorIds, currentUser } from '@/server/auth';
import { allow, clientIp } from '@/server/limit';
import { uid } from '@/server/secret';
import { blobs, nearPlace, photoDb, PHOTO_MAX, sniff, toPhoto, type PhotoRow } from '@/server/photos';

export const runtime = 'nodejs';

const MAX_FULL = 3 * 1024 * 1024;
const MAX_THUMB = 400 * 1024;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await repo().get(id))) return fail('계획을 찾을 수 없어요', 404);
  if (!(await currentUser())) return fail('로그인하면 볼 수 있어요', 401);
  const me = await authorIds();
  return NextResponse.json({ photos: (await photoDb().list(id)).map((r) => toPhoto(r, me)) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await repo().get(id);
  if (!b) return fail('계획을 찾을 수 없어요', 404);
  const u = await currentUser();
  if (!u) return fail('로그인하면 올릴 수 있어요', 401);
  if (!allow(`photo:${clientIp(req)}:${id}`, 60, 600_000)) return fail('사진을 너무 빠르게 올리고 있어요. 잠시 뒤에 다시 해 주세요', 429);
  if ((await photoDb().count(id)) >= PHOTO_MAX) return fail(`사진은 계획마다 ${PHOTO_MAX}장까지예요`, 409);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('사진을 받지 못했어요');
  }
  const full = form.get('full');
  const thumb = form.get('thumb');
  if (!(full instanceof Blob) || !(thumb instanceof Blob)) return fail('사진이 없어요');
  if (full.size > MAX_FULL || thumb.size > MAX_THUMB) return fail('사진이 너무 커요');
  const fb = new Uint8Array(await full.arrayBuffer());
  const tb = new Uint8Array(await thumb.arrayBuffer());
  const ft = sniff(fb);
  const tt = sniff(tb);
  if (!ft || !tt) return fail('사진 파일이 아니에요');

  const n = (k: string, min: number, max: number) => {
    const v = Number(form.get(k));
    return form.get(k) != null && form.get(k) !== '' && Number.isFinite(v) && v >= min && v <= max ? v : null;
  };
  const lat = n('lat', -90, 90);
  const lng = n('lng', -180, 180);
  const takenAt = n('takenAt', 946684800000, Date.now() + 86_400_000); // 2000년 ~ 내일
  const authorId = `u:${u.id}`;
  const authorName = u.nick.slice(0, 20);
  const pid = uid(10);
  const key = `${uid(12)}`;
  const ext = (t: string) => (t === 'image/webp' ? 'webp' : 'jpg');
  const row: PhotoRow = {
    id: pid,
    planId: id,
    src: `${key}.${ext(ft)}`,
    thumb: `${key}-t.${ext(tt)}`,
    w: n('w', 1, 10000) ?? 1,
    h: n('h', 1, 10000) ?? 1,
    takenAt,
    lat: lat != null && lng != null ? +lat.toFixed(6) : null,
    lng: lat != null && lng != null ? +lng.toFixed(6) : null,
    place: nearPlace(b.items, lat, lng),
    caption: String(form.get('caption') || '').trim().slice(0, 120),
    // 홀로그램은 운: 열 장 중 세 장쯤
    holo: Math.random() < 0.3 ? 1 + Math.floor(Math.random() * 3) : 0,
    authorId,
    authorName,
    createdAt: Date.now(),
  };
  try {
    await blobs().put(row.src, fb, ft);
    await blobs().put(row.thumb, tb, tt);
    await photoDb().add(row);
  } catch (e) {
    console.error('[photo]', e);
    await blobs().remove([row.src, row.thumb]).catch(() => {});
    return fail('사진을 저장하지 못했어요. 잠시 뒤 다시 해 주세요', 500);
  }
  return NextResponse.json({ photo: toPhoto(row, [authorId]) });
}
