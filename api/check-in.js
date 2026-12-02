/*
 * Vercel 서버 함수: 하루 첫 접속(출석) 경험치 지급 (POST /api/check-in)
 * - 한국 시간(Asia/Seoul) 자정 기준 하루 1회. 12/2부터 포인트 5 대신 경험치 10 + 연속 보너스
 *   (연속 n일째 +5 × (n − 1), 7일째 +30이 상한, 8일째는 1일째로 — shared/progressRules.js checkInOutcome).
 * - 연속 일수 판정과 지급은 DB 함수 daily_check_in_v2(supabase/013_exp_rework.sql)가 한 번에 합니다. 숫자는 여기서 인자로 넘깁니다.
 * - 응답: { result: "ok" | "already", gained: { exp, points: 0 }, streak: { day, base, bonus }(ok일 때만), leveledUp, progress }
 */
import { CHECKIN_CYCLE_DAYS, CHECKIN_EXP, CHECKIN_STREAK_STEP, levelFromTotalExp } from "../shared/progressRules.js";
import { authenticateStudent, logServerError, buildProgress, getCurrentTotalExp } from "./_lib/progressServer.js";

export function createCheckInHandler(deps = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "POST only" });
    }

    const auth = await authenticateStudent(req, res, deps);
    if (!auth) return;

    try {
      const beforeLevel = levelFromTotalExp(await getCurrentTotalExp(auth.supabase, auth.userId)).level;
      const { data, error } = await auth.supabase.rpc("daily_check_in_v2", {
        p_user_id: auth.userId,
        p_email: auth.email,
        p_base_exp: CHECKIN_EXP,
        p_streak_step: CHECKIN_STREAK_STEP,
        p_cycle_days: CHECKIN_CYCLE_DAYS,
      });
      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      const now = deps.now ? deps.now() : new Date();
      const progress = await buildProgress(auth.supabase, auth.userId, auth.email, now);
      const result = row?.result ?? "already";
      const exp = Number(row?.gained_exp ?? 0);
      const bonus = Number(row?.bonus_exp ?? 0);

      return res.status(200).json({
        result,
        gained: { exp, points: 0 },
        ...(result === "ok" ? { streak: { day: Number(row?.streak_day ?? 1), base: exp - bonus, bonus } } : {}),
        leveledUp: progress.level > beforeLevel,
        progress,
      });
    } catch (error) {
      logServerError("check-in", error);
      return res.status(500).json({ error: "checkin_save_failed" });
    }
  };
}

export default createCheckInHandler();
