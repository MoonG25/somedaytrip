export function renderPlansPage(opts: { list: any[]; mine?: string[]; sort?: string; status?: string; open?: Record<string, number>; fx?: { at: string; rows: { code: string; ko: string; unit: number; rate: number }[] } | null }): string;
export function mountPlansPage(root: HTMLElement, opts: { list: any[]; mine?: string[]; navigate: (href: string) => void; open?: Record<string, number> }): () => void;
export function fxBoard(fx: { at: string; rows: { code: string; ko: string; unit: number; rate: number }[] } | null, list: any[], mineSet?: Set<string>): string;
