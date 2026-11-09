'use client';
// 일정·예산 밖의 제안: 계획 정보(이름·출발일·기간·인원·한 줄 소개)와 지도 링크.
// 승객은 "정보 고치자고 하기"로 보내고, 기장은 여기서 하나씩 반영·거절한다.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { InfoField, MetaOp, Plan, Proposal } from '@/lib/types';
import { INFO_FIELDS, INFO_LABEL, isBudgetOp, metaText, pendingMeta, type PendingMeta } from '@/lib/meta';
import { decideMeta, propose, withdrawMeta } from '@/app/actions';
import Modal from './Modal';
import { broadcast, toast } from './util';

export const myName = () => {
  try {
    return localStorage.getItem('sdt:name') || '';
  } catch {
    return '';
  }
};

/** 승객이 일정 밖 변경을 제안으로 보낸다. 성공하면 제안 번호 */
export async function sendMeta(plan: Plan, name: string, meta: MetaOp[], message = '') {
  const who = name.trim().slice(0, 20);
  if (!who) {
    toast('이름을 적어 주세요. 기장이 누가 낸 제안인지 알 수 있게요', '!');
    return null;
  }
  try {
    localStorage.setItem('sdt:name', who);
  } catch {}
  const r = await propose(plan.id, { authorName: who, title: '', message, baseVersion: plan.version, ops: [], meta });
  if (!r.ok) {
    toast(r.error, '!');
    return null;
  }
  broadcast(plan.id);
  return r.data.no;
}

/** 예산 칸에 보이는 것 말고 (계획 정보·링크) */
const outsideBudget = (x: PendingMeta) => !isBudgetOp(x.op) && !(x.op.type === 'info' && x.op.field === 'travelers');

export default function MetaPanel({ plan, owner, pending, mine }: { plan: Plan; owner: boolean; pending: Proposal[]; mine: number[] }) {
  const router = useRouter();
  const list = pendingMeta(pending).filter(outsideBudget);
  if (!list.length) return null;
  const decide = async (x: PendingMeta, d: 'accept' | 'reject') => {
    const r = await decideMeta(plan.id, x.no, x.index, d);
    if (!r.ok) return toast(r.error, '!');
    toast(d === 'accept' ? '반영했어요' : '거절했어요', d === 'accept' ? '✓' : '✕');
    broadcast(plan.id);
    router.refresh();
  };
  const pull = async (x: PendingMeta) => {
    const r = await withdrawMeta(plan.id, x.no, x.index);
    if (!r.ok) return toast(r.error, '!');
    broadcast(plan.id);
    router.refresh();
  };
  return (
    <div className="container">
      <ul className="bb-pend meta-pend" role="list" aria-label="대기 중인 계획 정보 제안">
        {list.map((x) => (
          <li key={`${x.no}-${x.index}`}>
            <span className="bb-pend-ico" aria-hidden="true">
              📮
            </span>
            <span className="bb-pend-text">
              <b>{metaText(x.op, plan.budgetItems)}</b>
              <small className="faint">
                {x.authorName}의 제안 #{x.no}
              </small>
            </span>
            {owner ? (
              <span className="bb-pend-act">
                <button type="button" className="btn btn--sm btn--solid" onClick={() => decide(x, 'accept')}>
                  반영
                </button>
                <button type="button" className="btn btn--sm" onClick={() => decide(x, 'reject')}>
                  거절
                </button>
              </span>
            ) : mine.includes(x.no) ? (
              <button type="button" className="btn btn--sm" onClick={() => pull(x)}>
                철회
              </button>
            ) : (
              <small className="faint">기장 확인 중</small>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

type Form = Record<InfoField, string>;
const formOf = (p: Plan): Form => ({ title: p.title, target: p.target || '', days: String(p.days), travelers: String(p.travelers || 1), why: p.why || '' });

/** 승객: 계획 정보 고치자고 하기 */
export function InfoProposeModal({ plan, open, onClose }: { plan: Plan; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useState<Form>(() => formOf(plan));
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF(formOf(plan));
    setName(myName());
    setMessage('');
  }, [open, plan]);
  const base = formOf(plan);
  const ops: MetaOp[] = INFO_FIELDS.filter((k) => f[k].trim() !== base[k].trim()).map((k) => {
    const num = k === 'days' || k === 'travelers';
    const v = (s: string) => (num ? Number(s) || 1 : k === 'target' ? s || null : s.trim());
    return { type: 'info', field: k, before: v(base[k]), after: v(f[k]) };
  });
  const set = (k: InfoField) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open={open} title="계획 정보 고치자고 하기" onClose={onClose}>
      <form
        className="item-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ops.length) return toast('바꾼 칸이 없어요', '·');
          setBusy(true);
          const no = await sendMeta(plan, name, ops, message);
          setBusy(false);
          if (no == null) return;
          toast(`제안 #${no}을 보냈어요. 기장이 반영하면 바뀌어요`, '📮');
          onClose();
          router.refresh();
        }}
      >
        <label className="lbl">
          {INFO_LABEL.title}
          <input className="inp" value={f.title} onChange={set('title')} maxLength={60} />
        </label>
        <div className="grid2">
          <label className="lbl">
            {INFO_LABEL.target} <span className="faint">(비우면 언젠가)</span>
            <input className="inp" type="date" value={f.target} onChange={set('target')} />
          </label>
          <label className="lbl">
            {INFO_LABEL.days}
            <input className="inp" type="number" min={1} max={60} value={f.days} onChange={set('days')} />
          </label>
        </div>
        <label className="lbl">
          {INFO_LABEL.travelers}
          <input className="inp" type="number" min={1} max={50} value={f.travelers} onChange={set('travelers')} />
        </label>
        <label className="lbl">
          {INFO_LABEL.why}
          <input className="inp" value={f.why} onChange={set('why')} maxLength={200} />
        </label>
        <label className="lbl">
          하고 싶은 말 <span className="faint">(선택)</span>
          <input className="inp" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} placeholder="예: 연차가 하루 밀려서요" />
        </label>
        <label className="lbl">
          내 이름
          <input className="inp" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="예: 민지" />
        </label>
        <div className="modal-actions">
          <button type="submit" className="btn btn--solid" disabled={busy || !ops.length}>
            📮 {plan.ownerName}님에게 제안 {ops.length ? `(${ops.length})` : ''}
          </button>
        </div>
      </form>
    </Modal>
  );
}
