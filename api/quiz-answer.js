/*
 * Vercel 서버 함수: 퀴즈 답 기록 및 경험치 지급 (POST /api/quiz-answer)
 * 요청은 세 가지입니다(서버 함수 개수를 늘리지 않으려고 한 주소를 같이 씁니다). 규칙: docs/PROGRESS_API.md 4장 「경험치 개편 규칙」(12/2)
 * - O/X 퀴즈: { questionId, choice } (choice: true = O, false = X)
 *   정답 여부는 서버가, 중복 지급 · 연속 보너스 · 하루 5개 · 하루 120 상한은 DB 함수(record_quiz_answer_v2)가 한국 날짜로 판단합니다.
 *   응답에 streak: { count, bonus }가 붙습니다(연속 정답 연출용).
 * - 스탬프 랠리 부스: { kind: "booth", buildingId, choiceIds: [보기 id, 보기 id] } (12/2 개발팀 결정: 하루 2문제)
 *   서버가 shared/stampRally.js로 오늘(한국 날짜)의 두 문제를 다시 골라 보기 id로 채점합니다(화면에서 보기 순서를 섞어도 같음).
 *   두 문제를 모두 맞아야 정답(p_correct)입니다. DB 함수(answer_rally_booth, 그대로)가 스탬프 지급(경험치 20, 날짜 · 부스당 1회) ·
 *   오답 시 부스 잠금을 한 번에 처리합니다(12/2 23시: 반납 없음, supabase/015_booth_no_return.sql. returned는 늘 null). 응답의 results는 문제별 정답 여부입니다.
 *   배포 직후 옛 화면이 보내는 보기 1개짜리 요청(choiceId · choiceIndex)은 스탬프를 건드리지 않고 409 booth_refresh_required(새로고침 안내)로 돌려보냅니다.
 *   완주 보상은 api/quest-complete.js("stampRally")가 줍니다.
 * - 팻말(시설 안내문) 열어 봄: { kind: "sign", buildingId } → DB 함수(record_sign_view)가 기록하고 잠긴 부스를 풉니다.
 * 숫자는 모두 shared/progressRules.js 상수를 인자로 넘깁니다.
 */
import { QUIZ } from "../src/data/quiz.js";
import {
  QUIZ_DAILY_CAP,
  QUIZ_DAILY_REWARD_COUNT,
  QUIZ_REWARD_EXP,
  QUIZ_STREAK_MAX_BONUS,
  QUIZ_STREAK_STEP,
  STAMP_EXP,
  kstToday,
  levelFromTotalExp,
} from "../shared/progressRules.js";
import { gradeBoothChoices, isRallyStop } from "../shared/stampRally.js";
import { authenticateStudent, logServerError, buildProgress, getCurrentTotalExp, readJsonBody } from "./_lib/progressServer.js";

const ANSWER_MAP = new Map(QUIZ.map((q) => [q.id, q.answer]));
const firstRow = (data) => (Array.isArray(data) ? data[0] : data);

// 부스 답: { result: "ok" | "already" | "locked" | "wrong", correct, results, gained, returned, leveledUp, progress }
async function handleBooth(auth, body, now, res) {
  if (typeof body.buildingId !== "string" || !isRallyStop(body.buildingId)) {
    return res.status(400).json({ error: "invalid_booth_answer" });
  }
  // 옛 화면(하루 1문제 때)의 요청: 채점하지 않고 DB도 부르지 않습니다(스탬프 · 잠금이 바뀌지 않음). 화면을 새로고침하라고 알립니다.
  if (!("choiceIds" in body) && ("choiceId" in body || "choiceIndex" in body)) {
    return res.status(409).json({ error: "booth_refresh_required", message: "부스 문제가 하루 2문제로 바뀌었어요. 화면을 새로고침한 뒤 다시 풀어 주세요." });
  }
  const today = kstToday(now);
  const graded = gradeBoothChoices(body.buildingId, today, body.choiceIds);
  if (graded === null) return res.status(400).json({ error: "invalid_booth_answer" });
  const { correct, results } = graded;

  const beforeLevel = levelFromTotalExp(await getCurrentTotalExp(auth.supabase, auth.userId)).level;
  const { data, error } = await auth.supabase.rpc("answer_rally_booth", {
    p_user_id: auth.userId,
    p_email: auth.email,
    p_building_id: body.buildingId,
    p_correct: correct,
    p_stamp_exp: STAMP_EXP,
  });
  if (error) throw error;

  const row = firstRow(data);
  const progress = await buildProgress(auth.supabase, auth.userId, auth.email, now);
  return res.status(200).json({
    result: row?.result ?? "wrong",
    correct,
    results,
    gained: { exp: Number(row?.gained_exp ?? 0), points: 0 },
    returned: row?.returned_building ?? null,
    leveledUp: progress.level > beforeLevel,
    progress,
  });
}

