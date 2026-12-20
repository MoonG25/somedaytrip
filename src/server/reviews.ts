// 여행기: 한 계획에 사람마다 한 편. Postgres reviews 테이블, DATABASE_URL이 없으면(개발·테스트) JSON 파일.
// 임시저장(draft)은 쓴 사람만 본다: 발행하면 title·body로 옮긴다. 한 번도 발행하지 않은 글(published = false)은 남의 목록에 없다.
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
  /** 임시저장: 고치는 중인 글 (발행 전) */
  draft?: ReviewDraft | null;
  /** 한 번이라도 발행했는지 (예전 글·파일에 없으면 발행한 글) */
  published?: boolean;
}
export interface ReviewDraft {
  title: string;
  body: string;
  at: number;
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
  draft: x.draft && typeof x.draft.body === 'string' ? { title: String(x.draft.title ?? ''), body: x.draft.body, at: Number(x.draft.at) || 0 } : null,
  published: x.published !== false,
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
    const draft = r.draft ? this.sql.json({ title: r.draft.title, body: r.draft.body, at: r.draft.at } as never) : null;
    await this.sql`insert into reviews (id, plan_id, author_id, author_name, title, body, created_at, updated_at, draft, published)
      values (${r.id}, ${r.planId}, ${r.authorId}, ${r.authorName}, ${r.title}, ${r.body}, ${new Date(r.createdAt)}, ${new Date(r.updatedAt)}, ${draft}, ${r.published !== false})
      on conflict (id) do update set author_id = excluded.author_id, author_name = excluded.author_name, title = excluded.title, body = excluded.body,
        updated_at = excluded.updated_at, draft = excluded.draft, published = excluded.published`;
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

/** 회원제 전에 기장 글로 남긴 여행기의 쓴 사람 값 ('o:<계획 id>'). 기장 계정이 다시 저장하면 계정 글로 옮긴다 */
export const legacyCaptainAuthor = (planId: string) => `o:${planId}`;

/** 여행기에서 "나"로 치는 값들: 내 계정, 기장이면 옛 기장 글까지 */
export const reviewAuthors = (me: string[], planId: string, owner: boolean) => (owner ? [...me, legacyCaptainAuthor(planId)] : me);

/** 보는 사람에게 보이는 글인지: 발행한 글, 또는 내 글 (임시저장만 한 글도) */
export const visibleTo = (r: ReviewRow, me: string[]) => r.published !== false || me.includes(r.authorId);

/** 화면에 넘기는 모양 (쓴 사람 쿠키 값 대신 '내 글' 표시만). 임시저장은 쓴 사람에게만 */
export function toReview(r: ReviewRow, me: string[] = []): Review {
  const mine = me.includes(r.authorId);
  return {
    id: r.id,
    authorName: r.authorName,
    title: r.title,
    body: r.body,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    ...(mine ? { mine: true } : {}),
    ...(r.published === false ? { published: false } : {}),
    ...(mine && r.draft ? { draft: r.draft } : {}),
  };
}
