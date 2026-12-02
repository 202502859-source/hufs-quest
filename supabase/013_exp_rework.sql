-- 작성: 이종헌(Claude 작성), 2026-12-02 · 경험치 개편 1/3(규칙 · 서버)
-- 실행: **아직 안 함.** 이종헌이 이 PR을 Merge하기 전에 Supabase Dashboard > SQL Editor에 전체를 붙여 넣고 Run.
--   순서: ① 이 SQL 실행 → ② PR Preview에서 확인(퀴즈 · 부스 · 출석 저장은 이 SQL이 있어야 동작) → ③ Merge.
--   실행한 날짜 · 확인 결과는 이 줄 아래와 PR에 적습니다.
--
-- 무엇을 하나 (docs/PROGRESS_API.md 4장 「경험치 개편 규칙」)
--   새 표 2개: daily_state(오늘의 퀴즈 연속 정답 수) · rally_booth_state(오늘 부스별 스탬프 보유 · 잠금 · 틀린 횟수 · 팻말 열어 본 시각)
--   새 함수 4개: record_quiz_answer_v2 · daily_check_in_v2 · answer_rally_booth · record_sign_view
--
-- 안전
--   - 기존 표 · 기존 함수(record_quiz_answer · complete_quest · daily_check_in)는 지우지도 바꾸지도 않습니다.
--     그래서 이 SQL을 먼저 실행해도 Merge 전 실서비스(옛 코드)는 그대로 동작합니다.
--   - 여러 번 실행해도 됩니다(IF NOT EXISTS · CREATE OR REPLACE · DROP POLICY IF EXISTS).
--   - 숫자(경험치 10 · 연속 보너스 · 하루 5개 · 120 · 출석 10 · 5 · 7일)는 이 파일에 없고, 서버가 shared/progressRules.js 상수를 인자로 넘깁니다.
--   - 새 표 2개 모두 RLS를 켜고 본인 조회만 허용합니다(쓰기는 서버 service_role 전용). 새 함수 4개는 service_role만 실행할 수 있습니다.
--   - profiles.points 칸은 그대로 둡니다(12/2부터 새로 주지 않을 뿐).
--
-- 되돌리기(문제가 생기면): 코드를 되돌린 뒤 맨 아래 주석의 DROP 문을 실행합니다. reward_log · profiles는 건드리지 않습니다.

CREATE TABLE IF NOT EXISTS public.daily_state (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kst_date date NOT NULL,
  quiz_streak integer NOT NULL DEFAULT 0 CHECK (quiz_streak >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kst_date)
);

CREATE TABLE IF NOT EXISTS public.rally_booth_state (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kst_date date NOT NULL,
  building_id text NOT NULL,
  held boolean NOT NULL DEFAULT false,
  earned_at timestamptz,
  locked boolean NOT NULL DEFAULT false,
  wrong_count integer NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
  sign_viewed_at timestamptz,
  PRIMARY KEY (user_id, kst_date, building_id)
);

