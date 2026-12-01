-- 작성: 이종헌(Claude 작성), 2026-12-02 · 경험치 개편 2/3(검색 경험치)
-- 실행: **아직 안 함.** 이종헌이 013_exp_rework.sql을 실행한 뒤(같은 때에 이어서 실행해도 됨), 2/3 PR을 Merge하기 전에
--   Supabase Dashboard > SQL Editor에 전체를 붙여 넣고 Run. 실행한 날짜 · 확인 결과는 이 줄 아래와 PR에 적습니다.
--
-- 무엇을 하나 (docs/PROGRESS_API.md 4장 ⑤ POST /api/search-reward)
--   새 함수 1개: grant_search_reward — 로그인 학생이 빠른 검색창에서 근거 있는 답을 받았을 때의 경험치 지급.
--   새 표는 없습니다. 기록은 기존 reward_log(source 'search', ref_id '<한국 날짜>:<질문 해시>')에 남습니다.
--
-- 안전
--   - 기존 표 · 기존 함수는 건드리지 않습니다. 먼저 실행해도 실서비스는 그대로 동작합니다. 여러 번 실행해도 됩니다.
--   - "근거 있는 답을 받았는지"는 이 함수가 아니라 서버(api/search-reward.js)가 서명 영수증으로 확인한 뒤에 부릅니다.
--   - 숫자(경험치 20 · 하루 3번 · 60)는 이 파일에 없고 서버가 shared/progressRules.js 상수를 인자로 넘깁니다.
--   - 질문 내용은 저장하지 않습니다. p_question_hash는 서버가 소금 · 계정 · 날짜를 섞어 만든 16진수 해시입니다(64자 16진수가 아니면 거절).
--   - service_role만 실행할 수 있습니다(브라우저 anon · authenticated 권한 회수).
--
-- 되돌리기: 코드를 되돌린 뒤 DROP FUNCTION IF EXISTS public.grant_search_reward(uuid, text, text, integer, integer, integer);

-- 결과: result 'ok'(지급) | 'already'(오늘 같은 질문으로 이미 받음) | 'cap'(오늘 횟수 · 합계 상한), gained_exp, today_count(이 요청 뒤 오늘 받은 횟수)
CREATE OR REPLACE FUNCTION public.grant_search_reward(
  p_user_id uuid,
  p_email text,
  p_question_hash text,
  p_reward_exp integer,
  p_daily_count integer,
  p_daily_cap integer
)
RETURNS TABLE (result text, gained_exp integer, today_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_kst_today date := (v_now AT TIME ZONE 'Asia/Seoul')::date;
  v_ref text;
  v_today_count integer := 0;
  v_today_exp integer := 0;
  v_inserted integer := 0;
BEGIN
  IF p_question_hash IS NULL OR p_question_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'grant_search_reward: question hash must be 64 hex chars';
  END IF;
  v_ref := to_char(v_kst_today, 'YYYY-MM-DD') || ':' || p_question_hash;

  INSERT INTO public.profiles (user_id, email)
  VALUES (p_user_id, p_email)
  ON CONFLICT (user_id) DO NOTHING;

  -- 같은 사용자의 요청이 겹쳐도(연타 · 동시 요청) 한 번에 하나씩 처리되게 프로필 줄을 잠급니다.
  PERFORM 1 FROM public.profiles pr WHERE pr.user_id = p_user_id FOR UPDATE;

  SELECT COUNT(*)::integer, COALESCE(SUM(rl.exp), 0)::integer
  INTO v_today_count, v_today_exp
  FROM public.reward_log rl
  WHERE rl.user_id = p_user_id
    AND rl.source = 'search'
    AND (rl.created_at AT TIME ZONE 'Asia/Seoul')::date = v_kst_today;

  -- 오늘 같은 질문으로 이미 받음
  IF EXISTS (
    SELECT 1 FROM public.reward_log rl
    WHERE rl.user_id = p_user_id AND rl.source = 'search' AND rl.ref_id = v_ref
  ) THEN
    RETURN QUERY SELECT 'already'::text, 0, v_today_count;
    RETURN;
  END IF;

  IF v_today_count >= p_daily_count OR v_today_exp + p_reward_exp > p_daily_cap THEN
    RETURN QUERY SELECT 'cap'::text, 0, v_today_count;
    RETURN;
  END IF;

  INSERT INTO public.reward_log (user_id, source, ref_id, exp, points, created_at)
  VALUES (p_user_id, 'search', v_ref, p_reward_exp, 0, v_now)
  ON CONFLICT (user_id, source, ref_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN QUERY SELECT 'already'::text, 0, v_today_count;
    RETURN;
  END IF;

  UPDATE public.profiles pr
  SET total_exp = pr.total_exp + p_reward_exp,
      updated_at = v_now
  WHERE pr.user_id = p_user_id;

  RETURN QUERY SELECT 'ok'::text, p_reward_exp, v_today_count + 1;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_search_reward(uuid, text, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_search_reward(uuid, text, text, integer, integer, integer) TO service_role;

-- 실행 뒤 확인(SQL Editor에서):
--   SELECT has_function_privilege('anon', 'public.grant_search_reward(uuid, text, text, integer, integer, integer)', 'EXECUTE');  -- false
--   SELECT has_function_privilege('service_role', 'public.grant_search_reward(uuid, text, text, integer, integer, integer)', 'EXECUTE');  -- true
