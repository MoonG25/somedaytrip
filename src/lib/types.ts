// 섬데트 데이터 모양. 계획 정보는 moon.log의 Plans 데이터를 그대로 따르고,
// "가 볼 곳"은 여러 사람이 제안·수락으로 고치는 일정(Item)으로 바꿨다.
// 2단계 Supabase 테이블(plans, plan_items, proposals, plan_history, plan_secrets)과 1:1.

export type Status = 'booked' | 'preparing' | 'planning' | 'dream' | 'done' | 'skipped';
export type Scope = 'abroad' | 'domestic' | 'local';
export type Visibility = 'link' | 'public';
export type Kind = 'see' | 'eat' | 'cafe' | 'shop' | 'move' | 'stay' | 'etc';

export interface Place {
  name: string;
  en?: string;
  address?: string;
  lat: number;
  lng: number;
}

/** 앞 장소에서 이 장소로 가는 방법 (구글 길찾기 수단). ''이면 정하지 않음 */
export type GoMode = 'walk' | 'transit' | 'car' | 'flight' | '';

/** 일정 하나의 확정 정도. ''이면 표시 안 함 */
export type ItemTag = 'booked' | 'hope' | 'maybe' | '';

export interface Item {
  id: string;
  /** 1부터 시작하는 일차. null이면 "날짜 미정" */
  day: number | null;
  time: string;
  /** 끝나는 시각 "HH:MM" (선택, ''이면 없음). 예: 16:40–17:30, 13:07 → 15:26 */
  end?: string;
  /** 예약 완료 / 희망 / 선택 (선택, 예전 일정엔 없다) */
  tag?: ItemTag;
  /** cost의 통화 (ISO 코드, ''·없음 = 원화 KRW). 예: 'JPY' */
  cur?: string;
  /** 앞 장소에서 여기로 가는 방법 (선택, 예전 일정엔 없다) */
  go?: GoMode;
  title: string;
  en: string;
  kind: Kind;
  place: Place | null;
  memo: string;
  cost: number | null;
  order: number;
}

export type ItemField = Exclude<keyof Item, 'id'>;

/** 예산 항목: 1인당 금액(person)인지, 다 같이 내는 전체 금액(group)인지 */
export interface BudgetItem {
  /** 줄 id (제안이 어느 줄을 고치는지 가리킨다. 예전 데이터엔 없어서 읽을 때 붙인다) */
  id?: string;
  name: string;
  amount: number;
  per: 'person' | 'group';
  /** 맡은 사람 (예약하고 적는 사람) */
  who?: string;
  /** 예약 끝 */
  booked?: boolean;
}

/** 기장이 작성 화면에서 고치는 계획 정보 */
export interface PlanInfo {
  title: string;
  place: string;
  placeEn: string;
  country: string;
  countryCode: string;
  iata: string;
  scope: Scope;
  status: Status;
  priority: number;
  target: string | null;
  days: number;
  months: number[];
  tz: string;
  currency: string;
  cover: { scene: string; time: string };
  why: string;
  tags: string[];
  intro: string;
  coords: [number, number] | null;
  /** 몇 명이서 가는지 */
  travelers: number;
  /** 입력한 그대로의 예산 항목 */
  budgetItems: BudgetItem[];
  /** 1인 기준 예산 (budgetItems에서 서버가 계산한다. 탑승권·도넛이 쓴다) */
  budget: Record<string, number>;
  checklist: [string, boolean][];
  /** 지도·참고 링크 (구글맵 리스트 공유 등) */
  links: { label: string; url: string }[];
  /** 함께 들르는 도시 (여러 도시 여행. 목적지 place 말고 더) — 최대 6곳 */
  via?: { name: string; en?: string; coords?: [number, number] }[];
  ownerName: string;
  visibility: Visibility;
}

export interface Plan extends PlanInfo {
  id: string;
  /** 주소 뒤에 붙는 읽기 좋은 이름 (/p/<id>/<slug>) */
  slug: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  /** 예시 계획 */
  sample?: boolean;
  /** 이 계획을 복사해서 만들었으면 원본 id */
  copiedFrom?: string;
}

