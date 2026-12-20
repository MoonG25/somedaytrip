'use client';
// 탑승 수속: 링크로 처음 들어오면 계획 대신 탑승권을 먼저 보여 준다.
// 회원은 내 이름으로 탑승, 비회원은 둘러보기(읽기만)나 로그인·가입하고 참가를 고른 뒤, 스텁을 잡아 뜯으면 계획 화면으로 들어간다.
// 이 브라우저에서 한 번 탑승했거나, 기장(계정)이거나, 홈에서 탑승권을 뜯고 왔으면 건너뛴다.
// 서버에서 같이 그려서(검색엔진은 아래 본문을 그대로 읽는다) 탑승한 적 있으면 그리기 전에 숨긴다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Item, Plan } from '@/lib/types';
import { ticketHTML, grabStub, tearStub } from '@/blog/ticket.js';
import { toView } from '@/blog/plans-lib.js';
import { rememberPlan } from '@/lib/mine';

const boardedKey = (id: string) => `sdt:boarded:${id}`;

export default function BoardingGate({ plan, items, nick, next }: { plan: Plan; items: Item[]; /** 로그인한 회원의 닉네임 (없으면 비회원) */ nick?: string; /** 로그인·가입 뒤 돌아올 주소 */ next: string }) {
  const [show, setShow] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [ready, setReady] = useState(false); // 수속 끝: 스텁을 뜯을 차례
  const ticketRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => ticketHTML({ ...toView(plan, items), href: '' }, { preview: true }).replace(' data-reveal', '').replace('loading="lazy"', 'loading="eager"'), [plan, items]);

  // 그리기 전에 확인해서, 탑승한 적 있으면 게이트가 번쩍 보이지 않게
  useLayoutEffect(() => {
    let skip = false;
    try {
      skip = !!localStorage.getItem(boardedKey(plan.id)) || sessionStorage.getItem('sdt:tore') === plan.id;
      sessionStorage.removeItem('sdt:tore');
    } catch {}
    if (skip) setShow(false);
  }, [plan.id]);

  // 열려 있는 동안 뒤 화면은 스크롤되지 않게
  useEffect(() => {
    if (!show) return;
    document.documentElement.classList.add('gate-open');
    return () => document.documentElement.classList.remove('gate-open');
  }, [show]);

  const enter = () => {
    try {
      localStorage.setItem(boardedKey(plan.id), '1');
    } catch {}
    rememberPlan(plan.id);
    setLeaving(true);
    setTimeout(() => setShow(false), 380);
  };

  // 수속이 끝나면 스텁을 손으로 잡아 뜯을 수 있다
  useEffect(() => {
    const t = ticketRef.current?.querySelector<HTMLElement>('.ticket');
    if (!ready || !t) return;
    return grabStub(t, enter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (!show) return null;

  const tearNow = () => {
    const t = ticketRef.current?.querySelector<HTMLElement>('.ticket');
    if (t) tearStub(t).then(enter);
    else enter();
  };

  const q = `?next=${encodeURIComponent(next)}`;
  const passenger = nick || '둘러보기';

  return (
    <div
      className={`boarding-gate${leaving ? ' is-leaving' : ''}${ready ? ' is-ready' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="탑승 수속"
    >
      {/* 탑승한 적 있으면 화면을 그리기 전에 숨긴다: layout의 첫 스크립트가 <html data-boarded>에 id를 적어 둔다 */}
      <style>{`html[data-boarded~="${plan.id.replace(/[^a-z0-9-]/gi, '')}"] .boarding-gate{display:none}`}</style>
      <div className="bg-inner">
        <header className="bg-head">
          <p className="eyebrow">Check-in · 탑승 수속</p>
          <h2>{ready ? '스텁을 뜯고 탑승하세요' : `${plan.ownerName} 기장의 여행에 초대받았어요`}</h2>
        </header>

        <div className="bg-ticket" ref={ticketRef}>
          <div dangerouslySetInnerHTML={{ __html: html }} />
          {ready ? (
            <p className="bg-pass mono" aria-live="polite">
              PASSENGER · <b>{passenger}</b>
            </p>
          ) : null}
        </div>

        {ready ? (
          <div className="bg-tear">
            <p className="bg-hint">
              <span aria-hidden="true">✂</span> 탑승권 끝의 사진 스텁을 <b>잡아 당겨</b> 뜯어요
            </p>
            <button type="button" className="btn btn--solid" onClick={tearNow}>
              뜯고 탑승하기
            </button>
          </div>
        ) : (
          <div className="bg-roles">
            {nick ? (
              <div className="bg-role on">
                <span className="bg-ico" aria-hidden="true">
                  🧳
                </span>
                <b>{nick}님으로 탑승</b>
                <p className="muted">일정을 보고, 가고 싶은 곳을 제안하고, 다녀와서 사진·여행기를 남겨요.</p>
                <button type="button" className="btn btn--solid" onClick={() => setReady(true)}>
                  탑승권 받기
                </button>
              </div>
            ) : (
              <>
                <div className="bg-role">
                  <span className="bg-ico" aria-hidden="true">
                    👀
                  </span>
                  <b>둘러보기</b>
                  <p className="muted">가입하지 않아도 일정·예산·준비물을 볼 수 있어요. 고치거나 쓸 수는 없어요.</p>
                  <button type="button" className="btn" onClick={() => setReady(true)}>
                    둘러보기
                  </button>
                </div>
                <div className="bg-role on">
                  <span className="bg-ico" aria-hidden="true">
                    🧳
                  </span>
                  <b>참가하기</b>
                  <p className="muted">섬데트에 로그인하면 이 여행에 참가해 제안하고 사진·여행기를 남겨요.</p>
                  <div className="bg-auth">
                    <a className="btn btn--solid" href={`/login${q}`}>
                      로그인
                    </a>
                    <a className="btn" href={`/signup${q}`}>
                      가입
                    </a>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
