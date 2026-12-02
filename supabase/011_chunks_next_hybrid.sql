-- 011: 시험 DB(chunks_next) 하이브리드 검색 — 원문 임베딩 + 보강 임베딩 중 더 가까운 점수로 순위
-- 작성: 2026-12-01 (Claude 작성, 이종헌 요청) · 상태: 아직 실행 안 함. Supabase SQL Editor에서 이종헌이 아래 순서대로 실행.
-- 대상: chunks_next · match_chunks_next만. 실서비스 chunks · match_chunks는 바꾸지 않음.
-- 함수 이름 · 인자 · 반환 형식을 그대로 두므로 Vercel 환경 변수(CHUNKS_RPC=match_chunks_next)와 api/ask.js는 바꿀 필요 없음.
-- 키워드 검색은 이 함수가 아니라 api/ask.js에 있으므로 그대로임. 함수에서 바뀌는 것은 유사도 계산 한 줄뿐:
--   similarity = greatest(원문 임베딩 유사도, 보강 임베딩 유사도)   (보강 칸이 비면 원문만)
-- 데이터 채우기: scripts/fill-hybrid-next.mjs (embedding ← 실서비스 chunks 원문 임베딩, embedding_enriched ← 후보 C)
-- 근거: 로컬 계산(scripts/compare-enrich-hybrid.mjs, RPC 결과를 300/300 재현)에서 1등 정답 실서비스 256 · C 267 · 하이브리드 274

-- ───────── 0) 실행 전 확인: 지금 함수 정의가 아래 "되돌리기"의 정의와 같은지 ─────────
-- select pg_get_functiondef('public.match_chunks_next(vector, integer, double precision)'::regprocedure);
-- 다르면 실행하지 말고, 나온 정의를 이 파일 아래 "되돌리기" 블록에 그대로 붙여 넣은 뒤 진행.

-- ───────── 1) 적용 ─────────
BEGIN;

ALTER TABLE public.chunks_next
  ADD COLUMN IF NOT EXISTS embedding_enriched vector(1024);

CREATE OR REPLACE FUNCTION public.match_chunks_next(query_embedding vector, match_count integer DEFAULT 5, min_similarity double precision DEFAULT 0.5)
 RETURNS TABLE(id text, title text, url text, section text, text text, similarity double precision)
 LANGUAGE sql
 STABLE
AS $function$
  select s.id, s.title, s.url, s.section, s.text, s.similarity
  from (
    select c.id, c.title, c.url, c.section, c.text,
           greatest(
             1 - (c.embedding <=> query_embedding),
             coalesce(1 - (c.embedding_enriched <=> query_embedding), -1)
           ) as similarity
    from chunks_next c
  ) s
  where s.similarity >= min_similarity
  order by s.similarity desc
  limit match_count;
$function$;

revoke execute on function public.match_chunks_next(vector, integer, double precision) from public, anon, authenticated;
grant execute on function public.match_chunks_next(vector, integer, double precision) to service_role;

COMMIT;

-- API(PostgREST)가 새 칸을 바로 보게 스키마 다시 읽기
NOTIFY pgrst, 'reload schema';

-- ───────── 2) 확인 ─────────
-- select column_name, udt_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'chunks_next' and column_name like 'embedding%';
--   → embedding · embedding_enriched 두 줄
-- select pg_get_functiondef('public.match_chunks_next(vector, integer, double precision)'::regprocedure);
--   → greatest(...) 가 보이면 됨
-- (채우기 전에는 embedding_enriched가 모두 null이라 결과가 지금과 같음)

-- ───────── 되돌리기(이 블록만 따로 실행) ─────────
-- 함수를 먼저 원래 정의(005, 11/20 기록)로 되돌린 뒤 칸을 지움(함수가 칸을 쓰므로 순서 중요).
-- 데이터: 되돌린 뒤 embedding 칸에는 채우기 스크립트가 넣은 실서비스 원문 임베딩이 남음.
--   후보 C로 되돌리려면: node --env-file=<.env> scripts/enrich-v2.mjs write --candidate C --backup <v1 백업> --confirm-next
--   또는 채우기 직전 백업으로: C:\dev\backup-1201\restore-chunks-next-1201.mjs --file=<fill-hybrid-next.mjs가 만든 백업> --sha256=<그 sha256> --confirm-restore
--
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.match_chunks_next(query_embedding vector, match_count integer DEFAULT 5, min_similarity double precision DEFAULT 0.5)
--  RETURNS TABLE(id text, title text, url text, section text, text text, similarity double precision)
--  LANGUAGE sql
--  STABLE
-- AS $function$
--   select c.id, c.title, c.url, c.section, c.text,
--          1 - (c.embedding <=> query_embedding) as similarity
--   from chunks_next c
--   where 1 - (c.embedding <=> query_embedding) >= min_similarity
--   order by c.embedding <=> query_embedding
--   limit match_count;
-- $function$;
-- revoke execute on function public.match_chunks_next(vector, integer, double precision) from public, anon, authenticated;
-- grant execute on function public.match_chunks_next(vector, integer, double precision) to service_role;
-- ALTER TABLE public.chunks_next DROP COLUMN IF EXISTS embedding_enriched;
-- COMMIT;
