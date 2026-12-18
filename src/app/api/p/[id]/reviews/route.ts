// 여행기: 목록 · 내 글 쓰기(한 사람 한 편, 다시 쓰면 고친다) · 지우기(쓴 사람과 기장)
import { NextResponse } from 'next/server';
import { repo } from '@/server';
import { authorIds, currentUser, isOwner, visitorId } from '@/server/auth';
import { allow, clientIp } from '@/server/limit';
import { uid } from '@/server/secret';
import { REVIEW_BODY_MAX, REVIEW_TITLE_MAX, captainAuthor, reviewAuthors, reviewDb, toReview } from '@/server/reviews';

export const runtime = 'nodejs';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await repo().get(id))) return fail('계획을 찾을 수 없어요', 404);
  const me = reviewAuthors(await authorIds(), id, await isOwner(id));
  return NextResponse.json({ reviews: (await reviewDb().list(id)).map((r) => toReview(r, me)) });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await repo().get(id);
  if (!b) return fail('계획을 찾을 수 없어요', 404);
  if (!allow(`review:${clientIp(req)}:${id}`, 30, 600_000)) return fail('너무 자주 저장하고 있어요. 잠시 뒤에 다시 해 주세요', 429);
  const body = await req.json().catch(() => null);
  const title = String(body?.title ?? '').trim();
  const text = String(body?.body ?? '').replace(/\r\n?/g, '\n').trimEnd();
  if (!title && !text.trim()) return fail('제목이나 본문을 적어 주세요');
  if (title.length > REVIEW_TITLE_MAX) return fail(`제목은 ${REVIEW_TITLE_MAX}자까지예요`);
  if (text.length > REVIEW_BODY_MAX) return fail(`본문은 ${REVIEW_BODY_MAX.toLocaleString()}자까지예요`);
  const u = await currentUser();
  const owner = await isOwner(id);
  // 기장 글은 기장에 묶는다(어느 기기에서든 고친다). 승객은 계정, 없으면 이 브라우저
  const authorId = owner ? captainAuthor(id) : u ? `u:${u.id}` : (await visitorId(true))!;
  const name = (u?.nick || (owner ? b.plan.ownerName : '') || String(body?.authorName ?? '').trim()).slice(0, 20) || '승객';
  const now = Date.now();
  const db = reviewDb();
  const mine = await db.byAuthor(id, [authorId]);
  const prev = mine ?? (await db.byAuthor(id, reviewAuthors(await authorIds(), id, owner)));
  // 기장이 예전에 이 브라우저(쿠키)·계정으로 쓴 글이면, 고쳐 저장하는 김에 기장 글로 옮긴다
  const row = { id: prev?.id ?? uid(10), planId: id, authorId: owner ? authorId : (prev?.authorId ?? authorId), authorName: name, title, body: text, createdAt: prev?.createdAt ?? now, updatedAt: now };
  await reviewDb().save(row);
  return NextResponse.json({ review: toReview(row, [row.authorId]) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rid = new URL(req.url).searchParams.get('rid') || '';
  const row = await reviewDb().get(id, rid);
  if (!row) return NextResponse.json({ ok: true });
  if (!(await isOwner(id)) && !(await authorIds()).includes(row.authorId)) return fail('쓴 사람과 기장만 지울 수 있어요', 403);
  await reviewDb().remove(id, rid);
  return NextResponse.json({ ok: true });
}
