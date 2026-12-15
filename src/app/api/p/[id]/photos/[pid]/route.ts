// 사진 하나: 설명 고치기 · 다듬기(자르기·돌리기·색) · 지우기 (올린 사람과 기장만)
// 다듬기: 브라우저가 원본에서 다듬어 구운 큰·작은 사진을 보내면 새 이름으로 두고, 원본은 남겨 둔다(원래대로 되돌릴 수 있게).
import { NextResponse } from 'next/server';
import { authorIds, isOwner } from '@/server/auth';
import { allow, clientIp } from '@/server/limit';
import { uid } from '@/server/secret';
import { blobs, photoDb, photoFiles, sniff, toPhoto, type PhotoRow } from '@/server/photos';
import { decodeEdit, encodeEdit, isEdited } from '@/lib/photo-edit';

export const runtime = 'nodejs';

const MAX_FULL = 3 * 1024 * 1024;
const MAX_THUMB = 400 * 1024;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function mine(id: string, pid: string) {
  const row = await photoDb().get(id, pid);
  if (!row) return { row: null, ok: false };
  const ok = (await isOwner(id)) || (await authorIds()).includes(row.authorId);
  return { row, ok };
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  const { row, ok } = await mine(id, pid);
  if (!row) return fail('사진을 찾을 수 없어요', 404);
  if (!ok) return fail('올린 사람과 기장만 고칠 수 있어요', 403);
  const body = await req.json().catch(() => ({}));
  await photoDb().update(id, pid, { caption: String(body?.caption ?? '').trim().slice(0, 120) });
  return NextResponse.json({ ok: true });
}

/** 다듬기: edit(다듬은 값)·full·thumb·w·h. edit가 비었으면 원본으로 되돌린다 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  const { row, ok } = await mine(id, pid);
  if (!row) return fail('사진을 찾을 수 없어요', 404);
  if (!ok) return fail('올린 사람과 기장만 고칠 수 있어요', 403);
  if (!allow(`photo-edit:${clientIp(req)}:${id}`, 60, 600_000)) return fail('너무 빠르게 고치고 있어요. 잠시 뒤에 다시 해 주세요', 429);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('사진을 받지 못했어요');
  }
  const me = await authorIds();
  const e = decodeEdit(String(form.get('edit') || ''));
  // 지금 파일 중 다듬어 구운 것(원본이 아닌 것): 바꾼 뒤 지운다
  const baked = row.edit ? [row.src, row.thumb] : [];

  if (!isEdited(e)) {
    if (!row.edit) return NextResponse.json({ photo: toPhoto(row, me) });
    const back: PhotoRow = { ...row, src: row.edit.src, thumb: row.edit.thumb, w: row.edit.w, h: row.edit.h, edit: null };
    await photoDb().setImage(id, pid, { src: back.src, thumb: back.thumb, w: back.w, h: back.h, edit: null });
    await blobs().remove(baked).catch((err) => console.error('[photo]', err));
    return NextResponse.json({ photo: toPhoto(back, me) });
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
  const n = (k: string) => {
    const v = Number(form.get(k));
    return Number.isInteger(v) && v >= 1 && v <= 10000 ? v : null;
  };
  const w = n('w');
  const h = n('h');
  if (!w || !h) return fail('사진 크기를 알 수 없어요');

  const orig = row.edit ?? { src: row.src, thumb: row.thumb, w: row.w, h: row.h };
  const key = uid(12);
  const ext = (t: string) => (t === 'image/webp' ? 'webp' : 'jpg');
  const next: PhotoRow = { ...row, src: `${key}.${ext(ft)}`, thumb: `${key}-t.${ext(tt)}`, w, h, edit: { e: encodeEdit(e!), src: orig.src, thumb: orig.thumb, w: orig.w, h: orig.h } };
  try {
    await blobs().put(next.src, fb, ft);
    await blobs().put(next.thumb, tb, tt);
    await photoDb().setImage(id, pid, { src: next.src, thumb: next.thumb, w, h, edit: next.edit! });
  } catch (err) {
    console.error('[photo]', err);
    await blobs().remove([next.src, next.thumb]).catch(() => {});
    return fail('다듬은 사진을 저장하지 못했어요. 잠시 뒤 다시 해 주세요', 500);
  }
  await blobs().remove(baked).catch((err) => console.error('[photo]', err));
  return NextResponse.json({ photo: toPhoto(next, me) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  const { row, ok } = await mine(id, pid);
  if (!row) return NextResponse.json({ ok: true });
  if (!ok) return fail('올린 사람과 기장만 지울 수 있어요', 403);
  await photoDb().remove(id, pid);
  await blobs().remove(photoFiles(row)).catch((e) => console.error('[photo]', e));
  return NextResponse.json({ ok: true });
}
