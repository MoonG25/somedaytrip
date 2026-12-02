// 짐 싸기 판정: ANA 국제선 김포↔하네다 (2026-12-02 공식 자료로 확인).
// 가는 편(김포 출발)은 한국 보안기준, 오는 편(하네다 출발)은 일본 국토교통성 기준이 붙는다. 서로 다르면 더 엄격한 쪽으로 판정했다.
// 비행기에는 실을 수 있어도 한국에 들여올 수 없는 것(고기·과일)은 '안 돼요'로 둔다.

export type Bag = 'carry' | 'checked';
export type Verdict = 'ok' | 'cond' | 'no';
export interface Source {
  label: string;
  url: string;
}
export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  carry: Verdict;
  checked: Verdict;
  /** 기내 가방에 넣었을 때 */
  carryNote: string;
  /** 위탁 가방에 넣었을 때 */
  checkedNote: string;
  src: (keyof typeof SRC)[];
}

const SRC = {
  anaChecked: { label: 'ANA 위탁수하물', url: 'https://www.ana.co.jp/ko/kr/travel-information/baggage-information/checked-baggage/' },
  anaCarry: { label: 'ANA 기내 반입', url: 'https://www.ana.co.jp/ko/kr/travel-information/baggage-information/carry-on/' },
  anaRestricted: { label: 'ANA 조건부·불가 물품', url: 'https://www.ana.co.jp/ko/kr/travel-information/baggage-information/restricted-prohibited/' },
  anaSharp: { label: 'ANA 기내 반입 불가 물품', url: 'https://www.ana.co.jp/en/jp/guide/boarding-procedures/baggage/international/caution-restriction02/' },
  anaLiquid: { label: 'ANA 액체·면세품', url: 'https://www.ana.co.jp/ko/kr/travel-information/baggage-information/carrying-on-liquids/' },
  anaIntl: { label: 'ANA 국제선 수하물(2026-04)', url: 'https://www.ana.co.jp/en/jp/guide/boarding-procedures/baggage/international/' },
  mlit: { label: '일본 국토교통성 제한 품목(2026-04-24)', url: 'https://www.mlit.go.jp/common/001425421.pdf' },
  mlitBattery: { label: '일본 국토교통성 보조배터리(2026-04-14)', url: 'https://www.mlit.go.jp/report/press/content/001995959.pdf' },
  mlitLiquid: { label: '일본 국토교통성 액체 제한', url: 'https://www.mlit.go.jp/common/001175649.pdf' },
  mlitHair: { label: '일본 국토교통성 헤어 기기', url: 'https://www.mlit.go.jp/common/001401197.pdf' },
  avsec: { label: '항공보안365 품목 검색', url: 'https://www.avsec365.or.kr/avsc/airsforbid/list.do' },
  krBattery: { label: '국토교통부 보조배터리(2026-04-08)', url: 'https://www.korea.kr/news/policyNewsView.do?newsId=148962298' },
  krLiquid: { label: '국토교통부 액체류 기준', url: 'https://www.law.go.kr/행정규칙/액체·분무·겔류등항공기내휴대반입금지물질운영기준' },
  krSharp: { label: '국토교통부 반입금지 위해물품', url: 'https://www.law.go.kr/행정규칙/항공기내반입금지위해물품' },
  customs: { label: '관세청 여행자 면세 범위', url: 'https://www.customs.go.kr/kcs/cm/cntnts/cntntsView.do?cntntsId=829&mi=2842' },
  quarantine: { label: '농식품부 검역(2026-07-23)', url: 'https://www.mafra.go.kr/bbs/home/792/578526/artclView.do' },
  quarantineInfo: { label: '인천공항 검역 안내', url: 'https://www.airport.kr/ap_ko/916/subview.do' },
} satisfies Record<string, Source>;

export const RULESET = {
  title: 'ANA 김포↔하네다',
  note: '2026-12-02 ANA·일본 국토교통성·국토교통부·관세청 자료로 확인했어요. 가는 편(김포)과 오는 편(하네다) 기준이 다르면 더 엄격한 쪽으로 판정했어요. 최종 판단은 보안검색 요원이 해요.',
};

export const BAG_LABEL: Record<Bag, string> = { carry: '기내 가방', checked: '위탁 가방' };
export const ALLOWANCE: Record<Bag, string> = {
  carry: '가방 1개 + 개인 소지품 1개 · 합쳐 10kg · 가방 55×40×25cm',
  checked: '운임에 따라 0~2개 (전자항공권 확인) · 1개 23kg · 세 변 합 158cm',
};

