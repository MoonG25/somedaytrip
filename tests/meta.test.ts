// 일정 밖 제안: 예산(담당·예약) · 계획 정보 · 링크. 승객이 보내고 기장이 반영해야 바뀐다
import { beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FileRepo } from '../src/server/repo';
import { cleanInfo, cleanMeta } from '../src/lib/clean';
import { diffBudget, metaText } from '../src/lib/meta';
import type { MetaOp } from '../src/lib/types';

const info = cleanInfo({ title: '테스트', place: '도쿄', days: 3, travelers: 2, ownerName: '기장', budgetItems: [{ name: '항공', amount: 500000, per: 'person' }] });
const send = (r: FileRepo, id: string, meta: MetaOp[], authorId = 'g') => r.propose(id, { authorId, authorName: '민지', title: '', message: '', baseVersion: 1, ops: [], meta });

describe('일정 밖 제안', () => {
  let r: FileRepo;
  let id: string;
  let token: string;
  beforeEach(async () => {
    r = new FileRepo(mkdtempSync(path.join(tmpdir(), 'sdt-')));
    const c = await r.create(info, [], 'pass1234');
    id = c.bundle.plan.id;
    token = c.token;
  });

  it('예전 예산 줄에도 id가 붙어 나온다', async () => {
    const b = (await r.get(id))!;
    expect(b.plan.budgetItems[0].id).toBeTruthy();
  });

  it('승객의 예산 추가는 기장이 반영해야 들어간다 (담당·예약 함께)', async () => {
    const pr = await send(r, id, [{ type: 'budget-add', item: { name: '하코네 숙소', amount: 355196, per: 'group', who: '민지', booked: true } }]);
    expect((await r.get(id))!.plan.budgetItems).toHaveLength(1);
    expect(pr.title).toContain('하코네 숙소');
    await r.decideMeta(id, token, pr.no, 0, 'accept');
    const b = (await r.get(id))!;
    expect(b.plan.budgetItems).toHaveLength(2);
    expect(b.plan.budgetItems[1]).toMatchObject({ name: '하코네 숙소', who: '민지', booked: true, per: 'group' });
    expect(b.plan.budget['하코네 숙소']).toBe(177598);
    expect(b.proposals[0].status).toBe('accepted');
  });

  it('예산 줄 고치기·지우기 · 거절하면 그대로', async () => {
    const row = (await r.get(id))!.plan.budgetItems[0];
    const upd = diffBudget(row, { ...row, who: '준호', booked: true })!;
    expect(metaText(upd)).toContain('담당 준호');
    const pr = await send(r, id, [upd, { type: 'budget-remove', id: row.id!, before: row }]);
    await r.decideMeta(id, token, pr.no, 1, 'reject');
    await r.decideMeta(id, token, pr.no, 0, 'accept');
    const b = (await r.get(id))!;
    expect(b.plan.budgetItems[0]).toMatchObject({ name: '항공', who: '준호', booked: true });
    expect(b.proposals[0].status).toBe('partial');
  });

  it('계획 정보: 기간이 줄면 넘치는 날 일정은 날짜 미정으로', async () => {
    await r.applyDirect(id, token, [{ type: 'add', item: { id: 'x', day: 3, time: '', title: '셋째 날', en: '', kind: 'see', place: null, memo: '', cost: null, order: 0 } }]);
    const pr = await send(r, id, [
      { type: 'info', field: 'days', before: 3, after: 2 },
      { type: 'info', field: 'target', before: null, after: '2026-12-06' },
    ]);
    await r.decide(id, token, pr.no, 'accept', '');
    const b = (await r.get(id))!;
    expect(b.plan.days).toBe(2);
    expect(b.plan.target).toBe('2026-12-06');
    expect(b.items[0].day).toBeNull();
  });

  it('링크 제안 · 철회', async () => {
    const pr = await send(r, id, [{ type: 'link-add', link: { url: 'https://maps.app.goo.gl/abc', label: '맛집' } }]);
    await expect(r.withdrawMeta(id, pr.no, 0, ['other'])).rejects.toThrow();
    await r.withdrawMeta(id, pr.no, 0, ['g']);
    expect((await r.get(id))!.proposals[0].status).toBe('withdrawn');
  });

  it('지워진 예산 줄을 고치자는 제안은 반영할 수 없다', async () => {
    const pr = await send(r, id, [{ type: 'budget-update', id: 'nope', before: { amount: 1 }, after: { amount: 2 } }]);
    await expect(r.decideMeta(id, token, pr.no, 0, 'accept')).rejects.toThrow(/지워진/);
  });

  it('승객은 반영할 수 없다', async () => {
    const pr = await send(r, id, [{ type: 'info', field: 'title', before: '테스트', after: '새 이름' }]);
    await expect(r.decideMeta(id, 'bad', pr.no, 0, 'accept')).rejects.toThrow(/기장/);
  });

  it('브라우저에서 온 값을 다듬는다', () => {
    expect(cleanMeta([{ type: 'info', field: 'secret', after: 1 }, { type: 'link-add', link: { url: 'javascript:alert(1)' } }, { type: 'budget-add', item: { name: '' } }])).toEqual([]);
    expect(cleanMeta([{ type: 'info', field: 'days', before: 3, after: 999 }])[0]).toMatchObject({ after: 60 });
  });
});
