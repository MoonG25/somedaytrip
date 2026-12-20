// 여행기 읽는 글: 문단 · 소제목 · 인용 · 구분선 · 사진 (사진첩에서 지운 사진은 건너뛴다).
// 사이에 글 없이 붙은 사진(한꺼번에 넣은 사진)은 아래로 쌓지 않고 한 줄 슬라이드로 넘겨 본다.
// 읽기 페이지와 쓰기 화면이 같은 글꼴·간격을 쓴다 (reviews.css의 .rv-article): 쓰는 대로 읽힌다
import type { Photo } from '@/lib/types';
import { groupPhotos, parseBody, photoAr, runAr, type Block } from '@/lib/review-export';
import EditedImg from './EditedImg';
import PhotoSlides from './PhotoSlides';

export const capOf = (p: Photo) => [p.caption, p.place].filter(Boolean).join(' · ');

export default function ReviewArticle({ blocks, photos }: { blocks: Block[]; photos: Photo[] }) {
  const byId = new Map(photos.map((p) => [p.id, p]));
  return (
    <div className="rv-article">
      {groupPhotos(blocks, (b) => byId.has(b.id)).map((b, i) => {
        if (b.t === 'run') {
          const list = b.photos.map((x) => ({ x, p: byId.get(x.id)! }));
          return (
            <PhotoSlides key={i} ar={runAr(list.map(({ x, p }) => photoAr(p.w, p.h, x.edit)))}>
              {list.map(({ x, p }, j) => {
                const cap = capOf(p);
                return (
                  <figure key={j} className="rv-slide">
                    <span className="rv-slide-box">
                      <EditedImg src={p.src} w={p.w} h={p.h} edit={x.edit} alt={cap} loading={i < 3 && j === 0 ? 'eager' : 'lazy'} />
                    </span>
                    {cap ? <figcaption>{cap}</figcaption> : null}
                  </figure>
                );
              })}
            </PhotoSlides>
          );
        }
        if (b.t === 'h') return <h2 key={i}>{b.text}</h2>;
        if (b.t === 'p') return <p key={i}>{b.text}</p>;
        if (b.t === 'q')
          return (
            <blockquote key={i}>
              <p>{b.text}</p>
            </blockquote>
          );
        if (b.t === 'hr') return <hr key={i} />;
        const p = byId.get(b.id);
        if (!p) return null;
        const cap = capOf(p);
        return (
          <figure key={i}>
            <EditedImg src={p.src} w={p.w} h={p.h} edit={b.edit} alt={cap} loading={i < 3 ? 'eager' : 'lazy'} />
            {cap ? <figcaption>{cap}</figcaption> : null}
          </figure>
        );
      })}
    </div>
  );
}

/** 목록에 보이는 앞부분 (사진·구분선 빼고 글자만) */
export const excerpt = (body: string, max = 120) => {
  const t = parseBody(body)
    .flatMap((b) => ('text' in b && b.t !== 'h' ? [b.text] : []))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
};

/** 날짜: 2026.12.20 */
export const reviewDay = (ms: number) =>
  new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(ms)
    .replace(/\.\s?/g, '.')
    .replace(/\.$/, '');
