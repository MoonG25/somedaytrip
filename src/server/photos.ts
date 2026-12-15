// 여행 사진첩: 사진 파일과 사진 정보.
//  - 파일: Supabase Storage(photos 버킷, 무료 1GB). 키가 없으면(개발·테스트) 데이터 폴더에 두고 /api/photo로 보여 준다
//  - 정보: Postgres photos 테이블. DATABASE_URL이 없으면 JSON 파일
// 업로드·삭제는 서버만 한다 (service role 키는 서버 환경 변수에만 있다).
import 'server-only';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import type { Item, Photo } from '@/lib/types';
import { sha256 } from './secret';

/** 다듬은 사진의 원본: 파일 키·크기와 다듬은 값(photo-edit의 encodeEdit 꼴) */
export interface PhotoOrig {
  e: string;
  src: string;
  thumb: string;
  w: number;
  h: number;
}

/** 저장소 안의 사진 한 장 (올린 사람의 쿠키 값 포함, 화면에 그대로 넘기지 않는다).
 *  다듬었으면 src·thumb·w·h는 다듬어 구운 사진이고, 원본은 edit에 */
export interface PhotoRow extends Omit<Photo, 'src' | 'thumb' | 'author' | 'edit' | 'orig'> {
  planId: string;
  src: string;
  thumb: string;
  authorId: string;
  edit?: PhotoOrig | null;
}

/** 사진 파일 바꾸기: 다듬은 사진으로(edit 있음) 또는 원본으로 되돌리기(edit null) */
export type PhotoImage = Pick<PhotoRow, 'src' | 'thumb' | 'w' | 'h'> & { edit: PhotoOrig | null };

export const PHOTO_MAX = 400;

/* ---------- 파일 ---------- */

interface Blobs {
  put(key: string, body: Uint8Array, type: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
  url(key: string): string;
}

class StorageBlobs implements Blobs {
  constructor(
    private base: string,
    private key: string
  ) {}
  async put(k: string, body: Uint8Array, type: string) {
    const r = await fetch(`${this.base}/storage/v1/object/photos/${k}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.key}`, apikey: this.key, 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable', 'x-upsert': 'false' },
      body: body as BodyInit,
    });
    if (!r.ok) throw new Error(`storage ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }
  async remove(keys: string[]) {
    if (!keys.length) return;
    await fetch(`${this.base}/storage/v1/object/photos`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.key}`, apikey: this.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: keys }),
    });
  }
  url(k: string) {
    return `${this.base}/storage/v1/object/public/photos/${k}`;
  }
}

class LocalBlobs implements Blobs {
  constructor(private dir: string) {}
  async put(k: string, body: Uint8Array) {
    const f = path.join(this.dir, path.basename(k));
    await mkdir(this.dir, { recursive: true });
    await writeFile(f, body);
  }
  async remove(keys: string[]) {
    await Promise.all(keys.map((k) => rm(path.join(this.dir, path.basename(k)), { force: true })));
  }
  url(k: string) {
    return `/api/photo/${path.basename(k)}`;
  }
  read(name: string) {
    return readFile(path.join(this.dir, path.basename(name)));
  }
}

const dataDir = () => process.env.SDT_DATA_DIR || path.join(process.cwd(), '.data');

declare global {
  var __sdtBlobs: Blobs | undefined;
  var __sdtPhotos: PhotoDb | undefined;
}

export function blobs(): Blobs {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.replace(/^"|"$/g, '');
  globalThis.__sdtBlobs ??= url && key && process.env.DATABASE_URL ? new StorageBlobs(url, key) : new LocalBlobs(path.join(dataDir(), 'photos'));
  return globalThis.__sdtBlobs;
}

export const localBlobs = () => (blobs() instanceof LocalBlobs ? (blobs() as LocalBlobs) : null);

/* ---------- 정보 ---------- */

export interface PhotoDb {
  list(planId: string): Promise<PhotoRow[]>;
  count(planId: string): Promise<number>;
  add(p: PhotoRow): Promise<void>;
  get(planId: string, id: string): Promise<PhotoRow | null>;
  update(planId: string, id: string, patch: { caption: string }): Promise<void>;
  setImage(planId: string, id: string, img: PhotoImage): Promise<void>;
  remove(planId: string, id: string): Promise<void>;
}

