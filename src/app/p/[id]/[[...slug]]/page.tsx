// 계획 상세: moon.log 계획 화면 + 협업(일정·제안·기록). 서버에서 그려서 검색엔진이 그대로 읽는다.
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { repo, users } from '@/server';
import { accountOwns, authorIds, currentUser, isOwner } from '@/server/auth';
import { sha256 } from '@/server/secret';
import { toView, STATUS, totalBudget, nights, tripPhase, shownStatus } from '@/blog/plans-lib.js';
import { renderPlanHero, renderPlanStory, renderPrep } from '@/blog/plan-page.js';
import { seoulMonth } from '@/blog/util.js';
import LegacyBlock from '@/components/LegacyBlock';
import PlanShell from '@/components/collab/PlanShell';
import BudgetBoard from '@/components/collab/BudgetBoard';
import PhotoAlbum from '@/components/collab/PhotoAlbum';
import PackingSim from '@/components/collab/PackingSim';
import TripReviews from '@/components/collab/TripReviews';
import TodayNext from '@/components/collab/TodayNext';
import { MemberProvider } from '@/components/collab/Viewer';
import { photoDb, toPhoto } from '@/server/photos';
import { reviewAuthors, reviewDb, toReview, visibleTo } from '@/server/reviews';
import { ago } from '@/components/collab/util';
import { opCounts } from '@/lib/proposals';
import { pendingMeta, isBudgetOp } from '@/lib/meta';
import { SITE } from '@/lib/site';
import { OG_REV } from '@/lib/og-rev';
import type { HistoryKind, ProposalStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

const load = cache((id: string) => repo().get(id));

type Props = { params: Promise<{ id: string; slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const b = await load(id);
  if (!b) return { title: '찾을 수 없는 계획', robots: { index: false } };
  const p = b.plan;
  const where = [p.place, p.country].filter(Boolean).join(', ');
  const desc = `${p.why ? p.why + ' ' : ''}${where} ${nights(p.days)} 여행 계획 · 가 볼 곳 ${b.items.length}곳${totalBudget(p) ? ` · 예산 ${Math.round(totalBudget(p) / 10000)}만 원` : ''}. 섬데트에서 같이 짜는 여행 계획.`;
  const url = `/p/${p.id}/${p.slug}`;
  return {
    title: `${p.title} — ${where} ${nights(p.days)} 여행 계획`,
    description: desc.slice(0, 160),
    alternates: { canonical: url },
    // 링크 공개는 친구끼리만: 검색엔진에는 싣지 않는다 (링크 미리보기는 그대로 뜬다)
    robots: p.visibility === 'public' ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: { type: 'article', url, title: p.title, description: desc.slice(0, 160), siteName: SITE.name, locale: 'ko_KR', images: [{ url: `/p/${p.id}/opengraph-image?v=${OG_REV}.${p.version}-${p.updatedAt}`, width: 1200, height: 630, alt: p.title }] },
    twitter: { card: 'summary_large_image', title: p.title, description: desc.slice(0, 160), images: [`/p/${p.id}/opengraph-image?v=${OG_REV}.${p.version}-${p.updatedAt}`] },
  };
}

const STATUS_PR: Record<ProposalStatus, { label: string; cls: string }> = {
  open: { label: '검토 대기', cls: 'open' },
  accepted: { label: '수락됨', cls: 'ok' },
  partial: { label: '일부 수락', cls: 'ok' },
  rejected: { label: '거절됨', cls: 'no' },
  withdrawn: { label: '철회됨', cls: 'muted' },
};
const HIST: Record<HistoryKind, string> = { created: '🌱', direct: '✎', meta: '⚙', proposed: '📮', accepted: '✓', partial: '◐', rejected: '✕', withdrawn: '↩', check: '☑' };

export default async function PlanPage({ params }: Props) {
  const { id, slug } = await params;
  const b = await load(id);
  if (!b) notFound();
  // 주소 이름이 다르면(계획 이름이 바뀌었거나 생략) 정식 주소로
  if ((slug?.[0] ?? '') !== b.plan.slug) permanentRedirect(`/p/${id}/${b.plan.slug}`);
  const owner = await isOwner(id);
  const me = await authorIds();
  const user = await currentUser();
  // 회원(로그인)만 쓰고, 사진첩·여행기를 본다. 링크만 가진 비회원은 나머지를 읽기만
  const member = !!user;
  const byAccount = owner && (await accountOwns(id));
  const saved = user ? (await users().links(user.id)).some((l) => l.planId === id) : false;
  // 일정 위에 보여 줄 열린 제안. 승객 쿠키 값(authorId)은 철회 권한이라 그대로 내보내지 않고, 같은 사람인지만 알 수 있게 바꾼다
  const pending = b.proposals.filter((x) => x.status === 'open').map((x) => ({ ...x, authorId: sha256(`sdt:${x.authorId}`).slice(0, 12) }));
  const mine = b.proposals.filter((x) => x.status === 'open' && me.includes(x.authorId)).map((x) => x.no);
  const p = toView(b.plan, b.items);
  const nowMonth = seoulMonth();
  const open = b.proposals.filter((x) => x.status === 'open');
  const done = b.proposals.filter((x) => x.status !== 'open');
  // 사진첩: 출발일(서울 기준)이 되면 열린다. 다녀온 여행이나 이미 사진이 있으면 늘
  const shots = member ? (await photoDb().list(id)).map((r) => toPhoto(r, me)) : [];
  const phase = tripPhase(b.plan).phase;
  const albumOpen = member && (shots.length > 0 || phase === 'during' || phase === 'done');
  // 여행기: 사진첩이 열리면(여행 중·다녀옴) 같이 열린다. 이미 쓴 글이 있으면 늘
  // 여행기 저장소를 못 읽으면(예: 운영 DB에 reviews 테이블이 아직 없을 때) 여행기 칸만 빼고 계획 화면은 그린다
  let reviewsReady = true;
  const rme = reviewAuthors(me, id, owner);
  const reviews = !member
    ? []
    : await reviewDb()
        .list(id)
        .then((rows) => rows.filter((r) => visibleTo(r, rme)).map((r) => toReview(r, rme)))
        .catch((e) => {
          console.error('[reviews]', e);
          reviewsReady = false;
          return [];
        });

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TouristTrip',
    name: p.title,
    description: p.why || undefined,
    url: `${SITE.url}/p/${p.id}/${p.slug}`,
    touristType: p.scope === 'local' ? '동네 여행' : undefined,
    itinerary: {
      '@type': 'ItemList',
      numberOfItems: p.stops.length,
      itemListElement: p.stops.slice(0, 30).map((s: { name: string; coords: [number, number] }, i: number) => ({
        '@type': 'ListItem',
        position: i + 1,
        item: { '@type': 'Place', name: s.name, geo: { '@type': 'GeoCoordinates', latitude: s.coords[0], longitude: s.coords[1] } },
      })),
    },
  };

  return (
    <MemberProvider nick={user?.nick ?? null}>
    <article className={`plan tone-${p.status}`}>
      {p.visibility === 'public' ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} /> : null}
      {/* 여행 중에는 탑승권보다 먼저 오늘 · 다음 일정 */}
      {phase === 'during' ? <TodayNext plan={b.plan} items={b.items} now={Date.now()} /> : null}
      <LegacyBlock html={renderPlanHero(p, { owner, nowMonth })} plan={p} owner={owner} />
      {/* 여행기는 계획 맨 위쪽에: 다녀온 뒤에는 글이 이 계획의 얼굴이다. 누르면 읽기 페이지로 */}
      {member && reviewsReady && (albumOpen || reviews.length) ? <TripReviews plan={b.plan} reviews={reviews} photos={shots} /> : null}
      <PlanShell plan={b.plan} items={b.items} owner={owner} during={phase === 'during'} open={open.length} proposals={b.proposals.length} pending={pending} mine={mine} account={user ? { nick: user.nick, owns: byAccount, saved } : null}>
        <LegacyBlock html={renderPlanStory(p, { nowMonth })} plan={p} owner={owner} />
      </PlanShell>
      {albumOpen ? <PhotoAlbum plan={b.plan} owner={owner} initial={shots} /> : null}
      <section className="container plan-prep">
        <LegacyBlock html={renderPrep(p, { owner, editable: member })} plan={p} owner={owner} />
        <BudgetBoard plan={b.plan} owner={owner} pending={pendingMeta(pending).filter((x) => isBudgetOp(x.op) || (x.op.type === 'info' && x.op.field === 'travelers'))} mine={mine} />
      </section>
      {/* 일본행 비행기 여행: 기내·위탁 짐 싸기 연습 (규정은 김포↔하네다 ANA 기준으로 확인했다) */}
      {b.plan.scope === 'abroad' && b.plan.countryCode === 'JP' ? <PackingSim plan={b.plan} /> : null}

      <section className="container plan-collab" id="proposals">
        <header className="sec-head">
          <div>
            <p className="eyebrow">제안 · {open.length ? `검토 대기 ${open.length}` : '열린 제안 없음'}</p>
            <h2>
              Pull <em>requests</em>
            </h2>
          </div>
          <p className="muted collab-note">대기 중인 제안은 위 일정에 반투명하게 보이고, 기장이 하나씩 반영해요. 여기는 제안 기록이에요.</p>
        </header>
        {b.proposals.length ? (
          <ol className="pr-list" role="list">
            {[...open, ...done].map((x) => (
              <li key={x.id}>
                <a className={`pr-row ${x.status}`} href={`/p/${id}/pr/${x.no}`}>
                  <span className={`pill ${STATUS_PR[x.status].cls}`}>{STATUS_PR[x.status].label}</span>
                  <span className="pr-main">
                    <b>
                      <span className="mono faint">#{x.no}</span> {x.title}
                    </b>
                    <small className="mono">
                      {x.authorName} · {ago(x.createdAt)} · {[opCounts(x.ops), x.meta?.length ? `예산·정보 ${x.meta.length}` : ''].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                  <span className="pr-go mono">{x.status === 'open' && owner ? 'REVIEW →' : 'VIEW →'}</span>
                </a>
              </li>
            ))}
          </ol>
        ) : (
          <div className="empty">
            <b>📮</b>아직 제안이 없어요. 링크를 친구에게 보내 보세요.
          </div>
        )}
        <details className="history">
          <summary>
            <span className="eyebrow">기록 · History</span> <span className="faint">{b.history.length}건</span>
          </summary>
          <ol role="list">
            {b.history.map((h) => (
              <li key={h.id}>
                <span className="h-ico" aria-hidden="true">
                  {HIST[h.kind]}
                </span>
                <div>
                  <p>{h.proposalNo ? <a href={`/p/${id}/pr/${h.proposalNo}`}>{h.summary}</a> : h.summary}</p>
                  <small className="mono faint">
                    {h.actor} · {ago(h.at)} · v{h.version}
                  </small>
                </div>
              </li>
            ))}
          </ol>
        </details>
      </section>

      <section className="container plan-done" data-reveal>
        <div>
          <p className="eyebrow">Plan together</p>
          <h2>
            같이 가는 사람에게 <em>링크</em>를
          </h2>
          <p className="muted">
            링크를 받은 친구는 섬데트에 가입하고 참가해서 가 볼 곳을 더하거나 시간을 바꾸자고 <b>제안</b>할 수 있어요. 반영은 기장이 골라서 해요. 상태: {STATUS[shownStatus(p)].ko}.
          </p>
        </div>
        <a className="btn btn--solid" href="#itinerary">
          일정 보러 가기 ↑
        </a>
      </section>
    </article>
    </MemberProvider>
  );
}
