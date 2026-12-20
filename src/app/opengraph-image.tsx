// 홈·계획 쓰기 공유 썸네일: 섬데트 대표 탑승권
// 그림 판 3 — 그림(src/lib/og-ticket.tsx)을 바꾸면 이 숫자도 올린다. 주소의 ?해시가 이 파일 내용에서 나와서, 안 바꾸면 카카오톡이 예전 그림을 계속 보여 준다 (OG_REV와 같게)
import { BRAND_VIEW, OG_SIZE, ticketImage } from '@/lib/og-ticket';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = '섬데트 — 언젠가 갈 여행을, 같이';

export default function Image() {
  return ticketImage(BRAND_VIEW, { brand: true });
}