class FilePhotoDb implements PhotoDb {
  private file = path.join(dataDir(), 'photos.json');
  private chain: Promise<unknown> = Promise.resolve();
  private async load(): Promise<Record<string, PhotoRow[]>> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8'));
    } catch {
      return {};
    }
  }
  private write(fn: (db: Record<string, PhotoRow[]>) => void) {
    const run = this.chain.then(async () => {
      const db = await this.load();
      fn(db);
      await mkdir(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      await writeFile(tmp, JSON.stringify(db));
      await rename(tmp, this.file);
    });
    this.chain = run.catch(() => {});
    return run;
  }
  async list(planId: string) {
    return (await this.load())[planId] || [];
  }
  async count(planId: string) {
    return (await this.list(planId)).length;
  }
  add(p: PhotoRow) {
    return this.write((db) => void (db[p.planId] = [...(db[p.planId] || []), p]));
  }
  async get(planId: string, id: string) {
    return (await this.list(planId)).find((x) => x.id === id) ?? null;
  }
  update(planId: string, id: string, patch: { caption: string }) {
    return this.write((db) => void (db[planId] = (db[planId] || []).map((x) => (x.id === id ? { ...x, ...patch } : x))));
  }
  setImage(planId: string, id: string, img: PhotoImage) {
    return this.write((db) => void (db[planId] = (db[planId] || []).map((x) => (x.id === id ? { ...x, ...img } : x))));
  }
  remove(planId: string, id: string) {
    return this.write((db) => void (db[planId] = (db[planId] || []).filter((x) => x.id !== id)));
  }
}

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ms = (v: unknown) => (v ? new Date(v as string).getTime() : null);
/** jsonb 칸(드라이버가 풀어 준 값이나 글자) → 원본 정보. 모양이 틀리면 없는 셈 */
const origOf = (v: unknown): PhotoOrig | null => {
  let o = v;
  if (typeof o === 'string') {
    try {
      o = JSON.parse(o);
    } catch {
      return null;
    }
  }
  const x = o as Partial<PhotoOrig> | null;
  return x && typeof x.e === 'string' && typeof x.src === 'string' && typeof x.thumb === 'string' && Number(x.w) > 0 && Number(x.h) > 0 ? { e: x.e, src: x.src, thumb: x.thumb, w: Number(x.w), h: Number(x.h) } : null;
};
const toRow = (x: R): PhotoRow => ({
  id: x.id,
  planId: x.plan_id,
  src: x.src,
  thumb: x.thumb,
  w: x.w,
  h: x.h,
  takenAt: ms(x.taken_at),
  lat: x.lat,
  lng: x.lng,
  place: x.place,
  caption: x.caption,
  holo: x.holo,
  authorId: x.author_id,
  authorName: x.author_name,
  createdAt: ms(x.created_at) ?? 0,
  edit: origOf(x.edit),
});

class PgPhotoDb implements PhotoDb {
  private sql: postgres.Sql;
  constructor(url: string) {
    this.sql = postgres(url, { prepare: false, max: 3, idle_timeout: 20 });
  }
  async list(planId: string) {
    return (await this.sql`select * from photos where plan_id = ${planId} order by coalesce(taken_at, created_at)`).map(toRow);
  }
  async count(planId: string) {
    const [r] = await this.sql`select count(*)::int as n from photos where plan_id = ${planId}`;
    return r.n as number;
  }
  async add(p: PhotoRow) {
    await this.sql`insert into photos (id, plan_id, src, thumb, w, h, taken_at, lat, lng, place, caption, holo, author_id, author_name, created_at)
      values (${p.id}, ${p.planId}, ${p.src}, ${p.thumb}, ${p.w}, ${p.h}, ${p.takenAt ? new Date(p.takenAt) : null}, ${p.lat}, ${p.lng}, ${p.place}, ${p.caption}, ${p.holo}, ${p.authorId}, ${p.authorName}, ${new Date(p.createdAt)})`;
  }
  async get(planId: string, id: string) {
    const [r] = await this.sql`select * from photos where plan_id = ${planId} and id = ${id}`;
    return r ? toRow(r) : null;
  }
  async update(planId: string, id: string, patch: { caption: string }) {
    await this.sql`update photos set caption = ${patch.caption} where plan_id = ${planId} and id = ${id}`;
  }
  async setImage(planId: string, id: string, img: PhotoImage) {
    const edit = img.edit ? JSON.stringify(img.edit) : null;
    await this.sql`update photos set src = ${img.src}, thumb = ${img.thumb}, w = ${img.w}, h = ${img.h}, edit = ${edit}::jsonb where plan_id = ${planId} and id = ${id}`;
  }
  async remove(planId: string, id: string) {
    await this.sql`delete from photos where plan_id = ${planId} and id = ${id}`;
  }
}

export function photoDb(): PhotoDb {
  globalThis.__sdtPhotos ??= process.env.DATABASE_URL ? new PgPhotoDb(process.env.DATABASE_URL) : new FilePhotoDb();
  return globalThis.__sdtPhotos;
}

/** 화면에 넘기는 모양: 파일 주소를 붙이고, 올린 사람 쿠키 값은 숨긴다 */
export function toPhoto(r: PhotoRow, me: string[] = []): Photo {
  const b = blobs();
  return {
    id: r.id,
    src: b.url(r.src),
    thumb: b.url(r.thumb),
    w: r.w,
    h: r.h,
    takenAt: r.takenAt,
    lat: r.lat,
    lng: r.lng,
    place: r.place,
    caption: r.caption,
    holo: r.holo,
    authorName: r.authorName,
    author: sha256(`sdt:${r.authorId}`).slice(0, 12),
    ...(me.includes(r.authorId) ? { mine: true } : {}),
    createdAt: r.createdAt,
    ...(r.edit ? { edit: r.edit.e, orig: { src: b.url(r.edit.src), thumb: b.url(r.edit.thumb), w: r.edit.w, h: r.edit.h } } : {}),
  };
}

/** 사진 한 장이 가진 파일 전부 (다듬었으면 원본까지) */
export const photoFiles = (r: PhotoRow) => [r.src, r.thumb, ...(r.edit ? [r.edit.src, r.edit.thumb] : [])];

/** 찍은 곳에서 가장 가까운 일정 장소 (600m 안) */
export function nearPlace(items: Item[], lat: number | null, lng: number | null) {
  if (lat == null || lng == null) return '';
  let best = '';
  let bestM = 600;
  for (const i of items) {
    if (!i.place) continue;
    const m = Math.hypot((i.place.lat - lat) * 111_000, (i.place.lng - lng) * 111_000 * Math.cos((lat * Math.PI) / 180));
    if (m < bestM) {
      bestM = m;
      best = i.place.name;
    }
  }
  return best;
}

/** 파일 머리로 형식 확인 (이름·Content-Type은 믿지 않는다) */
export function sniff(b: Uint8Array): 'image/webp' | 'image/jpeg' | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}
