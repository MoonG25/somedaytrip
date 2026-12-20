// 여행기: 회원만 읽고 쓴다. 목록 · 내 글 쓰기(계정마다 한 편, 다시 쓰면 고친다) · 지우기(쓴 사람과 기장)
// 쓰기는 둘: 임시저장(draft: true, 나만 보는 고치는 중인 글) · 발행(같이 간 사람에게 보이는 글로)
import { NextResponse } from 'next/server';
import { repo } from '@/server';
import { authorIds, currentUser, isOwner } from '@/server/auth';
import { allow, clientIp } from '@/server/limit';
import { uid } from '@/server/secret';
import { REVIEW_BODY_MAX, REVIEW_TITLE_MAX, reviewAuthors, reviewDb, toReview, visibleTo, type ReviewRow } from '@/server/reviews';

export const runtime = 'nodejs';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await repo().get(id))) return fail('계획을 찾을 수 없어요', 404);
  if (!(await currentUser())) return fail('로그인하면 볼 수 있어요', 401);
  const me = reviewAuthors(await authorIds(), id, await isOwner(id));
  return NextResponse.json({ reviews: (await reviewDb().list(id)).filter((r) => visibleTo(r, me)).map((r) => toReview(r, me)) });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await repo().get(id);
  if (!b) return fail('계획을 찾을 수 없어요', 404);
  const u = await currentUser();
  if (!u) return fail('로그인하면 쓸 수 있어요', 401);
  if (!allow(`review:${clientIp(req)}:${id}`, 60, 600_000)) return fail('너무 자주 저장하고 있어요. 잠시 뒤에 다시 해 주세요', 429);
  const body = await req.json().catch(() => null);
  const title = String(body?.title ?? '').trim();
  const text = String(body?.body ?? '').replace(/\r\n?/g, '\n').trimEnd();
  if (!title && !text.trim()) return fail('제목이나 본문을 적어 주세요');
  if (title.length > REVIEW_TITLE_MAX) return fail(`제목은 ${REVIEW_TITLE_MAX}자까지예요`);
  if (text.length > REVIEW_BODY_MAX) return fail(`본문은 ${REVIEW_BODY_MAX.toLocaleString()}자까지예요`);
  const owner = await isOwner(id);
  // 쓴 사람은 계정: 어느 기기에서든 로그인하면 내 글을 고친다
  const authorId = `u:${u.id}`;
  const name = (owner ? b.plan.ownerName : u.nick).slice(0, 20) || u.nick;
  const now = Date.now();
  const db = reviewDb();
  const prev = (await db.byAuthor(id, [authorId])) ?? (owner ? await db.byAuthor(id, reviewAuthors([], id, true)) : null);
  // 기장이 예전에(회원제 전) 기장 글로 남긴 것이면, 고쳐 저장하는 김에 기장 계정의 글로 옮긴다
  const base = { id: prev?.id ?? uid(10), planId: id, authorId, authorName: name, createdAt: prev?.createdAt ?? now };
  const row: ReviewRow = body?.draft
    ? // 임시저장: 발행한 글은 그대로 두고(남에게 보이는 글·날짜가 안 바뀐다) 고치는 중인 글만. 처음 쓰는 글이면 나만 보는 글로
      prev && prev.published !== false
      ? { ...prev, ...base, draft: { title, body: text, at: now } }
      : { ...base, title: '', body: '', updatedAt: now, published: false, draft: { title, body: text, at: now } }
    : { ...base, title, body: text, updatedAt: now, published: true, draft: null };
  await reviewDb().save(row);
  return NextResponse.json({ review: toReview(row, [row.authorId]) });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rid = new URL(req.url).searchParams.get('rid') || '';
  const row = await reviewDb().get(id, rid);
  if (!row) return NextResponse.json({ ok: true });
  const mine = (await authorIds()).includes(row.authorId);
  // 임시저장만 버리기 (쓴 사람만): 발행한 글은 그대로 두고, 한 번도 발행하지 않은 글이면 통째로
  if (new URL(req.url).searchParams.get('draft') === '1') {
    if (!mine) return fail('쓴 사람만 버릴 수 있어요', 403);
    if (row.published !== false) await reviewDb().save({ ...row, draft: null });
    else await reviewDb().remove(id, rid);
    return NextResponse.json({ ok: true });
  }
  if (!(await isOwner(id)) && !mine) return fail('쓴 사람과 기장만 지울 수 있어요', 403);
  await reviewDb().remove(id, rid);
  return NextResponse.json({ ok: true });
}
