/*
 * Vercel 서버 함수: 검색 경험치 지급 (POST /api/search-reward) — 12/2 경험치 개편 2/3. docs/PROGRESS_API.md 4장 ⑤
 * - 로그인 학생이 빠른 검색창에서 근거 있는 답(mode "ai" · "evidence")을 받으면 경험치 20, 한국 날짜 하루 3번 · 60까지.
 *   같은 날 같은 질문 반복은 0. 숫자는 shared/progressRules.js 상수를 DB 함수에 인자로 넘깁니다.
 * - 요청: { receipt } — api/ask.js가 답에 붙여 준 서명 영수증(api/_lib/searchReceipt.js)을 그대로 보냅니다.
 *   화면이 "답을 받았다"고 말하는 것을 믿지 않고, 서명 · 계정 · 오늘 날짜 · 10분 유효를 서버가 확인합니다.
 * - 지급 · 반복 · 하루 상한은 DB 함수 grant_search_reward(supabase/014_search_reward.sql)가 한 번에 처리합니다
 *   (reward_log source 'search', ref_id "<날짜>:<질문 해시>").
 * - 이 함수는 AI를 부르지 않습니다. 질문 내용은 받지도 저장하지도 않고, 영수증 · 이메일 · user id는 로그에 남기지 않습니다.
 * - 응답: { result: "ok" | "already" | "cap", gained: { exp, points: 0 }, today: { count, limit }, leveledUp, progress }
 *   400 invalid_receipt(reason) · 401 · 403 · 429 · 500
 */
import { SEARCH_DAILY_CAP, SEARCH_DAILY_COUNT, SEARCH_REWARD_EXP, levelFromTotalExp } from "../shared/progressRules.js";
import { authenticateStudent, logServerError, buildProgress, getCurrentTotalExp, readJsonBody } from "./_lib/progressServer.js";
import { verifySearchReceipt } from "./_lib/searchReceipt.js";

export function createSearchRewardHandler(deps = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "POST only" });
    }

    const auth = await authenticateStudent(req, res, deps);
    if (!auth) return;

    const body = await readJsonBody(req);
    const now = deps.now ? deps.now() : new Date();
    const checked = verifySearchReceipt(body?.receipt, { userId: auth.userId, env: deps.env ?? process.env, now });
    if (!checked.ok) return res.status(400).json({ error: "invalid_receipt", reason: checked.reason });

    try {
      const beforeLevel = levelFromTotalExp(await getCurrentTotalExp(auth.supabase, auth.userId)).level;
      const { data, error } = await auth.supabase.rpc("grant_search_reward", {
        p_user_id: auth.userId,
        p_email: auth.email,
        p_question_hash: checked.questionHash,
        p_reward_exp: SEARCH_REWARD_EXP,
        p_daily_count: SEARCH_DAILY_COUNT,
        p_daily_cap: SEARCH_DAILY_CAP,
      });
      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      const progress = await buildProgress(auth.supabase, auth.userId, auth.email, now);
      return res.status(200).json({
        result: row?.result ?? "cap",
        gained: { exp: Number(row?.gained_exp ?? 0), points: 0 },
        today: { count: Number(row?.today_count ?? progress.daily.searchCount ?? 0), limit: SEARCH_DAILY_COUNT },
        leveledUp: progress.level > beforeLevel,
        progress,
      });
    } catch (error) {
      logServerError("search-reward", error);
      return res.status(500).json({ error: "search_reward_failed" });
    }
  };
}

export default createSearchRewardHandler();
