-- 여행기 임시저장: 쓴 사람만 보는 고치는 중인 글. 발행하면 title·body로 옮기고 비운다.
-- { "title": …, "body": …, "at": 저장한 때(ms) } · 없으면 null
-- published = false: 한 번도 발행하지 않은 글 (쓴 사람에게만 목록에 보인다). 이미 있는 글은 모두 발행된 글
alter table reviews add column if not exists draft jsonb;
alter table reviews add column if not exists published boolean not null default true;
