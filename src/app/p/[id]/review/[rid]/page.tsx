// 여행기 한 편 읽기: 블로그 글처럼 제목 · 쓴 사람 · 날짜 · 읽는 시간, 아래에 이 여행의 다른 여행기.
// 회원만 읽는다 (링크만 가진 비회원에게 사진·여행기는 보이지 않는다). 쓴 사람은 고치기·내보내기·지우기, 기장은 지우기
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { repo } from '@/server';
import { authorIds, currentUser, isOwner } from '@/server/auth';
import { photoDb, toPhoto } from '@/server/photos';
import { reviewAuthors, reviewDb, toReview, visibleTo } from '@/server/reviews';
import { parseBody, readMinutes } from '@/lib/review-export';
import ReviewArticle, { excerpt, reviewDay } from '@/components/collab/ReviewArticle';
import ReviewActions from '@/components/collab/ReviewActions';
import { reviewHref, writeHref } from '@/components/collab/TripReviews';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '여행기', robots: { index: false, follow: false } };

export default async function ReviewPage({ params }: { params: Promise<{ id: string; rid: string }> }) {
  const { id, rid } = await params;
  const b = await repo().get(id);
  if (!b) notFound();
  const planHref = `/p/${id}/${b.plan.slug}`;
  const user = await currentUser();
  if (!user) {
    const next = `?next=${encodeURIComponent(reviewHref(id, rid))}`;
    return (
      <article className="plan">
        <section className="container rv-page rv-locked">
          <p className="eyebrow">여행기</p>
          <h1>로그인하면 읽을 수 있어요</h1>
          <p className="muted">여행기와 사진은 섬데트 회원에게만 보여요. 일정은 로그인하지 않아도 볼 수 있어요.</p>
          <div className="rv-acts">
            <a className="btn btn--solid" href={`/login${next}`}>
              로그인
            </a>
            <a className="btn" href={`/signup${next}`}>
              가입
            </a>
            <a className="link-u faint" href={planHref}>
              {b.plan.title} 일정 보기
            </a>
          </div>
        </section>
      </article>
    );
  }
  const owner = await isOwner(id);
  const me = reviewAuthors(await authorIds(), id, owner);
  const rows = await reviewDb().list(id);
  const row = rows.find((r) => r.id === rid);
  if (!row || !visibleTo(row, me)) notFound();
  const review = toReview(row, me);
  const photos = (await photoDb().list(id)).map((r) => toPhoto(r, me));
  // 한 번도 발행하지 않은 내 글은 임시저장한 글을 보여 준다 (나만 본다)
  const draftOnly = review.published === false;
  const title = (draftOnly ? review.draft?.title : review.title) || '제목 없는 여행기';
  const blocks = parseBody(draftOnly ? (review.draft?.body ?? '') : review.body);
  const others = rows.filter((r) => r.id !== rid && visibleTo(r, me)).map((r) => toReview(r, me));

  return (
    <article className="plan">
      <section className="container rv-page">
        <nav className="crumbs mono">
          <a href={planHref} className="link-u">
            {b.plan.title}
          </a>
          <span>/</span>
          <a href={`${planHref}#review`} className="link-u">
            여행기
          </a>
        </nav>
        <header className="rv-post-head">
          {draftOnly ? <p className="rv-note">아직 발행하지 않은 글이에요. 나만 보여요</p> : null}
          {!draftOnly && review.draft ? (
            <p className="rv-note">
              고치다 임시저장한 글이 있어요. 발행하기 전까지는 이 글이 보여요 · <a href={writeHref(id)}>이어 쓰기</a>
            </p>
          ) : null}
          <h1>{title}</h1>
          <p className="rv-meta">
            <b>{review.authorName}</b>
            {review.mine ? ' (나)' : ''} · {reviewDay(draftOnly ? (review.draft?.at ?? review.updatedAt) : review.updatedAt)} · {readMinutes(blocks)}분 읽기
          </p>
        </header>
        <ReviewArticle blocks={blocks} photos={photos} />
        <ReviewActions plan={b.plan} review={review} photos={photos} canDelete={review.mine || owner} back={`${planHref}#review`} />

        <footer className="rv-more">
          {others.length ? (
            <>
              <p className="eyebrow">이 여행의 다른 여행기</p>
              <ul role="list">
                {others.map((o) => (
                  <li key={o.id}>
                    <a href={reviewHref(id, o.id)}>
                      <b>{(o.published === false ? o.draft?.title : o.title) || '제목 없는 여행기'}</b>
                      <span className="faint">
                        {o.authorName}
                        {o.mine ? ' (나)' : ''} · {excerpt(o.published === false ? (o.draft?.body ?? '') : o.body, 60)}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <a className="btn btn--sm" href={planHref}>
            ← {b.plan.title}
          </a>
        </footer>
      </section>
    </article>
  );
}
