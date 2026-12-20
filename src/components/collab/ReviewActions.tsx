'use client';
// 읽기 페이지 아래의 단추: 쓴 사람은 고치기 · 내보내기 · 지우기, 기장은 남의 글도 지우기(스팸 정리)
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Photo, Plan, Review } from '@/lib/types';
import { makeZip, parseBody, photoFileName, photosInOrder, safeName, toHtmlFile, toHtmlFragment, toMarkdown, toPlainText, type ExportDoc } from '@/lib/review-export';
import { fmtDot } from '@/blog/util.js';
import { bake, type PhotoEdit } from '@/lib/photo-edit';
import { toast } from './util';

export default function ReviewActions({ plan, review, photos, canDelete, back }: { plan: Plan; review: Review; photos: Photo[]; canDelete: boolean; back: string }) {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!review.mine && !canDelete) return null;
  const remove = async (draftOnly = false) => {
    const what = draftOnly && review.published !== false ? '임시저장한 글을 버릴까요? 발행한 글은 그대로예요.' : `'${review.title || review.draft?.title || '여행기'}'를 지울까요? 되돌릴 수 없어요.`;
    if (!confirm(what)) return;
    setBusy(true);
    const res = await fetch(`/api/p/${plan.id}/reviews?rid=${encodeURIComponent(review.id)}${draftOnly ? '&draft=1' : ''}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast((await res?.json().catch(() => ({})))?.error || '지우지 못했어요', '!');
    if (draftOnly && review.published !== false) {
      toast('임시저장한 글을 버렸어요');
      return router.refresh();
    }
    toast('여행기를 지웠어요');
    router.push(back);
    router.refresh();
  };
  return (
    <>
      <div className="rv-acts">
        {review.mine ? (
          <>
            <a className="btn btn--sm btn--solid" href={`/p/${plan.id}/review/write`}>
              {review.draft ? '이어 쓰기' : '고치기'}
            </a>
            {review.published !== false ? (
              <button type="button" className="btn btn--sm" onClick={() => setExporting(!exporting)} aria-expanded={exporting}>
                ⇪ 내보내기
              </button>
            ) : null}
          </>
        ) : null}
        {review.mine && review.draft && review.published !== false ? (
          <button type="button" className="link-u faint" onClick={() => remove(true)} disabled={busy}>
            임시저장 버리기
          </button>
        ) : null}
        <button type="button" className="link-u faint" onClick={() => remove()} disabled={busy}>
          지우기
        </button>
      </div>
      {exporting ? <ExportPanel plan={plan} review={review} photos={photos} /> : null}
    </>
  );
}

/** 내보내기: 사진과 글 ZIP(사진은 파일로 올려야 어디서나 보인다) · 서식째 글 복사 · 글자만 복사
 *  복사하는 글에는 사진 대신 [사진 01] 자리 표시: 같은 번호의 photo-01.jpg를 그 자리에 올린다 */
function ExportPanel({ plan, review, photos }: { plan: Plan; review: Review; photos: Photo[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const abs = (u: string) => new URL(u, location.origin).href;
  const photoCount = (d: ExportDoc) => photosInOrder(d.blocks, d.photos).list.length;
  const doc = (): ExportDoc => ({
    title: review.title || '여행기',
    byline: [plan.title, plan.target ? fmtDot(plan.target) : '', review.authorName].filter(Boolean).join(' · '),
    blocks: parseBody(review.body),
    photos: photos.map((p) => ({ id: p.id, src: p.src, caption: p.caption, place: p.place })),
  });
  const n = photosInOrder(parseBody(review.body), photos).list.length;

  const copyRich = async () => {
    const d = doc();
    const html = toHtmlFragment(d);
    const text = toPlainText(d);
    try {
      if (typeof ClipboardItem === 'undefined') throw new Error('no ClipboardItem');
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
      toast(photoCount(d) ? '글을 복사했어요. [사진 01] 자리에 같은 번호 사진을 올리세요' : '글을 복사했어요');
    } catch {
      await navigator.clipboard.writeText(text).catch(() => {});
      toast('이 브라우저는 서식 복사를 못 해서 글자만 복사했어요', '!');
    }
  };
  const copyText = async () => {
    await navigator.clipboard.writeText(toPlainText(doc())).then(
      () => toast('글자만 복사했어요. 사진 자리는 [사진 01]처럼 적혀 있어요'),
      () => toast('복사하지 못했어요', '!')
    );
  };
  const download = async () => {
    setBusy('zip');
    try {
      const d = doc();
      const { list } = photosInOrder(d.blocks, d.photos);
      const files: { name: string; data: Uint8Array }[] = [];
      for (const p of list) files.push({ name: photoFileName(p.n), data: await asJpeg(abs(p.src), p.edit) });
      const enc = new TextEncoder();
      files.push(
        { name: '여행기.txt', data: enc.encode(toPlainText(d)) },
        { name: '여행기.html', data: enc.encode(toHtmlFile(d)) },
        { name: '여행기.md', data: enc.encode(toMarkdown(d, (p) => photoFileName(p.n))) }
      );
      const blob = new Blob([makeZip(files) as BlobPart], { type: 'application/zip' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${safeName(d.title)}.zip`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
      toast(`사진 ${list.length}장과 글을 내려받았어요`);
    } catch {
      toast('내려받지 못했어요. 잠시 뒤에 다시 해 주세요', '!');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rv-export" role="group" aria-label="여행기 내보내기">
      <button type="button" className="rv-ex is-main" onClick={download} disabled={!!busy}>
        <b>{busy === 'zip' ? '묶는 중…' : `사진 ${n}장 + 글 내려받기 (ZIP)`}</b>
        <span>photo-01.jpg처럼 글에 나오는 차례대로 번호가 붙은 사진과, 글 파일(텍스트·HTML·마크다운)</span>
      </button>
      <button type="button" className="rv-ex" onClick={copyRich}>
        <b>글 복사 (서식째)</b>
        <span>제목·소제목·인용·문단을 그대로. 사진 자리는 [사진 01]</span>
      </button>
      <button type="button" className="rv-ex" onClick={copyText}>
        <b>글자만 복사</b>
        <span>서식 없이 글자만. 사진 자리는 [사진 01]</span>
      </button>
      <p className="rv-ex-how">
        <b>옮기는 법</b> 글을 붙여 넣고, [사진 01] 자리마다 같은 번호의 사진 파일을 올려요. 네이버 블로그·카페는 붙여 넣은 사진이 안 보일 수 있어 사진은 파일로 올려야 해요. 티스토리는 한 번에 10장씩, Velog는 한 장씩 올라가요.
      </p>
    </div>
  );
}

/** 사진을 JPEG 파일로 (WebP는 JPEG로 바꾼다: 올리기에서 WebP를 받지 않는 곳이 있다).
 *  글에서 다듬은 사진이면 원본에 돌리기·자르기·색을 구워 새 JPEG로 */
async function asJpeg(url: string, edit?: PhotoEdit): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`photo ${r.status}`);
  const blob = await r.blob();
  const head = new Uint8Array(await blob.slice(0, 3).arrayBuffer());
  if (!edit && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return new Uint8Array(await blob.arrayBuffer());
  const bmp = await createImageBitmap(blob);
  let c: HTMLCanvasElement;
  if (edit) c = bake(bmp, edit);
  else {
    c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
  }
  bmp.close();
  const out = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/jpeg', 0.92));
  return new Uint8Array(await out.arrayBuffer());
}
