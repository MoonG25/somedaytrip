'use server';
// 서버 액션: 화면에서 부르는 모든 쓰기. 섬데트는 회원제라 쓰기는 로그인한 계정만, 기장 일은 기장 계정만 (확인은 여기 서버에서).
import { revalidatePath } from 'next/cache';
import type { BudgetItem, Bundle, Item, MetaOp, Op, PlanInfo } from '@/lib/types';
import { cleanItem } from '@/lib/clean';
import { repo, users, RepoError, isRepoError } from '@/server';
import { authorIds, clearOwnerToken, currentUser, member, ownerToken, savedMine, setOwnerToken, setSavedMine } from '@/server/auth';
import { uid } from '@/server/secret';
import { blobs, photoDb, photoFiles } from '@/server/photos';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { allow } from '@/server/limit';
import { notifyDecided, notifyProposal } from '@/server/notify';
import { describeOps } from '@/lib/proposals';
import { describeMeta } from '@/lib/meta';
import type { ChecklistOp } from '@/server/repo';

export type Result<T = null> = { ok: true; data: T } | { ok: false; error: string; code?: string };

async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (isRepoError(e)) return { ok: false, error: e.message, code: e.code };
    console.error(e);
    return { ok: false, error: '처리하지 못했어요. 잠시 뒤 다시 해 주세요' };
  }
}

const touch = (id: string) => {
  revalidatePath(`/p/${id}`, 'layout');
  revalidatePath('/');
  revalidatePath('/sitemap.xml');
};

/** 계정이 이 계획의 기장인지 */
async function accountOwner(id: string) {
  const u = await currentUser();
  return u && (await users().owners(id)).includes(u.id) ? u : null;
}

/** 기장 일에 쓰는 내부 열쇠. 기장 계정으로 로그인했을 때만 내준다 (쿠키에 없거나 풀렸으면 새로 받아 둔다) */
async function token(id: string) {
  if (!(await accountOwner(id))) throw new RepoError((await currentUser()) ? '기장만 할 수 있어요' : '기장 계정으로 로그인해 주세요', 'forbidden');
  const t = await ownerToken(id);
  if (t && (await repo().checkToken(id, t))) return t;
  const fresh = await repo().grant(id);
  await setOwnerToken(id, fresh, true);
  return fresh;
}

export async function createPlan(input: { info: PlanInfo; items: Item[]; copyFrom?: string }) {
  return run(async () => {
    let items = input.items;
    if (input.copyFrom) {
      // 복사: 원본의 일정을 새 id로 가져온다 (원본은 공개 계획이어야 한다)
      const src = await repo().get(input.copyFrom);
      if (!src || src.plan.visibility !== 'public') throw new RepoError('복사할 수 없는 계획이에요', 'forbidden');
      items = src.items.map((i) => ({ ...i, id: uid(8) }));
    }
    // 계획을 만든 계정이 기장이다. 저장소는 계획마다 비밀번호를 두지만, 아무도 모르는 값을 넣어 쓰지 않는다
    const user = await currentUser();
    if (!user) throw new RepoError('로그인하면 발권할 수 있어요', 'forbidden');
    const info = { ...input.info, ownerName: String(input.info.ownerName || '').trim() || user.nick };
    const { bundle, token: t } = await repo().create(info, items.map(cleanItem), uid(24), input.copyFrom ? { copiedFrom: input.copyFrom } : {});
    await setOwnerToken(bundle.plan.id, t, true);
    await users().link(user.id, bundle.plan.id, 'owner');
    touch(bundle.plan.id);
    return { id: bundle.plan.id, slug: bundle.plan.slug };
  });
}

/** 탑승권을 내 지갑(계정)에 저장: 링크로 들어온 계획에 참가한다 (기장인 계획은 기장 그대로) */
export async function saveTicket(id: string) {
  return run(async () => {
    const u = await currentUser();
    if (!u) throw new RepoError('로그인이 필요해요', 'forbidden');
    if (!(await repo().get(id))) throw new RepoError('계획을 찾을 수 없어요', 'not_found');
    const owner = (await users().owners(id)).includes(u.id);
    await users().link(u.id, id, owner ? 'owner' : 'member');
    return { role: owner ? 'owner' : 'member' };
  });
}

