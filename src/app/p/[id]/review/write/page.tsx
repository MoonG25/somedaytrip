// 여행기 쓰기 페이지: 내 여행기 한 편을 새로 쓰거나 고친다 (계정마다 한 편).
// 화면 전체를 글쓰기에 쓴다: 위에 임시저장·발행, 자판 바로 위에 사진·소제목·인용·구분선 (ReviewWriter)
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { repo } from '@/server';
import { authorIds, currentUser, isOwner } from '@/server/auth';
import { photoDb, toPhoto } from '@/server/photos';
import { reviewAuthors, reviewDb, toReview } from '@/server/reviews';
import { tripPhase } from '@/blog/plans-lib.js';
import ReviewWriter from '@/components/collab/ReviewWriter';
import { writeHref } from '@/components/collab/TripReviews';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '여행기 쓰기', robots: { index: false, follow: false } };

export default async function WritePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await repo().get(id);
  if (!b) notFound();
  const planHref = `/p/${id}/${b.plan.slug}`;
  if (!(await currentUser())) redirect(`/login?next=${encodeURIComponent(writeHref(id))}`);
  const owner = await isOwner(id);
  const me = reviewAuthors(await authorIds(), id, owner);
  const mine = (await reviewDb().list(id)).find((r) => me.includes(r.authorId));
  const photos = (await photoDb().list(id)).map((r) => toPhoto(r, me));
  // 여행기는 여행이 시작되면(사진첩과 같이) 쓴다. 이미 쓴 글이나 사진이 있으면 늘
  const phase = tripPhase(b.plan).phase;
  if (!mine && !photos.length && phase !== 'during' && phase !== 'done') redirect(planHref);
  return <ReviewWriter plan={b.plan} items={b.items} photos={photos} initial={mine ? toReview(mine, me) : undefined} planHref={planHref} />;
}
