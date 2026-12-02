-- 스탬프 랠리 부스: 오답이어도 받은 스탬프를 반납하지 않음 (12/2 23시 PM 결정: 이종헌)
-- 규칙 정본: docs/PROGRESS_API.md 4장 "12/2 경험치 개편" 표 · shared/stampRally.js rallyBoothAnswer
--
-- 무엇이 바뀌나
--   answer_rally_booth 함수 하나만 다시 정의합니다(013_exp_rework.sql의 정의에서 "오답이면 가장 최근 스탬프 1개 반납" 단계만 뺌).
--   인자(p_user_id · p_email · p_building_id · p_correct · p_stamp_exp)와 반환 모양(result · gained_exp · returned_building)은 그대로입니다.
--   returned_building 칸은 남기되 늘 NULL입니다.
--   그대로인 것: 정답이면 스탬프 + 경험치(날짜 · 부스당 1회), 오답이면 그 부스 잠금 + 틀린 횟수 +1, 들고 있으면 'already', 잠겨 있으면 'locked',
--               팻말을 열면 풀림(record_sign_view는 바꾸지 않음).
--
-- 안전
--   - 새 표 · 새 칸 · 새 함수가 없습니다. 표의 데이터도 건드리지 않습니다(이미 반납된 스탬프를 되돌려 주지는 않습니다).
--   - 인자 · 반환 모양이 같아, 지금 실서비스 코드(오답 때 returned를 읽는 옛 화면)와도 그대로 맞물립니다:
--     옛 화면은 returned가 null이면 "반납 없음"으로 보고 잠금 안내만 띄웁니다. 그래서 이 SQL을 먼저 실행한 뒤 Merge하면 됩니다.
--   - 여러 번 실행해도 됩니다(CREATE OR REPLACE). 실행 권한은 013과 같이 service_role만입니다(아래에서 한 번 더 고정).
--
-- 되돌리기(문제가 생기면): supabase/013_exp_rework.sql의 answer_rally_booth 함수 정의 전체(CREATE OR REPLACE FUNCTION부터 그 함수 끝까지)만 다시 실행합니다.

CREATE OR REPLACE FUNCTION public.answer_rally_booth(
  p_user_id uuid,
  p_email text,
  p_building_id text,
  p_correct boolean,
  p_stamp_exp integer
)
RETURNS TABLE (result text, gained_exp integer, returned_building text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_kst_today date := (v_now AT TIME ZONE 'Asia/Seoul')::date;
  v_today_text text := to_char((v_now AT TIME ZONE 'Asia/Seoul')::date, 'YYYY-MM-DD');
  v_held boolean := false;
  v_locked boolean := false;
  v_inserted integer := 0;
  v_gain integer := 0;
BEGIN
  INSERT INTO public.profiles (user_id, email)
  VALUES (p_user_id, p_email)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM 1 FROM public.profiles pr WHERE pr.user_id = p_user_id FOR UPDATE;

  -- 옛 코드(12/2 이전)로 오늘 받은 스탬프는 reward_log에만 있습니다. 이 사용자의 오늘 줄을 먼저 옮겨 이어서 씁니다.
  INSERT INTO public.rally_booth_state (user_id, kst_date, building_id, held, earned_at)
  SELECT rl.user_id, v_kst_today, substr(rl.ref_id, length(v_today_text) + 2), true, rl.created_at
  FROM public.reward_log rl
  WHERE rl.user_id = p_user_id
    AND rl.source = 'stamp'
    AND rl.ref_id LIKE v_today_text || ':%'
  ON CONFLICT (user_id, kst_date, building_id) DO NOTHING;

  INSERT INTO public.rally_booth_state (user_id, kst_date, building_id)
  VALUES (p_user_id, v_kst_today, p_building_id)
  ON CONFLICT (user_id, kst_date, building_id) DO NOTHING;

  SELECT rb.held, rb.locked INTO v_held, v_locked
  FROM public.rally_booth_state rb
  WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = p_building_id;

  IF v_held THEN
    RETURN QUERY SELECT 'already'::text, 0, NULL::text;
    RETURN;
  END IF;

  IF v_locked THEN
    RETURN QUERY SELECT 'locked'::text, 0, NULL::text;
    RETURN;
  END IF;

  -- 오답: 이 부스만 잠급니다. 이미 받은 스탬프는 그대로 둡니다(12/2 23시: 반납 없음).
  IF NOT p_correct THEN
    UPDATE public.rally_booth_state rb
    SET locked = true, wrong_count = rb.wrong_count + 1
    WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = p_building_id;

    RETURN QUERY SELECT 'wrong'::text, 0, NULL::text;
    RETURN;
  END IF;

  UPDATE public.rally_booth_state rb
  SET held = true, earned_at = v_now
  WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = p_building_id;

  -- 경험치는 날짜 · 부스당 1회: 이미 줄이 있으면(옛 규칙으로 반납됐다가 다시 받음, 또는 옛 코드의 경험치 0 줄) 0
  INSERT INTO public.reward_log (user_id, source, ref_id, exp, points, created_at)
  VALUES (p_user_id, 'stamp', v_today_text || ':' || p_building_id, p_stamp_exp, 0, v_now)
  ON CONFLICT (user_id, source, ref_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted > 0 THEN
    v_gain := p_stamp_exp;
    UPDATE public.profiles pr
    SET total_exp = pr.total_exp + v_gain,
        updated_at = v_now
    WHERE pr.user_id = p_user_id;
  END IF;

  RETURN QUERY SELECT 'ok'::text, v_gain, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.answer_rally_booth(uuid, text, text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.answer_rally_booth(uuid, text, text, boolean, integer) TO service_role;

-- 실행 뒤 확인
--   SELECT has_function_privilege('anon', 'public.answer_rally_booth(uuid, text, text, boolean, integer)', 'EXECUTE');           -- false
--   SELECT has_function_privilege('authenticated', 'public.answer_rally_booth(uuid, text, text, boolean, integer)', 'EXECUTE');  -- false
--   SELECT position('held = false' in pg_get_functiondef('public.answer_rally_booth(uuid, text, text, boolean, integer)'::regprocedure));  -- 0 (반납 단계가 없음)
