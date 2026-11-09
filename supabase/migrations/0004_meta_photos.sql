-- 일정 밖 제안(예산·계획 정보·링크)과 여행 사진첩

alter table proposals add column if not exists meta jsonb;

-- 여행 사진첩: 파일은 Storage(photos 버킷), 여기엔 찍은 시각·장소 등 정보만
create table if not exists photos (
  id text primary key,
  plan_id text not null references plans (id) on delete cascade on update cascade,
  src text not null,              -- Storage 안의 경로 (큰 사진)
  thumb text not null,            -- 작은 사진
  w int not null,
  h int not null,
  taken_at timestamptz,           -- 사진 정보(EXIF)의 찍은 시각
  lat double precision,           -- 사진 정보의 위치
  lng double precision,
  place text not null default '', -- 가까운 일정 장소 이름
  caption text not null default '',
  holo int not null default 0,    -- 홀로그램 효과 (0 없음, 1~3 종류)
  author_id text not null,
  author_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists photos_plan_idx on photos (plan_id, taken_at);
alter table photos enable row level security;
revoke all on photos from anon, authenticated;

-- 사진 파일: 누구나 주소로 볼 수 있고(주소는 추측할 수 없는 이름), 올리기·지우기는 서버(service role)만
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 3145728, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;
