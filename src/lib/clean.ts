// 브라우저에서 온 값은 믿지 않는다. 서버가 저장하기 전에 모양과 길이를 맞춘다.
import { defaultLabel, normalizeUrl } from './links';
import type { GoMode, BudgetItem, InfoField, Item, ItemTag, Kind, MetaOp, Op, Place, PlanInfo, Scope, Status, Visibility } from './types';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);
const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const isoDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const coord = (lat: unknown, lng: unknown): [number, number] | null => {
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? [+a.toFixed(5), +b.toFixed(5)] : null;
};

export const STATUSES = ['booked', 'preparing', 'planning', 'dream', 'done', 'skipped'] as const satisfies readonly Status[];
export const SCOPES = ['abroad', 'domestic', 'local'] as const satisfies readonly Scope[];
export const KIND_KEYS = ['see', 'eat', 'cafe', 'shop', 'move', 'stay', 'etc'] as const satisfies readonly Kind[];

export function cleanPlace(p: unknown): Place | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  const c = coord(o.lat, o.lng);
  if (!c) return null;
  return { name: str(o.name, 80) || '이름 없는 곳', en: str(o.en, 80) || undefined, address: str(o.address, 160) || undefined, lat: c[0], lng: c[1] };
}

export function cleanItem(i: unknown): Item {
  const o = (i && typeof i === 'object' ? i : {}) as Record<string, unknown>;
  return {
    id: str(o.id, 24) || Math.random().toString(36).slice(2, 10),
    day: o.day == null || o.day === '' ? null : num(o.day, 1, 60, 1),
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(o.time ?? '')) ? String(o.time) : '',
    title: str(o.title, 80) || '이름 없는 일정',
    en: str(o.en, 80),
    kind: oneOf(o.kind, KIND_KEYS, 'see'),
    place: cleanPlace(o.place),
    memo: str(o.memo, 400),
    cost: o.cost == null || o.cost === '' ? null : Math.round(Math.min(1e10, Math.max(0, Number(o.cost) || 0)) * 100) / 100,
    order: Number.isFinite(Number(o.order)) ? Number(o.order) : 0,
    end: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(o.end ?? '')) ? String(o.end) : '',
    tag: oneOf(o.tag, ITEM_TAGS, ''),
    cur: /^[A-Z]{3}$/.test(String(o.cur ?? '')) && o.cur !== 'KRW' ? String(o.cur) : '',
    go: oneOf(o.go, GO_MODES, ''),
  };
}

export const GO_MODES = ['walk', 'transit', 'car', 'flight', ''] as const satisfies readonly GoMode[];

export const ITEM_TAGS = ['booked', 'hope', 'maybe', ''] as const satisfies readonly ItemTag[];

/** 부분 수정(before/after)의 칸들도 같은 규칙으로 */
function cleanPartial(p: unknown): Partial<Item> {
  if (!p || typeof p !== 'object') return {};
  const o = p as Record<string, unknown>;
  const full = cleanItem({ ...o, id: 'x' });
  const out: Partial<Item> = {};
  for (const k of Object.keys(o)) {
    if (k in full && k !== 'id') (out as Record<string, unknown>)[k] = (full as unknown as Record<string, unknown>)[k];
  }
  return out;
}

export function cleanOps(ops: unknown): Op[] {
  if (!Array.isArray(ops)) return [];
  return ops.slice(0, 100).flatMap((o): Op[] => {
    if (!o || typeof o !== 'object') return [];
    const op = o as Record<string, unknown>;
    if (op.type === 'add') return [{ type: 'add', item: cleanItem(op.item) }];
    if (op.type === 'update' && typeof op.id === 'string') {
      const after = cleanPartial(op.after);
      return Object.keys(after).length ? [{ type: 'update', id: op.id, before: cleanPartial(op.before), after }] : [];
    }
    if (op.type === 'remove' && typeof op.id === 'string') return [{ type: 'remove', id: op.id, before: cleanItem({ ...(op.before as object), id: op.id }) }];
    return [];
  });
}