/** 제안 안의 변경 하나의 결정. 없으면 아직 대기 (예전 제안은 이 칸이 없다) */
export type OpState = 'accepted' | 'rejected' | 'withdrawn' | 'superseded';

export type Op = (
  | { type: 'add'; item: Item }
  | { type: 'update'; id: string; before: Partial<Item>; after: Partial<Item> }
  | { type: 'remove'; id: string; before: Item }
) & { state?: OpState };

/** 계획 정보 중 승객이 고치자고 할 수 있는 칸 */
export type InfoField = 'title' | 'target' | 'days' | 'travelers' | 'why';

/** 일정 밖의 변경: 예산 · 계획 정보 · 링크 */
export type MetaOp = (
  | { type: 'budget-add'; item: BudgetItem }
  | { type: 'budget-update'; id: string; before: Partial<BudgetItem>; after: Partial<BudgetItem> }
  | { type: 'budget-remove'; id: string; before: BudgetItem }
  | { type: 'info'; field: InfoField; before: string | number | null; after: string | number | null }
  | { type: 'link-add'; link: { label: string; url: string } }
) & { state?: OpState };

export type ProposalStatus = 'open' | 'accepted' | 'partial' | 'rejected' | 'withdrawn';

export interface Proposal {
  id: string;
  no: number;
  authorId: string;
  authorName: string;
  title: string;
  message: string;
  baseVersion: number;
  ops: Op[];
  /** 일정 밖의 변경 (예전 제안엔 없다) */
  meta?: MetaOp[];
  status: ProposalStatus;
  createdAt: number;
  decidedAt?: number;
  note?: string;
  skipped?: number[];
}

export type HistoryKind = 'created' | 'direct' | 'meta' | 'proposed' | 'accepted' | 'partial' | 'rejected' | 'withdrawn' | 'check';

export interface HistoryEntry {
  id: string;
  at: number;
  kind: HistoryKind;
  actor: string;
  summary: string;
  proposalNo?: number;
  version: number;
}

/** 화면이 받는 묶음 (비밀번호 해시·토큰 없음) */
export interface Bundle {
  plan: Plan;
  items: Item[];
  proposals: Proposal[];
  history: HistoryEntry[];
}

/** 여행 사진첩의 사진 한 장 (화면에 넘기는 모양) */
/** 여행기 한 편 (사람마다 한 편). 본문의 [[사진:id]] 줄은 사진첩 사진 */
export interface Review {
  id: string;
  authorName: string;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  /** 지금 보는 사람이 쓴 글 */
  mine?: boolean;
  /** false: 한 번도 발행하지 않은 글 (쓴 사람에게만 보인다) */
  published?: boolean;
  /** 임시저장한 고치는 중인 글 (쓴 사람에게만) */
  draft?: { title: string; body: string; at: number };
}

export interface Photo {
  id: string;
  /** 큰 사진 주소 */
  src: string;
  /** 작은 사진 주소 */
  thumb: string;
  w: number;
  h: number;
  /** 찍은 시각 (사진 정보). 없으면 올린 시각으로 줄 세운다 */
  takenAt: number | null;
  lat: number | null;
  lng: number | null;
  /** 가까운 일정 장소 이름 */
  place: string;
  caption: string;
  /** 홀로그램 효과 (0 없음, 1 무지개 · 2 반짝이 · 3 프리즘) */
  holo: number;
  authorName: string;
  /** 올린 사람 표시 (쿠키 값이 아니라 같은 사람인지만 알 수 있게 바꾼 값) */
  author: string;
  /** 지금 보는 사람이 올린 사진 (지울 수 있다) */
  mine?: boolean;
  createdAt: number;
  /** 다듬은 사진이면: 다듬은 값(photo-edit의 encodeEdit 꼴)과 원본. src·thumb·w·h는 다듬어 구운 사진 */
  edit?: string;
  orig?: { src: string; thumb: string; w: number; h: number };
}
