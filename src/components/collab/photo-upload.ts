// 사진 한 장 올리기: 사진첩과 여행기 쓰기 화면이 같이 쓴다.
// 브라우저가 먼저 줄여서(사진 정보는 떼고) 보낸다. 다 올라가거나 다듬으면 'sdt:photo' 소식을 내서, 같은 화면의 사진첩·여행기가 바로 받는다.
import type { Photo } from '@/lib/types';
import { encode, fit, preparePhoto } from '@/lib/photo-prep';
import { bake, encodeEdit, isEdited, type PhotoEdit } from '@/lib/photo-edit';

export const PHOTO_EVENT = 'sdt:photo';

/** 사진 고르는 칸의 accept. 확장자(.heic 등)를 섞으면 '모든 파일'로 바꿔 파일 앱을 여는 안드로이드 브라우저가 있어 이것만 쓴다 (HEIC도 image/*에 든다) */
export const PHOTO_ACCEPT = 'image/*';

export const isImageFile = (f: File) => /^image\//.test(f.type) || /\.(hei[cf]|jpe?g|png|webp)$/i.test(f.name);

/** onThumb: 줄인 작은 사진을 올리기 전에 먼저 받는다 (올리는 동안 그 자리에 보여 주기) */
export async function sendPhoto(planId: string, file: File, name: string, onThumb?: (thumb: Blob) => void): Promise<Photo> {
  const p = await preparePhoto(file);
  onThumb?.(p.thumb);
  const fd = new FormData();
  fd.set('full', p.full, 'full');
  fd.set('thumb', p.thumb, 'thumb');
  fd.set('w', String(p.w));
  fd.set('h', String(p.h));
  if (p.takenAt) fd.set('takenAt', String(p.takenAt));
  if (p.lat != null && p.lng != null) {
    fd.set('lat', String(p.lat));
    fd.set('lng', String(p.lng));
  }
  fd.set('authorName', name);
  const r = await fetch(`/api/p/${planId}/photos`, { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '올리지 못했어요');
  window.dispatchEvent(new CustomEvent<Photo>(PHOTO_EVENT, { detail: j.photo }));
  return j.photo;
}

/** 사진첩 사진 다듬기: 원본에서 다듬어 구운 큰·작은 사진을 보낸다. edit가 없으면 원본으로 되돌린다.
 *  원본에서 매번 새로 구우므로 여러 번 고쳐도 화질이 깎이지 않는다 */
export async function sendEdit(planId: string, p: Photo, edit: PhotoEdit | null): Promise<Photo> {
  const fd = new FormData();
  if (isEdited(edit)) {
    const r = await fetch((p.orig ?? p).src);
    if (!r.ok) throw new Error('원본 사진을 받지 못했어요');
    const bmp = await createImageBitmap(await r.blob());
    const big = bake(bmp, edit!);
    bmp.close();
    const [full, thumb] = await Promise.all([encode(big, 0.85), encode(fit(big, 480), 0.78)]);
    fd.set('full', full, 'full');
    fd.set('thumb', thumb, 'thumb');
    fd.set('w', String(big.width));
    fd.set('h', String(big.height));
    fd.set('edit', encodeEdit(edit!));
  }
  const r = await fetch(`/api/p/${planId}/photos/${p.id}`, { method: 'PUT', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '저장하지 못했어요');
  window.dispatchEvent(new CustomEvent<Photo>(PHOTO_EVENT, { detail: j.photo }));
  return j.photo;
}

/** 같은 화면 어디서 올리거나 다듬은 사진이든 받는다 */
export function onPhotoChange(put: (p: Photo) => void) {
  const h = (e: Event) => put((e as CustomEvent<Photo>).detail);
  window.addEventListener(PHOTO_EVENT, h);
  return () => window.removeEventListener(PHOTO_EVENT, h);
}

/** 목록에 사진 꽂기: 이미 있으면 새 것으로 바꾼다 (다듬은 사진) */
export const withPhoto = (list: Photo[], p: Photo) => (list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [...list, p]);
