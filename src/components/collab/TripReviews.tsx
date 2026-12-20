// 여행기 목록: 계획 화면 위쪽에. 같이 간 사람이 각자 한 편씩 쓴다.
// 글을 누르면 읽기 페이지(/p/{id}/review/{rid})로, 쓰기·고치기는 쓰기 페이지(/p/{id}/review/write)로 간다.
// 한 번도 발행하지 않은 글(임시저장만)은 쓴 사람에게만 보인다 (서버가 걸러서 준다)
import type { Photo, Plan, Review } from '@/lib/types';
import { firstPhoto, parseBody, readMinutes } from '@/lib/review-export';
import EditedImg from './EditedImg';
import { excerpt, reviewDay } from './ReviewArticle';

export const reviewHref = (planId: string, rid: string) => `/p/${planId}/review/${rid}`;
export const writeHref = (planId: string) => `/p/${planId}/review/write`;

export default function TripReviews({ plan, reviews, photos }: { plan: Plan; reviews: Review[]; photos: Photo[] }) {
  const mine = reviews.find((r) => r.mine);
  const byId = new Map(photos.map((p) => [p.id, p]));
  const shown = reviews.filter((r) => r.published !== false).length;
  return (
    <section className="container trip-reviews" id="review" aria-label="여행기">
      <header className="sec-head">
        <div>
          <p className="eyebrow">여행기 · {shown}편</p>
          <h2>
            Trip <em>notes</em>
          </h2>
        </div>
        <a className="btn btn--sm btn--solid" href={writeHref(plan.id)}>
          {mine ? '내 여행기 고치기' : '✍️ 여행기 쓰기'}
        </a>
      </header>

      {!reviews.length ? (
        <a className="rv-empty" href={writeHref(plan.id)}>
          <b>여행은 어땠나요?</b> 사진을 글 사이에 넣어 한 편 써 두면, 같이 간 사람과 나눠 읽고 블로그로도 옮길 수 있어요.
        </a>
      ) : (
        <ul className="rv-list" role="list">
          {reviews.map((r) => {
            const draftOnly = r.published === false;
            const title = (draftOnly ? r.draft?.title : r.title) || '제목 없는 여행기';
            const body = draftOnly ? (r.draft?.body ?? '') : r.body;
            const blocks = parseBody(body);
            const cover = firstPhoto(blocks);
            const p = cover ? byId.get(cover.id) : undefined;
            return (
              <li key={r.id}>
                <a className={`rv-card${p ? ' has-cover' : ''}`} href={reviewHref(plan.id, r.id)}>
                  {p ? (
                    <span className="rv-cover" aria-hidden="true">
                      <EditedImg src={p.thumb} w={p.w} h={p.h} edit={cover!.edit} loading="lazy" />
                    </span>
                  ) : null}
                  <span className="rv-card-main">
                    <span className="rv-title">
                      {draftOnly ? <i className="rv-badge">임시저장</i> : r.draft ? <i className="rv-badge is-soft">고치는 중</i> : null}
                      {title}
                    </span>
                    <span className="rv-by faint">
                      {r.authorName}
                      {r.mine ? ' (나)' : ''} · {reviewDay(draftOnly ? (r.draft?.at ?? r.updatedAt) : r.updatedAt)} · {readMinutes(blocks)}분
                    </span>
                    <span className="rv-excerpt">{excerpt(body)}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
