-- 사진첩 사진 다듬기: 다듬은 사진(구운 파일)을 src·thumb·w·h에 두고, 원본 파일과 다듬은 값은 여기에.
-- { "e": "r=90;c=…;f=mono;b=1.1", "src": 원본 키, "thumb": 원본 작은 사진 키, "w": 원본 폭, "h": 원본 높이 } · 다듬지 않았으면 null
alter table photos add column if not exists edit jsonb;