// 팻말 열어 봄: { result: "unlocked" | "ok", progress }
async function handleSign(auth, body, now, res) {
  if (typeof body.buildingId !== "string" || !isRallyStop(body.buildingId)) {
    return res.status(400).json({ error: "invalid_sign_view" });
  }
  const { data, error } = await auth.supabase.rpc("record_sign_view", {
    p_user_id: auth.userId,
    p_email: auth.email,
    p_building_id: body.buildingId,
  });
  if (error) throw error;
  const progress = await buildProgress(auth.supabase, auth.userId, auth.email, now);
  return res.status(200).json({ result: firstRow(data)?.result ?? "ok", progress });
}

export function createQuizAnswerHandler(deps = {}) {
  const answers = deps.answerMap ?? ANSWER_MAP;

  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "POST only" });
    }

    const auth = await authenticateStudent(req, res, deps);
    if (!auth) return;

    const body = await readJsonBody(req);
    const now = deps.now ? deps.now() : new Date();

    if (body && body.kind === "booth") {
      try {
        return await handleBooth(auth, body, now, res);
      } catch (error) {
        logServerError("quiz-answer-booth", error);
        return res.status(500).json({ error: "booth_save_failed" });
      }
    }
    if (body && body.kind === "sign") {
      try {
        return await handleSign(auth, body, now, res);
      } catch (error) {
        logServerError("quiz-answer-sign", error);
        return res.status(500).json({ error: "sign_save_failed" });
      }
    }

    if (!body || typeof body.questionId !== "string" || typeof body.choice !== "boolean" || !answers.has(body.questionId)) {
      return res.status(400).json({ error: "invalid_quiz_answer" });
    }

    const correct = body.choice === answers.get(body.questionId);

    try {
      const beforeExp = await getCurrentTotalExp(auth.supabase, auth.userId);
      const beforeLevel = levelFromTotalExp(beforeExp).level;

      const { data, error } = await auth.supabase.rpc("record_quiz_answer_v2", {
        p_user_id: auth.userId,
        p_email: auth.email,
        p_question_id: body.questionId,
        p_correct: correct,
        p_reward_exp: QUIZ_REWARD_EXP,
        p_streak_step: QUIZ_STREAK_STEP,
        p_streak_max_bonus: QUIZ_STREAK_MAX_BONUS,
        p_daily_count: QUIZ_DAILY_REWARD_COUNT,
        p_daily_cap: QUIZ_DAILY_CAP,
      });
      if (error) throw error;

      const row = firstRow(data);
      const progress = await buildProgress(auth.supabase, auth.userId, auth.email, now);
      const leveledUp = progress.level > beforeLevel;

      return res.status(200).json({
        result: row?.result ?? "wrong",
        correct,
        gained: { exp: Number(row?.gained_exp ?? 0), points: 0 },
        streak: { count: Number(row?.streak_count ?? 0), bonus: Number(row?.bonus_exp ?? 0) },
        leveledUp,
        progress,
      });
    } catch (error) {
      logServerError("quiz-answer", error);
      return res.status(500).json({ error: "quiz_save_failed" });
    }
  };
}

export default createQuizAnswerHandler();