const LIST: ItemDef[] = [
  /* ---------- 전자기기 · 배터리 ---------- */
  {
    id: 'powerbank',
    name: '보조배터리',
    icon: '🔋',
    carry: 'cond',
    checked: 'no',
    carryNote: '1인 2개까지, 160Wh 이하(2만7천mAh 정도면 100Wh). 단자는 테이프·파우치로 막고, 기내에서 충전·사용하지 않아요. 머리 위 선반이 아니라 좌석 주머니나 몸에.',
    checkedNote: '보조배터리는 위탁 가방에 넣을 수 없어요 (불이 나면 끌 수 없어서).',
    src: ['mlitBattery', 'krBattery', 'anaIntl'],
  },
  {
    id: 'laptop',
    name: '노트북·태블릿',
    icon: '💻',
    carry: 'ok',
    checked: 'cond',
    carryNote: '기내에 들고 타면 돼요 (160Wh 이하, 1인 15대까지).',
    checkedNote: '전원을 완전히 끄고(절전 모드 X) 옷으로 감싸야 해요. ANA는 PC 위탁을 자제하라고 하고 파손 책임을 지지 않아요.',
    src: ['anaRestricted', 'anaChecked'],
  },
  {
    id: 'phone',
    name: '휴대폰',
    icon: '📱',
    carry: 'ok',
    checked: 'cond',
    carryNote: '기내에 들고 타면 돼요.',
    checkedNote: '위탁하려면 전원을 완전히 끄고 보호해야 해요. 들고 타는 게 좋아요.',
    src: ['anaRestricted'],
  },
  {
    id: 'macmini',
    name: '맥미니 (상자)',
    icon: '🖥️',
    carry: 'ok',
    checked: 'cond',
    carryNote: '배터리가 없어 위험물이 아니에요. 기내 가방 크기(55×40×25cm)와 기내 짐 합계 10kg 안이면 들고 타요. 한국 입국 때 다른 구매품과 합쳐 800달러가 넘으면 자진신고.',
    checkedNote: '실을 수는 있지만 ANA는 PC 위탁을 자제하라고 하고 파손 책임을 지지 않아요. 기내로 드는 게 나아요.',
    src: ['anaCarry', 'anaChecked', 'customs'],
  },
  {
    id: 'camerabat',
    name: '카메라 여분 배터리',
    icon: '📷',
    carry: 'cond',
    checked: 'no',
    carryNote: '100Wh 이하는 김포 출발 기준 1인 5개까지. 단자를 막거나 하나씩 봉지에 넣어요.',
    checkedNote: '낱개 배터리는 위탁 가방에 넣을 수 없어요 (단락으로 불이 날 수 있어서).',
    src: ['anaRestricted', 'mlit', 'avsec'],
  },
  {
    id: 'ecig',
    name: '전자담배·아이코스',
    icon: '🚬',
    carry: 'cond',
    checked: 'no',
    carryNote: '본인 것만 몸에 지녀요. 기내에서 피우거나 충전하면 안 되고, 선반에 두지 않아요.',
    checkedNote: '전자담배와 그 배터리는 위탁 가방에 넣을 수 없어요.',
    src: ['anaRestricted', 'mlit', 'avsec'],
  },
  {
    id: 'lighter',
    name: '라이터',
    icon: '🔥',
    carry: 'cond',
    checked: 'no',
    carryNote: '일반 소형 라이터 1개만 몸에 지녀요 (가방 X). 토치·터보 라이터는 안 되고, 전기(플라스마) 라이터는 김포 출발에서 안 돼요.',
    checkedNote: '라이터는 위탁 가방에 넣을 수 없어요.',
    src: ['anaRestricted', 'mlit', 'avsec'],
  },
  {
    id: 'pocketwifi',
    name: '포켓 와이파이',
    icon: '📶',
    carry: 'ok',
    checked: 'cond',
    carryNote: '전자기기라 들고 타면 돼요 (기내에서는 연결해 쓸 수 없어요). 품목 이름으로 적힌 공식 문서는 없어 전자기기 기준으로 판정했어요.',
    checkedNote: '위탁하려면 전원을 완전히 끄고 보호해야 해요.',
    src: ['anaRestricted', 'anaCarry'],
  },
  {
    id: 'fan',
    name: '휴대용 선풍기',
    icon: '🌀',
    carry: 'ok',
    checked: 'cond',
    carryNote: '리튬 배터리 전자기기 기준이에요. 나트륨이온 전지 제품은 안 돼요.',
    checkedNote: '위탁하려면 전원을 완전히 끄고 보호해야 해요. 나트륨이온 전지 제품은 안 돼요.',
    src: ['anaRestricted', 'mlit'],
  },
  {
    id: 'dryer',
    name: '드라이어 (선 있는 것)',
    icon: '💨',
    carry: 'ok',
    checked: 'ok',
    carryNote: '콘센트에 꽂아 쓰는 것은 괜찮아요.',
    checkedNote: '콘센트에 꽂아 쓰는 것은 괜찮아요.',
    src: ['mlitHair'],
  },
  {
    id: 'curler',
    name: '무선 고데기',
    icon: '🌡️',
    carry: 'no',
    checked: 'no',
    carryNote: '배터리가 빠지지 않는 무선 고데기는 안 돼요 (배터리를 열선과 끊는 잠금 기능이 있으면 예외). 배터리가 빠지면 본체는 위탁, 배터리는 기내로.',
    checkedNote: '배터리가 빠지지 않는 무선 고데기는 안 돼요. 배터리가 빠지는 것은 본체만 위탁, 배터리는 기내로.',
    src: ['mlitHair', 'anaRestricted', 'avsec'],
  },

  /* ---------- 액체 ---------- */
  {
    id: 'cosmetic-s',
    name: '화장품 (100ml 이하 용기)',
    icon: '🧴',
    carry: 'cond',
    checked: 'ok',
    carryNote: '용기마다 100ml 이하, 1L 투명 지퍼백(20×20cm) 하나에 모두 들어가야 해요. 1인 1개.',
    checkedNote: '괜찮아요 (화장품·약·스프레이 합쳐 1인 2L까지).',
    src: ['anaLiquid', 'mlitLiquid', 'krLiquid'],
  },
  {
    id: 'cosmetic-l',
    name: '화장품 (100ml 넘는 용기)',
    icon: '🧴',
    carry: 'no',
    checked: 'cond',
    carryNote: '100ml가 넘는 용기는 조금만 남아 있어도 기내에 못 들고 가요.',
    checkedNote: '용기 하나 0.5L 이하, 화장품·약·스프레이 합쳐 1인 2L까지.',
    src: ['anaLiquid', 'mlit', 'krLiquid'],
  },
  {
    id: 'hairspray',
    name: '헤어스프레이',
    icon: '💈',
    carry: 'cond',
    checked: 'cond',
    carryNote: '100ml 이하 용기만, 1L 지퍼백에.',
    checkedNote: '용기 0.5L 이하, 합쳐서 1인 2L까지. 분사구는 캡으로 막아요.',
    src: ['mlit', 'anaLiquid', 'avsec'],
  },
  {
    id: 'whisky',
    name: '위스키 (24~70%)',
    icon: '🥃',
    carry: 'no',
    checked: 'cond',
    carryNote: '시내에서 산 술은 100ml가 넘으면 기내에 못 들고 가요. 위탁 가방으로.',
    checkedNote: '1인 5L까지, 판매된 병 그대로. 깨지지 않게 옷으로 감싸요 (ANA는 깨져도 책임지지 않아요). 한국 입국 때 술은 2L·400달러까지 면세.',
    src: ['mlit', 'anaRestricted', 'customs'],
  },
  {
    id: 'beer',
    name: '맥주·사케 (24% 이하)',
    icon: '🍶',
    carry: 'no',
    checked: 'ok',
    carryNote: '100ml가 넘으면 기내에 못 들고 가요. 위탁 가방으로.',
    checkedNote: '24% 이하는 양 제한 없이 위탁할 수 있어요. 한국 입국 면세는 술 합쳐 2L·400달러까지.',
    src: ['mlit', 'customs'],
  },
  {
    id: 'strong',
    name: '70% 넘는 술',
    icon: '⚗️',
    carry: 'no',
    checked: 'no',
    carryNote: '알코올 70%가 넘는 술은 실을 수 없어요.',
    checkedNote: '알코올 70%가 넘는 술은 위탁도 안 돼요.',
    src: ['mlit', 'anaRestricted'],
  },
  {
    id: 'dutyfree',
    name: '면세점 술·화장품 (출국장)',
    icon: '🛍️',
    carry: 'cond',
    checked: 'no',
    carryNote: '보안검색 뒤 면세점에서 산 것은 100ml가 넘어도 들고 타요. 김포 출발은 봉투(STEB)를 뜯지 말고 영수증을 안에.',
    checkedNote: '보안검색을 지난 뒤에 산 물건이라 위탁 가방에 넣을 수 없어요.',
    src: ['anaLiquid', 'mlitLiquid', 'krLiquid'],
  },
  {
    id: 'kimchi',
    name: '김치·소스',
    icon: '🫙',
    carry: 'no',
    checked: 'ok',
    carryNote: '국물·양념은 액체로 봐요. 100ml 넘는 용기는 기내에 못 들고 가요.',
    checkedNote: '새지 않게 밀봉해요. 김치 같은 가공식품은 한국 입국 검역 대상이 아니에요.',
    src: ['avsec', 'mlitLiquid', 'quarantineInfo'],
  },
  {
    id: 'medicine-l',
    name: '물약·연고',
    icon: '💊',
    carry: 'cond',
    checked: 'ok',
    carryNote: '비행 중 쓸 만큼은 100ml가 넘어도 돼요. 처방전·약 봉투를 보여 달라고 할 수 있어요 (김포는 약 이름표 이름 = 탑승권 이름).',
    checkedNote: '괜찮아요 (용기 0.5L, 1인 합계 2L). ANA는 약을 위탁하지 말라고 권해요.',
    src: ['anaLiquid', 'mlitLiquid', 'krLiquid'],
  },
  {
    id: 'pills',
    name: '알약',
    icon: '💊',
    carry: 'ok',
    checked: 'ok',
    carryNote: '괜찮아요. 매일 먹는 약은 들고 타는 게 좋아요.',
    checkedNote: '괜찮아요. 다만 ANA는 분실 책임을 지지 않으니 들고 타는 게 좋아요.',
    src: ['avsec', 'anaChecked'],
  },
  {
    id: 'snowglobe',
    name: '스노우볼',
    icon: '🔮',
    carry: 'cond',
    checked: 'cond',
    carryNote: '공식 품목은 없어요. 액체 기준으로 보면 안의 물이 100ml 이하일 때만 들고 타요.',
    checkedNote: '실을 수는 있지만 깨져도 ANA가 책임지지 않아요. 옷으로 감싸요.',
    src: ['mlitLiquid', 'anaChecked'],
  },

  /* ---------- 날붙이 · 도구 ---------- */
  {
    id: 'knife',
    name: '칼·커터',
    icon: '🔪',
    carry: 'no',
    checked: 'ok',
    carryNote: '칼은 기내에 못 들고 가요 (일본 항공법상 처벌 대상이 될 수 있어요).',
    checkedNote: '위탁 가방에 넣어요. 날은 감싸서.',
    src: ['anaSharp', 'mlit', 'krSharp'],
  },
  {
    id: 'scissors',
    name: '가위',
    icon: '✂️',
    carry: 'no',
    checked: 'ok',
    carryNote: '정부 기준은 날 6cm 이하면 되지만, ANA는 가위를 기내 반입 불가로 적었어요. 위탁 가방으로.',
    checkedNote: '위탁 가방에 넣으면 돼요.',
    src: ['anaSharp', 'mlit', 'avsec'],
  },
  {
    id: 'nailclipper',
    name: '손톱깎이',
    icon: '💅',
    carry: 'ok',
    checked: 'ok',
    carryNote: '괜찮아요 (작은 칼이 달린 것은 안 돼요).',
    checkedNote: '괜찮아요.',
    src: ['mlit', 'avsec'],
  },
  {
    id: 'razor',
    name: '면도기 (카트리지·전기)',
    icon: '🪒',
    carry: 'ok',
    checked: 'ok',
    carryNote: '카트리지·일회용·전기 면도기는 괜찮아요.',
    checkedNote: '괜찮아요.',
    src: ['mlit', 'avsec'],
  },
  {
    id: 'blade',
    name: '낱개 면도날',
    icon: '🪒',
    carry: 'no',
    checked: 'ok',
    carryNote: '날이 드러난 면도날은 기내에 못 들고 가요.',
    checkedNote: '위탁 가방에 넣으면 돼요.',
    src: ['mlit', 'avsec'],
  },
  {
    id: 'umbrella',
    name: '우산',
    icon: '☂️',
    carry: 'ok',
    checked: 'ok',
    carryNote: '보통 우산은 괜찮아요. ANA는 우산 1개를 짐 개수에 넣지 않아요 (끝이 뾰족한 것은 안 돼요).',
    checkedNote: '괜찮아요. 다만 자동 수하물 위탁기로는 못 맡겨요.',
    src: ['mlit', 'anaCarry', 'anaChecked'],
  },
  {
    id: 'selfiestick',
    name: '셀카봉',
    icon: '🤳',
    carry: 'cond',
    checked: 'ok',
    carryNote: '한국 기준은 괜찮아요. 일본에는 항목이 없어 가장 가까운 일각대 기준(접어서 60cm 이하)으로 판정했어요.',
    checkedNote: '괜찮아요.',
    src: ['avsec', 'mlit'],
  },
  {
    id: 'tripod',
    name: '삼각대',
    icon: '📐',
    carry: 'cond',
    checked: 'ok',
    carryNote: '접은 길이 60cm 이하만 기내에 들고 타요.',
    checkedNote: '괜찮아요. 다만 자동 수하물 위탁기로는 못 맡겨요.',
    src: ['mlit', 'anaCarry', 'anaChecked'],
  },
  {
    id: 'bugspray',
    name: '살충제 스프레이',
    icon: '🦟',
    carry: 'no',
    checked: 'no',
    carryNote: '살충제 스프레이는 실을 수 없어요 (ANA는 양과 상관없이 금지).',
    checkedNote: '살충제 스프레이는 위탁도 안 돼요.',
    src: ['anaRestricted', 'mlit'],
  },

  /* ---------- 쇼핑 · 먹을 것 ---------- */
  {
    id: 'meat',
    name: '고기·육포·소시지',
    icon: '🥩',
    carry: 'no',
    checked: 'no',
    carryNote: '비행기에는 실을 수 있지만 한국에 들여올 수 없어요. 신고하지 않으면 과태료 (최고 1,000만원).',
    checkedNote: '비행기에는 실을 수 있지만 한국에 들여올 수 없어요. 신고하지 않으면 과태료 (최고 1,000만원).',
    src: ['quarantine', 'quarantineInfo', 'customs'],
  },
  {
    id: 'fruit',
    name: '생과일',
    icon: '🍊',
    carry: 'no',
    checked: 'no',
    carryNote: '생과일은 한국에 들여올 수 없어요 (검역 없이 들이면 과태료).',
    checkedNote: '생과일은 한국에 들여올 수 없어요 (검역 없이 들이면 과태료).',
    src: ['quarantineInfo', 'quarantine'],
  },
  {
    id: 'snack',
    name: '과자·초콜릿',
    icon: '🍫',
    carry: 'ok',
    checked: 'ok',
    carryNote: '괜찮아요.',
    checkedNote: '괜찮아요.',
    src: ['avsec'],
  },
  {
    id: 'goods',
    name: '굿즈·포켓몬 카드',
    icon: '🧸',
    carry: 'ok',
    checked: 'ok',
    carryNote: '괜찮아요. 구매품이 합쳐 800달러가 넘으면 한국 입국 때 자진신고.',
    checkedNote: '괜찮아요. 구매품이 합쳐 800달러가 넘으면 한국 입국 때 자진신고.',
    src: ['customs'],
  },
];

