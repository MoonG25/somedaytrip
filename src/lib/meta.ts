// 일정 밖의 제안(예산 · 계획 정보 · 링크)의 순수 로직.
// 일정 제안(proposals.ts)과 같은 모양: 승객이 보내고, 기장이 하나씩 반영·거절한다.
import type { BudgetItem, InfoField, MetaOp, PlanInfo, Proposal } from './types';
import { normalizeUrl } from './links';

export const INFO_LABEL: Record<InfoField, string> = { title: '이름', target: '출발일', days: '기간', travelers: '인원', why: '한 줄 소개' };
export const INFO_FIELDS = Object.keys(INFO_LABEL) as InfoField[];

const BUDGET_LABEL: Record<string, string> = { name: '이름', amount: '금액', per: '나눠 내기', who: '담당', booked: '예약' };

const won = (n: number) => `₩${Math.round(n).toLocaleString('ko-KR')}`;

/** 예전 예산 줄엔 id가 없다: 읽을 때 자리로 붙인다 (기장이 한 번 저장하면 그 id가 남는다) */
export const withBudgetIds = (items: BudgetItem[]): BudgetItem[] => items.map((b, i) => (b.id ? b : { ...b, id: `b${i}` }));

/** 두 예산 줄의 다른 칸만 */
export function diffBudget(before: BudgetItem, after: BudgetItem): MetaOp | null {
  const b: Partial<BudgetItem> = {};
  const a: Partial<BudgetItem> = {};
  for (const k of ['name', 'amount', 'per', 'who', 'booked'] as const) {
    const x = before[k] ?? (k === 'booked' ? false : k === 'who' ? '' : undefined);
    const y = after[k] ?? (k === 'booked' ? false : k === 'who' ? '' : undefined);
    if (x !== y) {
      (b as Record<string, unknown>)[k] = x;
      (a as Record<string, unknown>)[k] = y;
    }
  }
  return Object.keys(a).length ? { type: 'budget-update', id: before.id!, before: b, after: a } : null;
}

/** 칸 값 → 읽는 글 */
export function infoText(field: InfoField, v: unknown): string {
  if (v == null || v === '') return field === 'target' ? '언젠가' : '—';
  if (field === 'days') return `${v}일`;
  if (field === 'travelers') return `${v}명`;
  return String(v);
}

function budgetPatchText(p: Partial<BudgetItem>) {
  return Object.entries(p)
    .map(([k, v]) => {
      if (k === 'amount') return won(Number(v));
      if (k === 'per') return v === 'group' ? '다 같이' : '1인당';
      if (k === 'booked') return v ? '예약 끝' : '예약 전';
      if (k === 'who') return v ? `담당 ${v}` : '담당 없음';
      return String(v);
    })
    .join(' · ');
}

/** 한 줄 요약 */
export function metaText(op: MetaOp, budget: BudgetItem[] = []): string {
  if (op.type === 'budget-add') return `예산 '${op.item.name}' ${won(op.item.amount)} 추가${op.item.who ? ` (담당 ${op.item.who})` : ''}`;
  if (op.type === 'budget-remove') return `예산 '${op.before.name}' 삭제`;
  if (op.type === 'budget-update') {
    const name = op.after.name ?? budget.find((b) => b.id === op.id)?.name ?? op.before.name ?? '항목';
    return `예산 '${name}' ${Object.keys(op.after)
      .map((k) => BUDGET_LABEL[k])
      .join('·')} → ${budgetPatchText(op.after)}`;
  }
  if (op.type === 'info') return `${INFO_LABEL[op.field]}: ${infoText(op.field, op.before)} → ${infoText(op.field, op.after)}`;
  return `링크 '${op.link.label}' 추가`;
}

export const describeMeta = (ops: MetaOp[], budget: BudgetItem[] = []) =>
  ops
    .slice(0, 3)
    .map((o) => metaText(o, budget))
    .join(', ') + (ops.length > 3 ? ` 외 ${ops.length - 3}건` : '');

/** 이 변경을 반영한 계획 정보. 고칠 줄이 그 사이 지워졌으면 던진다 */
export function applyMeta(info: PlanInfo, op: MetaOp): PlanInfo {
  const budget = withBudgetIds(info.budgetItems);
  if (op.type === 'budget-add') {
    if (budget.length >= 20) throw new Error('예산 항목은 20개까지예요');
    let id = op.item.id || `b${Date.now().toString(36)}`;
    while (budget.some((b) => b.id === id)) id += 'x';
    return { ...info, budgetItems: [...budget, { ...op.item, id }] };
  }
  if (op.type === 'budget-update') {
    if (!budget.some((b) => b.id === op.id)) throw new Error('그 사이 지워진 예산 항목이에요');
    return { ...info, budgetItems: budget.map((b) => (b.id === op.id ? { ...b, ...op.after, id: b.id } : b)) };
  }
  if (op.type === 'budget-remove') return { ...info, budgetItems: budget.filter((b) => b.id !== op.id) };
  if (op.type === 'info') return { ...info, [op.field]: op.after };
  if (info.links.length >= 10) throw new Error('링크는 10개까지예요');
  if (info.links.some((l) => normalizeUrl(l.url) === normalizeUrl(op.link.url))) return info;
  return { ...info, links: [...info.links, op.link] };
}

/** 대기 중인 일정 밖 변경 (제안 번호·자리와 함께) */
export interface PendingMeta {
  no: number;
  index: number;
  op: MetaOp;
  authorId: string;
  authorName: string;
  createdAt: number;
}

export function pendingMeta(proposals: Proposal[]): PendingMeta[] {
  return proposals
    .filter((p) => p.status === 'open')
    .flatMap((p) => (p.meta || []).map((op, index) => ({ no: p.no, index, op, authorId: p.authorId, authorName: p.authorName, createdAt: p.createdAt })))
    .filter((x) => !x.op.state)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export const isBudgetOp = (op: MetaOp) => op.type.startsWith('budget-');