/** 지갑에서 빼기 (기장인 계획은 뺄 수 없다). 이 브라우저의 쿠키 백업에서도 지운다 */
export async function unsaveTicket(id: string) {
  return run(async () => {
    const u = await currentUser();
    if (!u) throw new RepoError('로그인이 필요해요', 'forbidden');
    if ((await users().owners(id)).includes(u.id)) throw new RepoError('기장인 계획은 지갑에서 뺄 수 없어요', 'invalid');
    await users().unlink(u.id, id);
    await setSavedMine((await savedMine()).filter((x) => x !== id));
    return null;
  });
}

export async function updatePlan(id: string, info: PlanInfo) {
  return run(async () => {
    const plan = await repo().updateInfo(id, await token(id), info);
    touch(id);
    return { slug: plan.slug };
  });
}

/** 예산만 고치기 (기장): 화면에서 바로. 지금 저장된 계획 정보에 예산·인원만 바꿔 끼운다 */
export async function setBudget(id: string, budgetItems: BudgetItem[], travelers: number) {
  return run(async () => {
    const b = await repo().get(id);
    if (!b) throw new RepoError('계획을 찾을 수 없어요', 'not_found');
    const { id: _i, slug: _s, version: _v, createdAt: _c, updatedAt: _u, sample: _x, copiedFrom: _f, ...info } = b.plan;
    const plan = await repo().updateInfo(id, await token(id), { ...info, budgetItems, travelers } as PlanInfo);
    touch(id);
    return { budget: plan.budget, travelers: plan.travelers };
  });
}

/** 체크리스트는 참가한 모두의 것 (로그인한 누구나). 장난·도배를 막으려고 IP당 1분에 60번까지 */
async function checklistLimit(id: string) {
  await member();
  const ip = ((await headers()).get('x-forwarded-for') || 'local').split(',')[0].trim();
  if (!allow(`ck:${ip}:${id}`, 60, 60_000)) throw new RepoError('너무 빠르게 고치고 있어요. 잠시 뒤에 다시 해 주세요', 'limited');
}

export async function setCheck(id: string, index: number, done: boolean, text?: string) {
  return run(async () => {
    await checklistLimit(id);
    await repo().setCheck(id, Number(index), !!done, text == null ? undefined : String(text));
    touch(id);
    return null;
  });
}

/** 준비물 더하기·지우기·고치기 (누구나) */
export async function editChecklist(id: string, op: ChecklistOp) {
  return run(async () => {
    await checklistLimit(id);
    await repo().editChecklist(id, op);
    touch(id);
    return null;
  });
}

export async function applyDirect(id: string, ops: Op[]) {
  return run(async () => {
    await repo().applyDirect(id, await token(id), ops);
    touch(id);
    return null;
  });
}

export async function propose(id: string, p: { authorName: string; title: string; message: string; baseVersion: number; ops: Op[]; meta?: MetaOp[] }) {
  return run(async () => {
    // 제안은 회원만: 쓴 사람은 계정 (기기가 달라도 같은 사람)
    const u = await member();
    const pr = await repo().propose(id, { ...p, authorId: `u:${u.id}`, authorName: u.nick });
    await users().link(u.id, id, 'member');
    touch(id);
    const summary = [pr.ops.length ? describeOps(pr.ops, []) : '', pr.meta?.length ? describeMeta(pr.meta) : ''].filter(Boolean).join(', ');
    after(() => notifyProposal(id, pr.no, pr.authorName, summary).catch((e) => console.error('[notify]', e)));
    return { no: pr.no };
  });
}

export async function decide(id: string, no: number, decision: 'accept' | 'reject', note: string, skipConflicts = false) {
  return run(async () => {
    const pr = await repo().decide(id, await token(id), Number(no), decision === 'accept' ? 'accept' : 'reject', String(note ?? ''), !!skipConflicts);
    touch(id);
    const all: { state?: string }[] = [...pr.ops, ...(pr.meta || [])];
    const acc = all.filter((o) => o.state === 'accepted' || o.state === 'superseded').length;
    after(() => notifyDecided(id, [pr.authorId], acc, all.length - acc).catch((e) => console.error('[notify]', e)));
    return { status: pr.status };
  });
}

