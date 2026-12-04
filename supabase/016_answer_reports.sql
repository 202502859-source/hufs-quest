-- 작성: 검색 답변 "틀린 내용 제보하기"(feat/answer-report-1204, 12/4 PM 결정 · 동결 예외). 실행 전 — 실행한 사람 · 날짜 · 확인 결과를 이 줄에 적어 주세요.
-- HUFS Quest: 검색창 AI 답변 창의 [틀린 내용 제보하기]로 들어온 질문 · 답변을 저장하는 테이블 · 함수 (api/answer-report.js)
-- 먼저 001이 실행되어 있어야 합니다(auth.users 참조만 씀). 010 지도 신고와 같은 구조이고, 경험치 보상 · 알림은 없습니다.
-- Supabase Dashboard > SQL Editor 에 전체 내용을 붙여넣고 Run 하세요.
-- 주의: 이 파일의 주석에는 달러 기호 두 개를 쓰지 않습니다(SQL 편집기가 함수 본문 시작으로 잘못 읽음, 015 때 실패).
--
-- 되돌리기 (이 파일이 만든 것만 지움):
--   drop trigger if exists answer_reports_decided_at on public.answer_reports;
--   drop function if exists public.set_answer_report_decided_at();
--   drop function if exists public.submit_answer_report(uuid, text, text, text, jsonb, text, jsonb, integer, integer);
--   drop table if exists public.answer_report_usage;
--   drop table if exists public.answer_reports;
--
-- 팀이 하는 일 (Table Editor에서 answer_reports.status를 바꿈, docs/OPERATIONS.md 3장)
--   · 'open'     : 새 제보(기본값). 밤 점검 때 확인합니다.
--   · 'fixed'    : 답변이 실제로 틀려서 고침(학사 페이지 추가 · 지시문 수정 등 PR을 merge한 뒤).
--   · 'rejected' : 답변이 맞았거나 고칠 수 없음.
--   · decided_at은 open에서 다른 상태로 바뀔 때 자동으로 적힙니다.
--
-- 규칙
--   · 한 사람 한국 날짜 하루 10건, env 전체 하루 300건(submit_answer_report 안에서 셈, 010 map_report_usage와 같은 방식).
--   · 저장: 계정(user id) · env · 질문(200자) · 답변(3000자) · 출처 주소(https, 최대 5개) · 언어 · 답변 표시(flags) · 상태 · 시각.
--     이메일 · 이름은 저장하지 않습니다. 질문에 전화번호 · 이메일 · 카카오 링크가 있으면 서버가 거절합니다(shared/answerReport.js).
--   · RLS를 켜고 정책은 만들지 않습니다. 브라우저(anon · authenticated)는 테이블 · 함수 모두 쓸 수 없고, 서버(service_role)만 씁니다.
--   · 12/31 일괄 삭제 때 auth.users 삭제로 같이 지워집니다(ON DELETE CASCADE, docs/OPERATIONS.md 8장).

-- 답변 제보
CREATE TABLE IF NOT EXISTS public.answer_reports (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  env text NOT NULL CHECK (env IN ('preview', 'production')),
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 200),
  answer text NOT NULL CHECK (char_length(answer) BETWEEN 1 AND 3000),
  sources jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sources) = 'array' AND jsonb_array_length(sources) <= 5),
  lang text NOT NULL CHECK (lang IN ('ko', 'en')),
  flags jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(flags) = 'object'),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_answer_reports_env_status_created
  ON public.answer_reports (env, status, created_at);

-- 하루 제보 수(한국 날짜 · env · 계정별). 오늘 · 어제 행만 남깁니다.
CREATE TABLE IF NOT EXISTS public.answer_report_usage (
  day date NOT NULL,
  env text NOT NULL CHECK (env IN ('preview', 'production')),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  PRIMARY KEY (day, env, user_id)
);

ALTER TABLE public.answer_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answer_report_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.answer_reports FROM anon, authenticated;
REVOKE ALL ON TABLE public.answer_report_usage FROM anon, authenticated;

