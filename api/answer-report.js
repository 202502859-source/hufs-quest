/*
 * Vercel 서버 함수: 검색 답변 "틀린 내용 제보하기" (POST /api/answer-report, 로그인 필수, 12/4 PM 결정 · 동결 예외)
 * - 지도 신고(api/map-report.js)와 같은 구조: authenticateStudent 재사용(401 · 403 · 1분 60회 429).
 * - 입력 검사 shared/answerReport.js → submit_answer_report(supabase/016_answer_reports.sql)가 하루 한도(계정 10 · env 전체 300) 확인과 저장을 한 번에.
 * - 경험치 보상 없음. 팀이 Table Editor에서 status를 fixed · rejected로 바꿉니다(docs/OPERATIONS.md 3장).
 * - 응답: 200 { result: "received" } · 400 { error: "invalid_report", problems } · 429 { error: "report_limited", reason, limit }.
 * - 로그: api · result · ms만. 질문 · 답변 · 이메일 · user_id는 남기지 않습니다. AI는 부르지 않습니다.
 * env는 VERCEL_ENV === "production"이면 production, 나머지는 preview.
 */
import { validateAnswerReport } from "../shared/answerReport.js";
import { authenticateStudent, logServerError, readJsonBody } from "./_lib/progressServer.js";
import { reportEnv } from "./map-report.js";

export const ANSWER_REPORT_DAILY_LIMIT = 10; // 계정당 한국 날짜 하루 제보 수
export const ANSWER_REPORT_GLOBAL_DAILY_LIMIT = 300; // env 전체 한국 날짜 하루 제보 수

function logReport(result, startedAt) {
  console.log(JSON.stringify({ api: "answer-report", result, ms: Date.now() - startedAt }));
}

export function createAnswerReportHandler(deps = {}) {
  return async function handler(req, res) {
    const startedAt = Date.now();
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "POST only" });
    }

    const auth = await authenticateStudent(req, res, deps);
    if (!auth) return;

    const body = await readJsonBody(req);
    if (body === null) return res.status(400).json({ error: "invalid_json" });

    const checked = validateAnswerReport(body);
    if (!checked.ok) {
      logReport("invalid", startedAt);
      return res.status(400).json({ error: "invalid_report", problems: checked.problems });
    }
    const report = checked.value;

    try {
      const { data, error } = await auth.supabase.rpc("submit_answer_report", {
        p_user_id: auth.userId,
        p_env: reportEnv(deps.vercelEnv ?? process.env.VERCEL_ENV),
        p_question: report.question,
        p_answer: report.answer,
        p_sources: report.sources,
        p_lang: report.lang,
        p_flags: report.flags,
        p_user_limit: ANSWER_REPORT_DAILY_LIMIT,
        p_global_limit: ANSWER_REPORT_GLOBAL_DAILY_LIMIT,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.result === "limited") {
        logReport("limited", startedAt);
        return res.status(429).json({ error: "report_limited", reason: row.reason === "global" ? "global" : "day", limit: ANSWER_REPORT_DAILY_LIMIT });
      }
      if (row?.result !== "ok") throw { code: "bad_rpc_result" };
      logReport("received", startedAt);
      return res.status(200).json({ result: "received" });
    } catch (error) {
      logServerError("answer-report", error);
      return res.status(500).json({ error: "report_save_failed" });
    }
  };
}

export default createAnswerReportHandler();
