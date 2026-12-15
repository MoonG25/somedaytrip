// 사진첩 사진 다듬기의 DB 저장(Postgres): DATABASE_URL이 있을 때만 돈다.
// 로컬에서는 버리는 Postgres 컨테이너에 마이그레이션을 적용해 돌린다 (운영 DB에 돌리면 임시 계획을 만들었다 지운다)
import { afterAll, describe, expect, it } from 'vitest';
import { PgRepo } from '../src/server/pg-repo';
import { photoDb, photoFiles, toPhoto, type PhotoRow } from '../src/server/photos';
import { cleanInfo } from '../src/lib/clean';

const url = process.env.DATABASE_URL;

describe.skipIf(!url)('PgPhotoDb: 다듬은 사진', () => {
  const r = new PgRepo(url!);
  const made: { id: string; token: string }[] = [];
  afterAll(async () => {
    for (const m of made) await r.remove(m.id, m.token).catch(() => {});
  });

  it('다듬으면 파일·크기가 바뀌고 원본은 edit에 남는다 · 되돌리면 edit가 비고 원본으로', async () => {
    const { bundle, token } = await r.create(cleanInfo({ title: '사진 다듬기', place: '테스트', ownerName: 't' }), [], 'pass1234');
    made.push({ id: bundle.plan.id, token });
    const planId = bundle.plan.id;
    const row: PhotoRow = { id: 'ph' + Date.now().toString(36), planId, src: 'k1.jpg', thumb: 'k1-t.jpg', w: 800, h: 600, takenAt: null, lat: null, lng: null, place: '', caption: '', holo: 0, authorId: 'v:t', authorName: 't', createdAt: Date.now() };
    const db = photoDb();
    await db.add(row);
    expect((await db.get(planId, row.id))!.edit).toBeNull();

    const orig = { e: 'c=0.125,0,0.75,1;f=mono', src: 'k1.jpg', thumb: 'k1-t.jpg', w: 800, h: 600 };
    await db.setImage(planId, row.id, { src: 'k2.jpg', thumb: 'k2-t.jpg', w: 600, h: 600, edit: orig });
    const ed = (await db.get(planId, row.id))!;
    expect([ed.src, ed.thumb, ed.w, ed.h]).toEqual(['k2.jpg', 'k2-t.jpg', 600, 600]);
    expect(ed.edit).toEqual(orig);
    expect(photoFiles(ed).sort()).toEqual(['k1-t.jpg', 'k1.jpg', 'k2-t.jpg', 'k2.jpg']);
    const shown = toPhoto(ed);
    expect(shown.edit).toBe(orig.e);
    expect(shown.orig).toMatchObject({ w: 800, h: 600 });
    expect(shown.orig!.src.endsWith('k1.jpg')).toBe(true);
    // 설명 고치기는 다듬은 값을 건드리지 않는다
    await db.update(planId, row.id, { caption: '한 줄' });
    expect((await db.list(planId)).find((x) => x.id === row.id)!.edit).toEqual(orig);

    await db.setImage(planId, row.id, { src: 'k1.jpg', thumb: 'k1-t.jpg', w: 800, h: 600, edit: null });
    const back = (await db.get(planId, row.id))!;
    expect([back.src, back.w, back.edit, back.caption]).toEqual(['k1.jpg', 800, null, '한 줄']);
    expect(toPhoto(back).edit).toBeUndefined();
  });
});
