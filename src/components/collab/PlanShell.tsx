'use client';
// 계획 화면의 협업 부분: 역할 표시줄(기장/참가자/둘러보기) + 공유·기장 메뉴 + 일정.
// 섬데트는 회원제: 기장은 계획을 만든 계정, 참가자는 링크로 들어온 회원, 비회원은 둘러보기만.
// 기장은 "승객 화면 미리보기"로 친구가 보는 화면을 볼 수 있다 (이 탭에서만).
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import type { Item, Plan, Proposal } from '@/lib/types';
import { pendingGroups } from '@/lib/proposals';
import { pendingMeta } from '@/lib/meta';
import { deletePlan, rejectAll, rekeyPlan, saveTicket, unsaveTicket, updatePlan } from '@/app/actions';
import { forgetPlan, rememberPlan } from '@/lib/mine';
import Itinerary from './Itinerary';
import PlanLinks from './PlanLinks';
import MetaPanel, { InfoProposeModal } from './MetaPanel';
import BoardingGate from './BoardingGate';
import PrepBoard, { infoOf } from './PrepBoard';
import Modal from './Modal';
import { useMember } from './Viewer';
import { broadcast, toast } from './util';

const previewKey = (id: string) => `sdt:preview:${id}`;

export default function PlanShell({
  plan,
  items,
  owner: isOwner,
  during = false,
  open: _open,
  proposals = 0,
  pending = [],
  mine = [],
  account = null,
  children,
}: {
  plan: Plan;
  items: Item[];
  owner: boolean;
  /** 여행 중: 준비 보드는 숨긴다 (오늘 일정은 탑승권 위의 TodayNext) */
  during?: boolean;
  open: number;
  proposals?: number;
  pending?: Proposal[];
  mine?: number[];
  /** 로그인한 계정 (owns: 계정이 이 계획의 기장) */
  account?: { nick: string; owns: boolean; saved: boolean } | null;
  children?: React.ReactNode;
}) {
  // 검토할 것: 같은 걸 원한 변경은 하나로 센다
  const open = pendingGroups(items, pending).length + pendingMeta(pending).length;
  const router = useRouter();
  const [preview, setPreview] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [modal, setModal] = useState<'share' | 'publish' | 'info' | null>(null);
  // 지갑(계정)에 저장됐는지
  const [saved, setSaved] = useState(!!account?.saved);
  const member = useMember();
  const owner = isOwner && !preview;
  const here = `/p/${plan.id}/${plan.slug}`;
  // 탑승 수속은 처음 열 때의 역할로 정한다 (게이트 안에서 기장 인증해도 뜯을 때까지 남아 있게)
  const [gate] = useState(!isOwner);

  useEffect(() => {
    try {
      setPreview(sessionStorage.getItem(previewKey(plan.id)) === '1');
    } catch {}
    // 링크로 받은 계획과 내가 기장인 계획은 "내 계획"에 넣어 둔다
    if (isOwner || plan.visibility === 'link') rememberPlan(plan.id);
    if (new URLSearchParams(location.search).get('welcome')) {
      setWelcome(true);
      setModal('share');
      // 주소의 ?welcome=1은 Next 라우터로 지운다 (history.replaceState로 지우면 라우터 정보가 어긋나
      // 다음 새로 고침(첫 일정 추가 등) 때 화면이 맨 위로 튀었다). 스크롤은 그대로
      router.replace(location.pathname, { scroll: false });
    }
  }, [plan.id, plan.visibility, isOwner]);

  // 로그인했으면 링크로 받은 계획·기장인 계획은 자동으로 지갑에 (전체 공개 계획은 직접 저장할 때만)
  const authed = !!account;
  const savedProp = !!account?.saved;
  const autoSaved = useRef(false);
  useEffect(() => {
    setSaved(savedProp);
    if (!authed || savedProp || autoSaved.current || !(isOwner || plan.visibility === 'link')) return;
    autoSaved.current = true; // 30초마다 새로 받아도 한 번만
    saveTicket(plan.id).then((r) => r.ok && setSaved(true));
  }, [authed, savedProp, isOwner, plan.id, plan.visibility]);

  const toggleSave = async () => {
    if (!account) return;
    if (!saved) {
      const r = await saveTicket(plan.id);
      if (!r.ok) return toast(r.error, '!');
      setSaved(true);
      return toast('지갑에 저장했어요. 어느 기기에서든 열 수 있어요', '🎫');
    }
    if (account.owns || isOwner) return toast('기장인 계획은 항상 지갑에 있어요', '🧑‍✈️');
    if (!confirm('지갑에서 뺄까요? 링크가 있으면 다시 열 수 있어요.')) return;
    autoSaved.current = true; // 직접 뺐으면 이 화면에서는 자동으로 다시 넣지 않는다
    const r = await unsaveTicket(plan.id);
    if (!r.ok) return toast(r.error, '!');
    forgetPlan(plan.id);
    setSaved(false);
    toast('지갑에서 뺐어요', '🗂');
  };

  // 실시간(1단계): 다른 탭에서 바뀌면 바로, 그 밖에는 30초마다 보이는 동안 새로 받기
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('sdt');
      bc.onmessage = (e) => e.data?.id === plan.id && router.refresh();
    } catch {}
    const iv = setInterval(() => document.visibilityState === 'visible' && router.refresh(), 30000);
    return () => {
      bc?.close();
      clearInterval(iv);
    };
  }, [plan.id, router]);

  const setPrev = (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(previewKey(plan.id), '1');
      else sessionStorage.removeItem(previewKey(plan.id));
    } catch {}
    setPreview(on);
  };

  const closeMenu = (e: React.MouseEvent) => (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');

  const setVisibility = async (v: Plan['visibility']) => {
    const r = await updatePlan(plan.id, { ...infoOf(plan), visibility: v });
    if (!r.ok) return toast(r.error, '!');
    broadcast(plan.id);
    toast(v === 'public' ? '전체 공개로 바꿨어요. 이제 누구나 볼 수 있어요' : '링크 공개로 바꿨어요. 검색에서 빠져요', '✓');
    router.refresh();
  };

  return (
    <>
      <div className="container">
        <div className={`role-bar ${owner ? 'is-owner' : 'is-guest'}`}>
          <div className="role-text">
            {owner ? (
              <>
                <span className="role-chip mono">CAPTAIN</span> <b>기장</b>으로 보는 중이에요. 고치면 바로 반영돼요.
              </>
            ) : isOwner ? (
              <>
                <span className="role-chip mono">PREVIEW</span> 승객 화면을 미리 보는 중이에요.
              </>
            ) : member ? (
              <>
                <span className="role-chip mono">PASSENGER</span> 일정·예산·정보를 고치면 <b>제안</b>으로 모였다가, 기장(<b>{plan.ownerName}</b>)이 수락하면 반영돼요.
              </>
            ) : (
              <>
                <span className="role-chip mono">VIEWER</span> 둘러보는 중이에요. 로그인하면 참가해서 <b>제안</b>하고 사진·여행기를 남길 수 있어요.
              </>
            )}
          </div>
          <div className="role-actions">
            {owner && open ? (
              <a className="btn btn--sm btn--solid" href="#suggestions">
                📮 검토할 제안 {open}개
              </a>
            ) : null}
            {account ? (
              <button type="button" className={`btn btn--sm save-btn${saved ? ' is-saved' : ''}`} onClick={toggleSave} aria-pressed={saved}>
                {saved ? '✓ 지갑에 있음' : '🎫 탑승권 저장'}
              </button>
            ) : (
              <a className="btn btn--sm btn--solid" href={`/login?next=${encodeURIComponent(here)}`}>
                로그인하고 참가
              </a>
            )}
            <button type="button" className="btn btn--sm" onClick={() => setModal('share')}>
              🔗 공유
            </button>
            {!owner && member ? (
              <button type="button" className="btn btn--sm" onClick={() => setModal('info')}>
                ✎ 정보 고치자고 하기
              </button>
            ) : null}
            {plan.visibility === 'public' && !owner ? (
              <a className="btn btn--sm btn--ghost" href={`/new?from=${plan.id}`}>
                ⧉ 이 계획으로 내 계획 만들기
              </a>
            ) : null}
            {isOwner && preview ? (
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setPrev(false)}>
                기장 화면으로
              </button>
            ) : null}
            {owner ? (
              <details className="owner-menu">
                <summary className="icon-btn" aria-label="기장 메뉴">
                  ⋯
                </summary>
                <div className="owner-pop">
                  <a href={`/p/${plan.id}/edit`}>✎ 계획 정보 고치기</a>
                  {plan.visibility === 'link' ? (
                    <button type="button" onClick={(e) => (closeMenu(e), setModal('publish'))}>
                      🌍 전체 공개로 바꾸기
                    </button>
                  ) : (
                    <button type="button" onClick={(e) => (closeMenu(e), setVisibility('link'))}>
                      🔗 링크 공개로 바꾸기
                    </button>
                  )}
                  {open ? (
                    <button
                      type="button"
                      onClick={async (e) => {
                        closeMenu(e);
                        if (!confirm(`열린 제안 ${open}개를 모두 거절할까요?`)) return;
                        const r = await rejectAll(plan.id, '');
                        if (!r.ok) return toast(r.error, '!');
                        broadcast(plan.id);
                        router.refresh();
                        toast(`${r.data.n}개를 거절했어요`, '🙅');
                      }}
                    >
                      🙅 열린 제안 모두 거절
                    </button>
                  ) : null}
                  <button type="button" onClick={(e) => (closeMenu(e), setPrev(true))}>
                    👀 승객 화면 미리보기
                  </button>
                  {!plan.sample ? (
                    <button
                      type="button"
                      onClick={async (e) => {
                        closeMenu(e);
                        if (!confirm('링크를 새로 만들까요?\n\n예전 링크는 더 이상 열리지 않아요. 같이 짜는 친구들에게 새 링크를 다시 보내야 해요. 일정·제안·기록은 그대로예요.')) return;
                        const r = await rekeyPlan(plan.id);
                        if (!r.ok) return toast(r.error, '!');
                        forgetPlan(plan.id);
                        rememberPlan(r.data.id);
                        toast('새 링크를 만들었어요. 친구들에게 다시 보내 주세요', '🔄');
                        router.replace(`/p/${r.data.id}/${r.data.slug}?welcome=1`);
                      }}
                    >
                      🔄 링크 새로 만들기
                    </button>
                  ) : null}
                  <hr />
                  <button
                    type="button"
                    className="danger"
                    onClick={async (e) => {
                      closeMenu(e);
                      if (!confirm(`'${plan.title}' 계획과 제안, 기록이 모두 사라져요. 되돌릴 수 없어요. 삭제할까요?`)) return;
                      const r = await deletePlan(plan.id);
                      if (!r.ok) return toast(r.error, '!');
                      forgetPlan(plan.id);
                      broadcast(plan.id);
                      toast('삭제했어요', '🗑');
                      router.replace('/');
                    }}
                  >
                    🗑 계획 삭제
                  </button>
                </div>
              </details>
            ) : null}
          </div>
        </div>
      </div>

      {gate ? <BoardingGate plan={plan} items={items} nick={account?.nick} next={here} /> : null}
      {owner && !during ? <PrepBoard plan={plan} items={items} proposals={proposals} onShare={() => setModal('share')} /> : null}
      <MetaPanel plan={plan} owner={owner} pending={pending} mine={mine} />
      <PlanLinks plan={plan} owner={owner} />
      {children}
      <Itinerary plan={plan} items={items} owner={owner} pending={pending} mine={mine} />

      <ShareModal open={modal === 'share'} plan={plan} welcome={welcome} onClose={() => (setModal(null), setWelcome(false))} />
      <InfoProposeModal plan={plan} open={modal === 'info'} onClose={() => setModal(null)} />
      <Modal open={modal === 'publish'} title="전체 공개로 바꿀까요?" onClose={() => setModal(null)}>
        <div className="item-form">
          <ul className="pub-rules">
            <li>🌍 링크가 없는 사람도 <b>누구나</b> 볼 수 있고, 검색 결과(Google·네이버)에 나올 수 있어요.</li>
            <li>📮 가입한 누구나 제안할 수 있지만, 반영은 여전히 <b>기장만</b> 할 수 있어요.</li>
            <li>⏳ 나중에 공개를 꺼도 검색 결과에서 사라지기까지 며칠 걸릴 수 있어요.</li>
            <li>🏠 동네 여행이라면 집 주소처럼 알리고 싶지 않은 정보가 없는지 확인하세요.</li>
          </ul>
          <div className="modal-actions">
            <button type="button" className="btn btn--ghost" onClick={() => setModal(null)}>
              취소
            </button>
            <button
              type="button"
              className="btn btn--solid"
              onClick={() => {
                setModal(null);
                setVisibility('public');
              }}
            >
              전체 공개하기
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export function ShareModal({ open, plan, onClose, welcome }: { open: boolean; plan: Plan; onClose: () => void; welcome?: boolean }) {
  const [url, setUrl] = useState('');
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (!open) return;
    const u = `${location.origin}/p/${plan.id}/${plan.slug}`;
    setUrl(u);
    QRCode.toDataURL(u, { width: 336, margin: 1, color: { dark: '#17150f', light: '#ffffff' } }).then(setQr, () => {});
  }, [open, plan.id, plan.slug]);
  return (
    <Modal open={open} title={welcome ? '계획이 생겼어요' : '친구에게 공유'} onClose={onClose} wide>
      <div className="share-grid">
        {qr ? <img className="qr" src={qr} alt="계획 링크 QR 코드" width={168} height={168} /> : <div className="qr" />}
        <div className="item-form">
          <div className="copy-row">
            <input className="inp mono" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="공유 링크" />
            <button
              type="button"
              className="btn btn--solid btn--sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  toast('링크를 복사했어요', '⧉');
                } catch {
                  toast('복사하지 못했어요. 길게 눌러 복사해 주세요', '!');
                }
              }}
            >
              복사
            </button>
          </div>
          {typeof navigator !== 'undefined' && 'share' in navigator ? (
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => navigator.share({ title: plan.title, text: '같이 계획 짜자! 일정을 제안해 줘', url }).catch(() => {})}>
              📤 다른 앱으로 보내기
            </button>
          ) : null}
          <ul className="pub-rules">
            <li>🔗 링크를 받은 친구는 섬데트에 가입하고 참가해 일정을 <b>제안</b>할 수 있어요. 가입하지 않으면 보기만 해요.</li>
            <li>🧑‍✈️ 반영은 <b>기장</b>({plan.ownerName})만 할 수 있어요.</li>
            <li>{plan.visibility === 'public' ? '🌍 지금 전체 공개라서 검색으로도 찾을 수 있어요.' : '🙈 지금 링크 공개라서 검색에는 나오지 않아요.'}</li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}