ALTER TABLE public.daily_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rally_booth_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "daily_state_select_own" ON public.daily_state;
CREATE POLICY "daily_state_select_own" ON public.daily_state
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "rally_booth_state_select_own" ON public.rally_booth_state;
CREATE POLICY "rally_booth_state_select_own" ON public.rally_booth_state
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- 퀴즈 답 기록 · 경험치 지급(연속 보너스 · 하루 개수 · 하루 합계 상한). shared/progressRules.js quizAnswerOutcome과 같은 규칙.
--   p_reward_exp 정답 경험치(10) · p_streak_step 연속 한 번마다 더하는 값(10) · p_streak_max_bonus 보너스 상한(20)
--   p_daily_count 하루에 경험치를 주는 정답 수(5) · p_daily_cap 하루 합계 상한(120)
-- 결과: result 'ok' | 'wrong' | 'already' | 'cap', gained_exp 받은 합계, bonus_exp 그중 연속 보너스, streak_count 이 답 뒤의 연속 수
CREATE OR REPLACE FUNCTION public.record_quiz_answer_v2(
  p_user_id uuid,
  p_email text,
  p_question_id text,
  p_correct boolean,
  p_reward_exp integer,
  p_streak_step integer,
  p_streak_max_bonus integer,
  p_daily_count integer,
  p_daily_cap integer
)
RETURNS TABLE (result text, gained_exp integer, bonus_exp integer, streak_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_kst_today date := (v_now AT TIME ZONE 'Asia/Seoul')::date;
  v_already_rewarded boolean := false;
  v_streak integer := 0;
  v_today_exp integer := 0;
  v_today_count integer := 0;
  v_bonus integer := 0;
  v_gain integer := 0;
  v_inserted_reward integer := 0;
BEGIN
  INSERT INTO public.profiles (user_id, email)
  VALUES (p_user_id, p_email)
  ON CONFLICT (user_id) DO NOTHING;

  -- 같은 사용자의 요청이 겹쳐도 한 번에 하나씩 처리되게 프로필 줄을 잠급니다.
  PERFORM 1 FROM public.profiles pr WHERE pr.user_id = p_user_id FOR UPDATE;

  SELECT ql.rewarded INTO v_already_rewarded
  FROM public.quiz_log ql
  WHERE ql.user_id = p_user_id AND ql.question_id = p_question_id;

  IF NOT FOUND THEN
    INSERT INTO public.quiz_log (user_id, question_id, correct, rewarded, answered_at, rewarded_at)
    VALUES (p_user_id, p_question_id, p_correct, false, v_now, NULL);
    v_already_rewarded := false;
  ELSIF p_correct THEN
    UPDATE public.quiz_log ql
    SET correct = true
    WHERE ql.user_id = p_user_id AND ql.question_id = p_question_id;
  END IF;

  INSERT INTO public.daily_state (user_id, kst_date)
  VALUES (p_user_id, v_kst_today)
  ON CONFLICT (user_id, kst_date) DO NOTHING;

  SELECT ds.quiz_streak INTO v_streak
  FROM public.daily_state ds
  WHERE ds.user_id = p_user_id AND ds.kst_date = v_kst_today;

  -- 오답: 어떤 문제든 연속을 0으로
  IF NOT p_correct THEN
    UPDATE public.daily_state ds
    SET quiz_streak = 0, updated_at = v_now
    WHERE ds.user_id = p_user_id AND ds.kst_date = v_kst_today;
    RETURN QUERY SELECT 'wrong'::text, 0, 0, 0;
    RETURN;
  END IF;

  -- 이미 경험치를 받은 문제: 연속은 그대로
  IF v_already_rewarded THEN
    RETURN QUERY SELECT 'already'::text, 0, 0, v_streak;
    RETURN;
  END IF;

  SELECT COALESCE(SUM(rl.exp), 0)::integer, (COUNT(*) FILTER (WHERE rl.exp > 0))::integer
  INTO v_today_exp, v_today_count
  FROM public.reward_log rl
  WHERE rl.user_id = p_user_id
    AND rl.source = 'quiz'
    AND (rl.created_at AT TIME ZONE 'Asia/Seoul')::date = v_kst_today;

  -- 오늘 줄 수 있는 만큼 다 줌: 풀 수는 있지만 0, 연속은 그대로
  IF v_today_count >= p_daily_count OR v_today_exp >= p_daily_cap THEN
    RETURN QUERY SELECT 'cap'::text, 0, 0, v_streak;
    RETURN;
  END IF;

  v_streak := v_streak + 1;
  v_bonus := GREATEST(0, LEAST(p_streak_max_bonus, p_streak_step * (v_streak - 1)));
  v_gain := LEAST(p_reward_exp + v_bonus, p_daily_cap - v_today_exp);

  INSERT INTO public.reward_log (user_id, source, ref_id, exp, points, created_at)
  VALUES (p_user_id, 'quiz', p_question_id, v_gain, 0, v_now)
  ON CONFLICT (user_id, source, ref_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted_reward = ROW_COUNT;

  IF v_inserted_reward = 0 THEN
    RETURN QUERY SELECT 'already'::text, 0, 0, v_streak - 1;
    RETURN;
  END IF;

  UPDATE public.quiz_log ql
  SET rewarded = true, rewarded_at = v_now
  WHERE ql.user_id = p_user_id AND ql.question_id = p_question_id;

  UPDATE public.profiles pr
  SET total_exp = pr.total_exp + v_gain,
      updated_at = v_now
  WHERE pr.user_id = p_user_id;

  UPDATE public.daily_state ds
  SET quiz_streak = v_streak, updated_at = v_now
  WHERE ds.user_id = p_user_id AND ds.kst_date = v_kst_today;

  RETURN QUERY SELECT 'ok'::text, v_gain, GREATEST(0, v_gain - p_reward_exp), v_streak;
END;
$$;

-- 출석(하루 첫 접속) 경험치 + 연속 보너스. shared/progressRules.js checkInOutcome과 같은 규칙.
--   p_base_exp 출석 경험치(10) · p_streak_step 연속 하루마다 더하는 값(5) · p_cycle_days 주기(7 — 8일째는 1일째로)
-- 연속 일수는 reward_log의 'check-in' 줄(ref_id = 한국 날짜)이 어제부터 거르지 않고 이어진 날 수로 셉니다.
-- 12/2 이전의 출석 줄(포인트 5)도 같은 모양이라 연속에 셉니다.
-- 결과: result 'ok' | 'already', gained_exp 받은 합계, bonus_exp 그중 연속 보너스, streak_day 연속 며칠째(1~p_cycle_days)
CREATE OR REPLACE FUNCTION public.daily_check_in_v2(
  p_user_id uuid,
  p_email text,
  p_base_exp integer,
  p_streak_step integer,
  p_cycle_days integer
)
RETURNS TABLE (result text, gained_exp integer, bonus_exp integer, streak_day integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_kst_today date := (v_now AT TIME ZONE 'Asia/Seoul')::date;
  v_run integer := 0;
  v_day integer := 1;
  v_bonus integer := 0;
  v_inserted integer := 0;
BEGIN
  INSERT INTO public.profiles (user_id, email)
  VALUES (p_user_id, p_email)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM 1 FROM public.profiles pr WHERE pr.user_id = p_user_id FOR UPDATE;

  -- 어제부터 거꾸로, 출석 줄이 이어진 날 수(오늘 제외). 400일에서 멈춥니다(끝없이 돌지 않게).
  WHILE v_run < 400 AND EXISTS (
    SELECT 1 FROM public.reward_log rl
    WHERE rl.user_id = p_user_id
      AND rl.source = 'check-in'
      AND rl.ref_id = to_char(v_kst_today - (v_run + 1), 'YYYY-MM-DD')
  ) LOOP
    v_run := v_run + 1;
  END LOOP;

  v_day := (v_run % GREATEST(1, p_cycle_days)) + 1;
  v_bonus := p_streak_step * (v_day - 1);

  INSERT INTO public.reward_log (user_id, source, ref_id, exp, points, created_at)
  VALUES (p_user_id, 'check-in', to_char(v_kst_today, 'YYYY-MM-DD'), p_base_exp + v_bonus, 0, v_now)
  ON CONFLICT (user_id, source, ref_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN QUERY SELECT 'already'::text, 0, 0, 0;
    RETURN;
  END IF;

  UPDATE public.profiles pr
  SET total_exp = pr.total_exp + p_base_exp + v_bonus,
      updated_at = v_now
  WHERE pr.user_id = p_user_id;

  RETURN QUERY SELECT 'ok'::text, p_base_exp + v_bonus, v_bonus, v_day;
END;
$$;

-- 스탬프 랠리 부스 답. 정답 여부(p_correct)는 서버(api/quiz-answer.js)가 shared/stampRally.js로 채점해 넘깁니다.
-- shared/stampRally.js rallyBoothAnswer와 같은 규칙.
--   정답: 스탬프를 받음. 경험치(p_stamp_exp)는 그 날짜 · 그 부스에서 처음일 때만(reward_log UNIQUE), 반납됐다가 다시 받으면 0.
--   오답: ① 오늘 가장 최근에 받은 스탬프 1개 반납(없으면 반납 없음) ② 이 부스 잠금(팻말을 다시 열어야 풀림). 받은 경험치는 깎지 않음.
--   들고 있는 부스는 'already', 잠긴 부스는 'locked'(반납 없음).
-- 결과: result 'ok' | 'already' | 'locked' | 'wrong', gained_exp, returned_building(반납된 건물 id 또는 NULL)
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
  v_returned text := NULL;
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

  IF NOT p_correct THEN
    SELECT rb.building_id INTO v_returned
    FROM public.rally_booth_state rb
    WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.held
    ORDER BY rb.earned_at DESC NULLS LAST, rb.building_id
    LIMIT 1;

    IF v_returned IS NOT NULL THEN
      UPDATE public.rally_booth_state rb
      SET held = false
      WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = v_returned;
    END IF;

    UPDATE public.rally_booth_state rb
    SET locked = true, wrong_count = rb.wrong_count + 1
    WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = p_building_id;

    RETURN QUERY SELECT 'wrong'::text, 0, v_returned;
    RETURN;
  END IF;

  UPDATE public.rally_booth_state rb
  SET held = true, earned_at = v_now
  WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = p_building_id;

  -- 경험치는 날짜 · 부스당 1회: 이미 줄이 있으면(반납됐다가 다시 받음, 또는 옛 코드의 경험치 0 줄) 0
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

-- 팻말(시설 안내문)을 열어 본 기록. 잠긴 부스였으면 잠금을 풉니다.
-- 결과: result 'unlocked'(잠금이 풀림) | 'ok'(잠겨 있지 않았음)
CREATE OR REPLACE FUNCTION public.record_sign_view(
  p_user_id uuid,
  p_email text,
  p_building_id text
)
RETURNS TABLE (result text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_kst_today date := (v_now AT TIME ZONE 'Asia/Seoul')::date;
  v_locked boolean := false;
BEGIN
  INSERT INTO public.profiles (user_id, email)
  VALUES (p_user_id, p_email)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM 1 FROM public.profiles pr WHERE pr.user_id = p_user_id FOR UPDATE;

  INSERT INTO public.rally_booth_state (user_id, kst_date, building_id)
  VALUES (p_user_id, v_kst_today, p_building_id)
  ON CONFLICT (user_id, kst_date, building_id) DO NOTHING;

  SELECT rb.locked INTO v_locked
  FROM public.rally_booth_state rb
  WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = p_building_id;

  UPDATE public.rally_booth_state rb
  SET locked = false, sign_viewed_at = v_now
  WHERE rb.user_id = p_user_id AND rb.kst_date = v_kst_today AND rb.building_id = p_building_id;

  IF v_locked THEN
    RETURN QUERY SELECT 'unlocked'::text;
  ELSE
    RETURN QUERY SELECT 'ok'::text;
  END IF;
END;
$$;

-- 브라우저(anon · authenticated)는 부를 수 없고 서버(service_role)만 부릅니다.
REVOKE ALL ON FUNCTION public.record_quiz_answer_v2(uuid, text, text, boolean, integer, integer, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_quiz_answer_v2(uuid, text, text, boolean, integer, integer, integer, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.daily_check_in_v2(uuid, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_check_in_v2(uuid, text, integer, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.answer_rally_booth(uuid, text, text, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.answer_rally_booth(uuid, text, text, boolean, integer) TO service_role;

REVOKE ALL ON FUNCTION public.record_sign_view(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_sign_view(uuid, text, text) TO service_role;

-- 실행 뒤 확인(SQL Editor에서):
--   SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('daily_state', 'rally_booth_state');  -- 둘 다 true
--   SELECT proname FROM pg_proc WHERE proname IN ('record_quiz_answer_v2', 'daily_check_in_v2', 'answer_rally_booth', 'record_sign_view');  -- 4줄
--   SELECT has_function_privilege('anon', 'public.answer_rally_booth(uuid, text, text, boolean, integer)', 'EXECUTE');  -- false
--
-- 되돌리기(코드를 먼저 되돌린 뒤):
--   DROP FUNCTION IF EXISTS public.record_quiz_answer_v2(uuid, text, text, boolean, integer, integer, integer, integer, integer);
--   DROP FUNCTION IF EXISTS public.daily_check_in_v2(uuid, text, integer, integer, integer);
--   DROP FUNCTION IF EXISTS public.answer_rally_booth(uuid, text, text, boolean, integer);
--   DROP FUNCTION IF EXISTS public.record_sign_view(uuid, text, text);
--   DROP TABLE IF EXISTS public.rally_booth_state;
--   DROP TABLE IF EXISTS public.daily_state;