export function cleanBudgetItem(b: unknown): BudgetItem {
  const x = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
  const out: BudgetItem = { name: str(x.name, 20), amount: num(x.amount, 0, 1e10, 0), per: x.per === 'group' ? 'group' : 'person' };
  const id = str(x.id, 16).replace(/[^\w-]/g, '');
  if (id) out.id = id;
  if (str(x.who, 20)) out.who = str(x.who, 20);
  if (x.booked) out.booked = true;
  return out;
}

export const INFO_KEYS = ['title', 'target', 'days', 'travelers', 'why'] as const satisfies readonly InfoField[];

/** 정보 칸 하나의 값 (cleanInfo와 같은 규칙) */
export function cleanInfoValue(field: InfoField, v: unknown): string | number | null {
  if (field === 'target') return isoDate(v);
  if (field === 'days') return num(v, 1, 60, 3);
  if (field === 'travelers') return num(v, 1, 50, 1);
  if (field === 'title') return str(v, 60) || '이름 없는 여행';
  return str(v, 200);
}

function cleanBudgetPatch(p: unknown): Partial<BudgetItem> {
  if (!p || typeof p !== 'object') return {};
  const o = p as Record<string, unknown>;
  const full = cleanBudgetItem(o);
  const out: Partial<BudgetItem> = {};
  if ('name' in o) out.name = full.name;
  if ('amount' in o) out.amount = full.amount;
  if ('per' in o) out.per = full.per;
  if ('who' in o) out.who = full.who ?? '';
  if ('booked' in o) out.booked = !!full.booked;
  return out;
}

/** 일정 밖 변경(예산·정보·링크) */
export function cleanMeta(ops: unknown): MetaOp[] {
  if (!Array.isArray(ops)) return [];
  return ops.slice(0, 40).flatMap((o): MetaOp[] => {
    if (!o || typeof o !== 'object') return [];
    const op = o as Record<string, unknown>;
    const id = typeof op.id === 'string' ? op.id.slice(0, 16) : '';
    if (op.type === 'budget-add') {
      const item = cleanBudgetItem(op.item);
      return item.name ? [{ type: 'budget-add', item }] : [];
    }
    if (op.type === 'budget-update' && id) {
      const after = cleanBudgetPatch(op.after);
      if ('name' in after && !after.name) return [];
      return Object.keys(after).length ? [{ type: 'budget-update', id, before: cleanBudgetPatch(op.before), after }] : [];
    }
    if (op.type === 'budget-remove' && id) return [{ type: 'budget-remove', id, before: { ...cleanBudgetItem(op.before), id } }];
    if (op.type === 'info' && INFO_KEYS.includes(op.field as InfoField)) {
      const field = op.field as InfoField;
      const after = cleanInfoValue(field, op.after);
      const before = op.before == null && field === 'target' ? null : cleanInfoValue(field, op.before);
      return before === after ? [] : [{ type: 'info', field, before, after }];
    }
    if (op.type === 'link-add' && op.link && typeof op.link === 'object') {
      const x = op.link as Record<string, unknown>;
      const url = normalizeUrl(String(x.url ?? ''));
      return url ? [{ type: 'link-add', link: { url, label: str(x.label, 40) || defaultLabel(url) } }] : [];
    }
    return [];
  });
}

