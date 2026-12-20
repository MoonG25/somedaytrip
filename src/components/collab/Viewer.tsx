'use client';
// 이 계획을 보는 사람이 회원인지. 섬데트는 회원제라 링크만 가진 비회원은 읽기만 한다
// (일정·정보·예산·준비물은 모두 보이고, 고치기·지우기·쓰기 단추와 사진첩·여행기는 보이지 않는다)
// 제안·사진·여행기에 붙는 이름은 서버가 계정 닉네임으로 정한다. 화면의 이름 칸은 쓰지 않는다
import { createContext, useContext, useEffect } from 'react';

const Member = createContext<string | null>(null);

export function MemberProvider({ nick, children }: { nick: string | null; children: React.ReactNode }) {
  // 예전 화면 조각들은 이 브라우저의 이름(sdt:name)을 먼저 본다: 계정 닉네임으로 맞춰 둔다
  useEffect(() => {
    try {
      if (nick) localStorage.setItem('sdt:name', nick);
    } catch {}
  }, [nick]);
  return <Member.Provider value={nick}>{children}</Member.Provider>;
}

/** 로그인한 회원이면 true */
export const useMember = () => useContext(Member) != null;
