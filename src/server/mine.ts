// 로그인·가입하는 순간 이 브라우저의 "내 계획"(쿠키 백업)을 계정 지갑에 참가한 계획으로 합친다.
// 기장은 계획을 만든 계정뿐이라, 브라우저에 남은 옛 기장 쿠키로 기장이 되지는 않는다
import 'server-only';
import { repo, users } from './index';
import { savedMine } from './auth';

export async function mergeBrowserPlans(userId: string) {
  const ids = (await savedMine()).slice(0, 100);
  if (!ids.length) return 0;
  const found = new Set((await repo().getMany(ids)).map((b) => b.plan.id));
  let n = 0;
  for (const id of ids) {
    if (!found.has(id)) continue;
    await users().link(userId, id, 'member'); // 이미 기장이면 기장 그대로
    n++;
  }
  return n;
}
