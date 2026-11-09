-- 일정 밖 제안(예산·계획 정보·링크)과 여행 사진첩

alter table proposals add column if not exists meta jsonb;