export function cleanInfo(i: unknown): PlanInfo {
  const o = (i && typeof i === 'object' ? i : {}) as Record<string, unknown>;
  const cover = (o.cover && typeof o.cover === 'object' ? o.cover : {}) as Record<string, unknown>;
  const travelers = num(o.travelers, 1, 50, 1);
  // 예산: 입력한 항목(budgetItems)이 원본. 예전 데이터처럼 budget만 있으면 1인당 항목으로 본다
  let budgetItems: BudgetItem[] = [];
  if (Array.isArray(o.budgetItems)) {
    const ids = new Set<string>();
    budgetItems = o.budgetItems
      .slice(0, 20)
      .map((b, i): BudgetItem => {
        const x = cleanBudgetItem(b);
        // id가 없거나 겹치면 새로 (예전 줄은 자리 번호, 읽을 때 붙이는 것과 같게)
        let id = x.id || `b${i}`;
        while (ids.has(id)) id = `b${Math.random().toString(36).slice(2, 8)}`;
        ids.add(id);
        return { ...x, id };
      })
      .filter((b) => b.name);
  } else if (o.budget && typeof o.budget === 'object') {
    budgetItems = Object.entries(o.budget as object)
      .slice(0, 20)
      .map(([k, v]): BudgetItem => ({ name: str(k, 20), amount: num(v, 0, 1e10, 0), per: 'person' }))
      .filter((b) => b.name);
  }
  const budget = perPersonBudget(budgetItems, travelers);
  const checklist = Array.isArray(o.checklist)
    ? o.checklist
        .slice(0, 60)
        .map((c): [string, boolean] => (Array.isArray(c) ? [str(c[0], 80), !!c[1]] : [str(c, 80), false]))
        .filter(([t]) => t)
    : [];
  // 링크: http(s)만, 10개까지. 이름이 없으면 지도 종류로 붙인다
  const links = Array.isArray(o.links)
    ? o.links
        .slice(0, 10)
        .map((l) => {
          const x = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
          const url = normalizeUrl(String(x.url ?? ''));
          return url ? { url, label: str(x.label, 40) || defaultLabel(url) } : null;
        })
        .filter((l): l is { url: string; label: string } => !!l)
    : [];
  const months = Array.isArray(o.months) ? [...new Set(o.months.map((m) => num(m, 1, 12, 1)))].sort((a, b) => a - b) : [];
  const coords = Array.isArray(o.coords) ? coord(o.coords[0], o.coords[1]) : null;
  const via = Array.isArray(o.via)
    ? o.via
        .slice(0, 6)
        .map((v) => {
          const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
          const c = Array.isArray(x.coords) ? coord(x.coords[0], x.coords[1]) : null;
          const name = str(x.name, 40);
          return name ? { name, ...(str(x.en, 40) ? { en: str(x.en, 40) } : {}), ...(c ? { coords: c } : {}) } : null;
        })
        .filter((v): v is NonNullable<typeof v> => !!v)
    : [];
  return {
    title: str(o.title, 60) || '이름 없는 여행',
    place: str(o.place, 40) || '어딘가',
    placeEn: str(o.placeEn, 40),
    country: str(o.country, 40),
    countryCode: str(o.countryCode, 2).toUpperCase().replace(/[^A-Z]/g, ''),
    iata: str(o.iata, 3).toUpperCase().replace(/[^A-Z]/g, ''),
    scope: oneOf(o.scope, SCOPES, 'abroad'),
    status: oneOf(o.status, STATUSES, 'dream'),
    priority: num(o.priority, 0, 99, 9),
    target: isoDate(o.target),
    days: num(o.days, 1, 60, 3),
    months,
    tz: /^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/.test(String(o.tz ?? '')) ? String(o.tz) : 'Asia/Seoul',
    currency: /^[A-Z]{3}$/.test(String(o.currency ?? '')) ? String(o.currency) : 'KRW',
    cover: { scene: str(cover.scene, 20) || 'mountain', time: str(cover.time, 20) || 'day' },
    why: str(o.why, 200),
    tags: Array.isArray(o.tags) ? o.tags.map((t) => str(t, 20)).filter(Boolean).slice(0, 10) : [],
    intro: str(o.intro, 6000),
    coords,
    travelers,
    budgetItems,
    budget,
    checklist,
    links,
    via,
    ownerName: str(o.ownerName, 20) || '기장',
    visibility: oneOf<Visibility>(o.visibility, ['link', 'public'], 'link'),
  };
}

/** 1인 기준 예산: "다 같이" 항목은 인원으로 나눈다 */
export function perPersonBudget(items: BudgetItem[], travelers: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of items) {
    const v = b.per === 'group' ? Math.round(b.amount / Math.max(1, travelers)) : b.amount;
    if (v > 0) out[b.name] = (out[b.name] || 0) + v;
  }
  return out;
}

/** 전체(인원 모두) 예산 합계 */
export const groupTotal = (items: BudgetItem[], travelers: number) => items.reduce((s, b) => s + (b.per === 'group' ? b.amount : b.amount * Math.max(1, travelers)), 0);

/** 주소용 이름: kyoto-5days. 영문 이름이 없으면 trip */
export function planSlug(p: Pick<PlanInfo, 'placeEn' | 'iata' | 'days' | 'scope'>) {
  const base = (p.placeEn || p.iata || (p.scope === 'local' ? 'local-trip' : 'trip'))
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${base || 'trip'}-${p.days}days`;
}