export async function rejectAll(id: string, note: string) {
  return run(async () => {
    const n = await repo().rejectAllOpen(id, await token(id), String(note ?? ''));
    touch(id);
    return { n };
  });
}

export async function withdraw(id: string, no: number) {
  return run(async () => {
    const ids = await authorIds();
    if (!ids.length) throw new RepoError('제안한 사람만 철회할 수 있어요', 'forbidden');
    await repo().withdraw(id, Number(no), ids);
    touch(id);
    return null;
  });
}

/** 일정 위에서 변경 하나씩 반영·거절 (기장) */
export async function decideOps(id: string, list: { no: number; index: number; decision: 'accept' | 'reject' | 'supersede' }[], force = false) {
  return run(async () => {
    const clean = (Array.isArray(list) ? list : []).slice(0, 100).map((d) => ({
      no: Number(d.no),
      index: Number(d.index),
      decision: d.decision === 'accept' ? ('accept' as const) : d.decision === 'supersede' ? ('supersede' as const) : ('reject' as const),
    }));
    const r = await repo().decideOps(id, await token(id), clean, !!force);
    touch(id);
    // 제안한 사람(계정)에게 알림: 결정한 변경의 제안 작성자들
    const b = await repo().get(id);
    const authors = clean.filter((d) => d.decision !== 'supersede').map((d) => b?.proposals.find((x) => x.no === d.no)?.authorId).filter(Boolean) as string[];
    after(() => notifyDecided(id, authors, r.accepted, r.rejected).catch((e) => console.error('[notify]', e)));
    return r;
  });
}

/** 예산·계획 정보·링크 제안 하나 반영·거절 (기장) */
export async function decideMeta(id: string, no: number, index: number, decision: 'accept' | 'reject') {
  return run(async () => {
    await repo().decideMeta(id, await token(id), Number(no), Number(index), decision === 'accept' ? 'accept' : 'reject');
    touch(id);
    const pr = (await repo().get(id))?.proposals.find((x) => x.no === Number(no));
    if (pr) after(() => notifyDecided(id, [pr.authorId], decision === 'accept' ? 1 : 0, decision === 'accept' ? 0 : 1).catch((e) => console.error('[notify]', e)));
    return null;
  });
}

/** 내가 낸 예산·정보·링크 제안 하나 철회 (승객) */
export async function withdrawMeta(id: string, no: number, index: number) {
  return run(async () => {
    const ids = await authorIds();
    if (!ids.length) throw new RepoError('제안한 사람만 철회할 수 있어요', 'forbidden');
    await repo().withdrawMeta(id, Number(no), Number(index), ids);
    touch(id);
    return null;
  });
}

/** 내가 낸 변경 하나 철회 (승객) */
export async function withdrawOp(id: string, no: number, index: number) {
  return run(async () => {
    const ids = await authorIds();
    if (!ids.length) throw new RepoError('제안한 사람만 철회할 수 있어요', 'forbidden');
    await repo().withdrawOp(id, Number(no), Number(index), ids);
    touch(id);
    return null;
  });
}

export async function deletePlan(id: string) {
  return run(async () => {
    const shots = await photoDb().list(id);
    await repo().remove(id, await token(id));
    // 사진 정보는 계획과 함께 지워진다(FK). 파일도 지운다
    await blobs()
      .remove(shots.flatMap(photoFiles))
      .catch((e) => console.error('[photo]', e));
    if (!process.env.DATABASE_URL) for (const x of shots) await photoDb().remove(id, x.id);
    await users().forgetPlan(id);
    await clearOwnerToken(id);
    touch(id);
    return null;
  });
}

/** 링크 새로 만들기: 새 id로 옮기고, 기장 쿠키도 새 id로 옮긴다 */
export async function rekeyPlan(id: string) {
  return run(async () => {
    const t = await token(id);
    const next = await repo().rekey(id, t);
    await users().renamePlan(id, next);
    await setOwnerToken(next, t, true);
    await clearOwnerToken(id);
    touch(id);
    touch(next);
    const b = await repo().get(next);
    return { id: next, slug: b?.plan.slug ?? '' };
  });
}

/** "내 계획": 이 브라우저가 기억하는 계획 id들 → 계획 묶음 (일정 수만 필요해서 가볍게) */