-- 제보 1건: 하루 한도 확인 + 저장을 한 번에 (api/answer-report.js, service_role 전용)
-- 돌려주는 값: result 'ok'(저장) · 'limited'(한도), reason 'day' · 'global'(limited일 때)
CREATE OR REPLACE FUNCTION public.submit_answer_report(
  p_user_id uuid,
  p_env text,
  p_question text,
  p_answer text,
  p_sources jsonb,
  p_lang text,
  p_flags jsonb,
  p_user_limit integer,
  p_global_limit integer
)
RETURNS TABLE (result text, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_user integer := 0;
  v_global integer := 0;
BEGIN
  IF p_env IS NULL OR p_env NOT IN ('preview', 'production') THEN
    RAISE EXCEPTION 'invalid env' USING ERRCODE = '22023';
  END IF;

  -- 같은 env의 제보를 한 줄로 세워 동시에 들어온 요청이 한도를 함께 넘지 않게 합니다.
  PERFORM pg_advisory_xact_lock(hashtext('answer_report_hit:' || p_env));

  DELETE FROM public.answer_report_usage u WHERE u.day < v_today - 1;

  SELECT COALESCE(SUM(u.attempts), 0)::integer INTO v_global
  FROM public.answer_report_usage u
  WHERE u.day = v_today AND u.env = p_env;

  SELECT COALESCE(MAX(u.attempts), 0)::integer INTO v_user
  FROM public.answer_report_usage u
  WHERE u.day = v_today AND u.env = p_env AND u.user_id = p_user_id;

  IF v_global >= p_global_limit THEN
    RETURN QUERY SELECT 'limited'::text, 'global'::text;
    RETURN;
  END IF;
  IF v_user >= p_user_limit THEN
    RETURN QUERY SELECT 'limited'::text, 'day'::text;
    RETURN;
  END IF;

  INSERT INTO public.answer_reports (user_id, env, question, answer, sources, lang, flags)
  VALUES (p_user_id, p_env, p_question, p_answer, COALESCE(p_sources, '[]'::jsonb), p_lang, COALESCE(p_flags, '{}'::jsonb));

  INSERT INTO public.answer_report_usage AS u (day, env, user_id, attempts)
  VALUES (v_today, p_env, p_user_id, 1)
  ON CONFLICT (day, env, user_id) DO UPDATE SET attempts = u.attempts + 1;

  RETURN QUERY SELECT 'ok'::text, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_answer_report(uuid, text, text, text, jsonb, text, jsonb, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_answer_report(uuid, text, text, text, jsonb, text, jsonb, integer, integer) TO service_role;

-- open → fixed · rejected로 바뀔 때 decided_at 자동 기록
CREATE OR REPLACE FUNCTION public.set_answer_report_decided_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status <> 'open' AND OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.decided_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_answer_report_decided_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS answer_reports_decided_at ON public.answer_reports;
CREATE TRIGGER answer_reports_decided_at
  BEFORE UPDATE OF status ON public.answer_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.set_answer_report_decided_at();

-- ───────────── 실행 후 확인 쿼리 (주석을 풀어 하나씩 실행) ─────────────
--
-- ① RLS 켜짐 · 정책 0개 → relrowsecurity 둘 다 true, 정책 수 0
--   select relname, relrowsecurity from pg_class where relname in ('answer_reports', 'answer_report_usage');
--   select count(*) from pg_policies where tablename in ('answer_reports', 'answer_report_usage');
--
-- ② 권한 → 함수 실행은 anon · authenticated false, service_role true / 테이블 select는 anon · authenticated false
--   select r, has_function_privilege(r, 'public.submit_answer_report(uuid, text, text, text, jsonb, text, jsonb, integer, integer)', 'execute') as can_submit
--   from unnest(array['anon', 'authenticated', 'service_role']) as r;
--   select r, t, has_table_privilege(r, 'public.' || t, 'select') as can_select
--   from unnest(array['anon', 'authenticated']) as r, unnest(array['answer_reports', 'answer_report_usage']) as t;
--
-- ③ Preview에서 제보 1건을 보낸 뒤
--   select id, env, lang, left(question, 30) as q, jsonb_array_length(sources) as n_sources, flags, status, created_at
--   from public.answer_reports order by id desc limit 5;
--   update public.answer_reports set status = 'rejected' where id = <제보 id> and env = 'preview';
--   select status, decided_at from public.answer_reports where id = <제보 id>;  -- decided_at이 채워져야 함
