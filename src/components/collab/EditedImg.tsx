'use client';
// 다듬은 사진 보여 주기: 원본 그림 하나에 CSS로 돌리기·자르기·색을 입힌다 (새 파일을 만들지 않는다).
// 자른 모양의 틀(.ph-ed) 안에 돌린 사진 크기의 판(.ph-ed-in)을 밀어 넣고, 그 판 안에서 그림을 돌린다
import type { CSSProperties } from 'react';
import { cssFilter, outSize, type PhotoEdit } from '@/lib/photo-edit';

export default function EditedImg({ src, w, h, edit, alt = '', loading }: { src: string; w: number; h: number; edit?: PhotoEdit | null; alt?: string; loading?: 'lazy' | 'eager' }) {
  // 그림이 오기 전에도 자리를 잡게 비율을 넘긴다 (쓰는 칸은 이 비율로 높이를 정해, 늦게 온 그림이 글을 밀어내지 않는다)
  const ar = w > 0 && h > 0 ? w / h : undefined;
  if (!edit) return <img src={src} alt={alt} width={w} height={h} loading={loading} style={{ '--ar': ar } as CSSProperties} />;
  const filter = cssFilter(edit) || undefined;
  if (!edit.rot && !edit.crop) return <img src={src} alt={alt} width={w} height={h} loading={loading} style={{ filter, '--ar': ar } as CSSProperties} />;
  const o = outSize(w, h, edit);
  const c = edit.crop ?? [0, 0, 1, 1];
  return (
    <span className="ph-ed" role="img" aria-label={alt || undefined} style={{ aspectRatio: `${o.w} / ${o.h}`, '--ar': o.w / o.h } as CSSProperties}>
      <span className="ph-ed-in" style={{ width: `${100 / c[2]}%`, height: `${100 / c[3]}%`, left: `${(-c[0] / c[2]) * 100}%`, top: `${(-c[1] / c[3]) * 100}%` }}>
        <img src={src} alt="" loading={loading} className={edit.rot % 180 ? 'is-side' : undefined} style={{ filter, transform: `translate(-50%, -50%) rotate(${edit.rot}deg)` }} />
      </span>
    </span>
  );
}
