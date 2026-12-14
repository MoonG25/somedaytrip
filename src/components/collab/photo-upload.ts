// 사진 한 장 올리기: 사진첩과 여행기 쓰기 화면이 같이 쓴다.
// 브라우저가 먼저 줄여서(사진 정보는 떼고) 보낸다. 다 올라가면 'sdt:photo' 소식을 내서, 같은 화면의 사진첩·여행기가 바로 받는다.
import type { Photo } from '@/lib/types';
import { preparePhoto } from '@/lib/photo-prep';

export const PHOTO_EVENT = 'sdt:photo';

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

/** 같은 화면 어디서 올린 사진이든 받는다 (이미 있는 사진은 건너뛴다) */
export function onPhotoAdded(add: (p: Photo) => void) {
  const h = (e: Event) => add((e as CustomEvent<Photo>).detail);
  window.addEventListener(PHOTO_EVENT, h);
  return () => window.removeEventListener(PHOTO_EVENT, h);
}

export const withPhoto = (list: Photo[], p: Photo) => (list.some((x) => x.id === p.id) ? list : [...list, p]);
