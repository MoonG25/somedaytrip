// 사진 하나: 설명 고치기 · 지우기 (올린 사람과 기장만)
import { NextResponse } from 'next/server';
import { authorIds, isOwner } from '@/server/auth';
import { blobs, photoDb } from '@/server/photos';

export const runtime = 'nodejs';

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

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; pid: string }> }) {
  const { id, pid } = await params;
  const { row, ok } = await mine(id, pid);
  if (!row) return NextResponse.json({ ok: true });
  if (!ok) return fail('올린 사람과 기장만 지울 수 있어요', 403);
  await photoDb().remove(id, pid);
  await blobs().remove([row.src, row.thumb]).catch((e) => console.error('[photo]', e));
  return NextResponse.json({ ok: true });
}
