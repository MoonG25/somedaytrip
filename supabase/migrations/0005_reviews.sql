-- 여행기: 다녀온(또는 여행 중인) 사람이 각자 한 편씩 쓴다. 사진은 사진첩 사진을 글 사이에 끼운다 (본문 속 [[사진:id]] 줄)

create table if not exists reviews (
  id text primary key,
  plan_id text not null references plans (id) on delete cascade on update cascade,
  author_id text not null,        -- 쓴 사람 (계정 u:… 또는 방문자 쿠키 값). 화면에는 그대로 넘기지 않는다
  author_name text not null,
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, author_id)
);
create index if not exists reviews_plan_idx on reviews (plan_id, updated_at desc);
alter table reviews enable row level security;
revoke all on reviews from anon, authenticated;
