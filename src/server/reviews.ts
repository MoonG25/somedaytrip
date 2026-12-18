// 여행기: 한 계획에 사람마다 한 편. Postgres reviews 테이블, DATABASE_URL이 없으면(개발·테스트) JSON 파일.
// 쓴 사람의 쿠키 값(authorId)은 고치기·지우기 권한이라 화면에 넘기지 않는다.
import 'server-only';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import type { Review } from '@/lib/types';

export interface ReviewRow {
  id: string;
  planId: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export const REVIEW_TITLE_MAX = 80;
export const REVIEW_BODY_MAX = 30_000;

export interface ReviewDb {
  list(planId: string): Promise<ReviewRow[]>;
  byAuthor(planId: string, authorIds: string[]): Promise<ReviewRow | null>;
  get(planId: string, id: string): Promise<ReviewRow | null>;
  save(r: ReviewRow): Promise<void>;
  remove(planId: string, id: string): Promise<void>;
}

const dataDir = () => process.env.SDT_DATA_DIR || path.join(process.cwd(), '.data');

class FileReviewDb implements ReviewDb {
  private file = path.join(dataDir(), 'reviews.json');
  private chain: Promise<unknown> = Promise.resolve();
  private async load(): Promise<Record<string, ReviewRow[]>> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8'));
    } catch {
      return {};
    }
  }
  private write(fn: (db: Record<string, ReviewRow[]>) => void) {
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
    return [...((await this.load())[planId] || [])].sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async byAuthor(planId: string, ids: string[]) {
    return (await this.list(planId)).find((r) => ids.includes(r.authorId)) ?? null;
  }
  async get(planId: string, id: string) {
    return (await this.list(planId)).find((r) => r.id === id) ?? null;
  }
  save(r: ReviewRow) {
    return this.write((db) => void (db[r.planId] = [...(db[r.planId] || []).filter((x) => x.id !== r.id), r]));
  }
  remove(planId: string, id: string) {
    return this.write((db) => void (db[planId] = (db[planId] || []).filter((x) => x.id !== id)));
  }
}

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const toRow = (x: R): ReviewRow => ({
  id: x.id,
  planId: x.plan_id,
  authorId: x.author_id,
  authorName: x.author_name,
  title: x.title,
  body: x.body,
  createdAt: new Date(x.created_at).getTime(),
  updatedAt: new Date(x.updated_at).getTime(),
});

class PgReviewDb implements ReviewDb {
  private sql: postgres.Sql;
  constructor(url: string) {
    this.sql = postgres(url, { prepare: false, max: 3, idle_timeout: 20 });
  }
  async list(planId: string) {
    return (await this.sql`select * from reviews where plan_id = ${planId} order by updated_at desc`).map(toRow);
  }
  async byAuthor(planId: string, ids: string[]) {
    if (!ids.length) return null;
    const [r] = await this.sql`select * from reviews where plan_id = ${planId} and author_id = any(${ids}) order by updated_at desc limit 1`;
    return r ? toRow(r) : null;
  }
  async get(planId: string, id: string) {
    const [r] = await this.sql`select * from reviews where plan_id = ${planId} and id = ${id}`;
    return r ? toRow(r) : null;
  }
  async save(r: ReviewRow) {
    await this.sql`insert into reviews (id, plan_id, author_id, author_name, title, body, created_at, updated_at)
      values (${r.id}, ${r.planId}, ${r.authorId}, ${r.authorName}, ${r.title}, ${r.body}, ${new Date(r.createdAt)}, ${new Date(r.updatedAt)})
      on conflict (id) do update set author_id = excluded.author_id, author_name = excluded.author_name, title = excluded.title, body = excluded.body, updated_at = excluded.updated_at`;
  }
  async remove(planId: string, id: string) {
    await this.sql`delete from reviews where plan_id = ${planId} and id = ${id}`;
  }
}

declare global {
  var __sdtReviews: ReviewDb | undefined;
}

export function reviewDb(): ReviewDb {
  globalThis.__sdtReviews ??= process.env.DATABASE_URL ? new PgReviewDb(process.env.DATABASE_URL) : new FileReviewDb();
  return globalThis.__sdtReviews;
}

/** 기장이 쓴 여행기의 쓴 사람 값. 브라우저 쿠키가 아니라 "이 계획의 기장"에 묶어서,
 *  기장으로 들어온 기기(비밀번호·계정)면 어디서든 자기 글로 알아보고 고친다 */
export const captainAuthor = (planId: string) => `o:${planId}`;

/** 여행기에서 "나"로 치는 값들: 이 브라우저·계정, 기장이면 기장 글까지 */
export const reviewAuthors = (me: string[], planId: string, owner: boolean) => (owner ? [...me, captainAuthor(planId)] : me);

/** 화면에 넘기는 모양 (쓴 사람 쿠키 값 대신 '내 글' 표시만) */
export function toReview(r: ReviewRow, me: string[] = []): Review {
  return {
    id: r.id,
    authorName: r.authorName,
    title: r.title,
    body: r.body,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    ...(me.includes(r.authorId) ? { mine: true } : {}),
  };
}
