/*
 * Vercel 서버 함수: 지도 신고 보상 알림 가져가기 (POST /api/reward-notices, 로그인 필수)
 * - 팀이 지도 신고를 accepted로 바꾸면 DB 트리거(supabase/010_map_reports.sql)가 경험치를 주고 알림 한 줄을 남깁니다.
 *   알림 표 · 함수 이름(take_event_reward_notices)은 009(옛 행사 제보 보상)에서 만든 것을 그대로 씁니다.
 * - 게임이 접속 중이면 주기적으로(src/data/rewardNotices.js), 아니면 다음 접속 때 이 API를 불러 아직 안 본 알림을 가져갑니다.
 *   가져간 알림은 본 것으로 표시되어 다시 오지 않습니다(take_event_reward_notices).
 * - 응답: { count, exp } — 지도 신고(kind 'map') 알림의 건수 · 경험치 합계만. 신고 id, 내용, user_id는 넣지 않습니다.
 * - 11/28 행사 기능 삭제(PM 결정: 이종헌): 남아 있던 행사 제보 알림(kind 'event')은 가져가서 본 것으로만 표시하고 세지 않습니다
 *   (경험치는 DB가 이미 줬고, 게임에는 행사 문구를 더 띄우지 않음). DB 표 · 데이터는 그대로 둡니다.
 * - 로그: 알림이 있을 때만 { api, count }. 오류는 logServerError(종류만).
 * POST인 이유: 가져가면 본 것으로 바뀌는 요청이라 캐시되면 안 되기 때문입니다.
 */
import { authenticateStudent, logServerError } from "./_lib/progressServer.js";

export function createRewardNoticesHandler(deps = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "POST only" });
    }

    const auth = await authenticateStudent(req, res, deps);
    if (!auth) return;

    try {
      const { data, error } = await auth.supabase.rpc("take_event_reward_notices", { p_user_id: auth.userId });
      if (error) throw error;
      const rows = (Array.isArray(data) ? data : []).filter((row) => row?.kind === "map");
      const exp = rows.reduce((sum, row) => sum + Math.max(0, Number(row?.exp) || 0), 0);
      const count = rows.length;
      if (count) console.log(JSON.stringify({ api: "reward-notices", count }));
      return res.status(200).json({ count, exp });
    } catch (error) {
      logServerError("reward-notices", error);
      return res.status(500).json({ error: "notice_load_failed" });
    }
  };
}

export default createRewardNoticesHandler();
