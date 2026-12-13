-- 문제 해설. 출제자가 적어 두고, 그 문제를 정답 처리한 사람(과 관리자)에게만 보인다.
-- 개인 메모(problem_notes)는 정답 제출에 사본으로 붙어야만 남에게 보여서
-- "푼 사람에게 해설 공개" 용도로 쓰기 어려웠다 — 문제 자체에 한 칸을 둔다.
-- 해설이 없으면 NULL.
ALTER TABLE problems
    ADD COLUMN editorial TEXT NULL;