export const ITEMS: Record<string, ItemDef> = Object.fromEntries(LIST.map((i) => [i.id, i]));

export const ITEM_GROUPS: { name: string; items: string[] }[] = [
  { name: '전자기기 · 배터리', items: ['powerbank', 'laptop', 'phone', 'macmini', 'camerabat', 'ecig', 'lighter', 'pocketwifi', 'fan', 'dryer', 'curler'] },
  { name: '액체', items: ['cosmetic-s', 'cosmetic-l', 'hairspray', 'whisky', 'beer', 'strong', 'dutyfree', 'kimchi', 'medicine-l', 'pills', 'snowglobe'] },
  { name: '날붙이 · 도구', items: ['knife', 'scissors', 'nailclipper', 'razor', 'blade', 'umbrella', 'selfiestick', 'tripod', 'bugspray'] },
  { name: '쇼핑 · 먹을 것', items: ['meat', 'fruit', 'snack', 'goods'] },
];

/** 이 물건을 이 가방에 넣으면 */
export function judge(id: string, bag: Bag) {
  const it = ITEMS[id];
  const verdict = bag === 'carry' ? it.carry : it.checked;
  const other: Bag = bag === 'carry' ? 'checked' : 'carry';
  const better = (bag === 'carry' ? it.checked : it.carry) !== 'no';
  return {
    verdict,
    note: bag === 'carry' ? it.carryNote : it.checkedNote,
    // 안 되는데 다른 가방은 되면 옮기라고 알려 준다
    move: verdict === 'no' && better ? `${BAG_LABEL[other]}에 넣으세요` : verdict === 'no' ? '두 가방 모두 안 돼요. 가져가지 마세요' : '',
    sources: it.src.map((k) => SRC[k]),
  };
}
