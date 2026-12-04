/*
 * 검색 답변 "틀린 내용 제보하기"(12/4) — 보낼 값 만들기 · 서버 호출 · 응답 문구. 화면은 src/scenes/DialogScene.js, 서버는 api/answer-report.js.
 * - 게스트는 보내지 않고 "재학생 로그인 후 제보할 수 있어요"(answerReportEntry).
 * - 진짜 로그인(AUTH_MODE real)이면 서버로, 가짜 로그인(로컬 개발 · 캡처)이면 서버 없이 접수된 것처럼 답합니다(?mock=error면 실패, ?mock=slow면 3초 늦게).
 * - 질문 · 답변 · 토큰을 콘솔 · 저장소에 남기지 않습니다.
 */
import { ANSWER_REPORT_LIMITS, ANSWER_REPORT_MODES } from "../../shared/answerReport.js";
import { AUTH_MODE, getAccessToken } from "./auth.js";

const ENDPOINT = "/api/answer-report";
const TIMEOUT_MS = 10_000;

// 제보 버튼을 보여 줄 답인지: 답 글이 있는 종류(ai · evidence · local · campus)만. none · busy · limit · clarify는 제보할 답이 없습니다.
export const isReportableAnswer = (result) =>
  Boolean(result && ANSWER_REPORT_MODES.includes(result.mode) && typeof result.answer === "string" && result.answer.trim());

// 버튼을 눌렀을 때: 게스트면 "guest"(로그인 안내), 재학생이면 "confirm"(네 · 아니요 확인)
export const answerReportEntry = ({ guest }) => (guest ? "guest" : "confirm");

const cut = (text, max) => [...String(text ?? "").trim()].slice(0, max).join("");

/*
 * 화면에 보여 준 질문 · 답(askQuestion 결과) → 보낼 제보.
 * 출처는 https 주소만 앞에서부터 5개(같은 주소는 한 번), flags는 답변에 이미 있는 표시만.
 */
export function buildAnswerReportPayload(question, result, lang) {
  const urls = [];
  for (const s of result?.sources || []) {
    const url = typeof s?.url === "string" ? s.url.trim() : "";
    if (url.startsWith("https://") && !urls.includes(url)) urls.push(url);
    if (urls.length >= ANSWER_REPORT_LIMITS.sources) break;
  }
  const flags = { mode: result.mode };
  if (result.mode === "evidence" || result.mode === "local") flags.evidence = true;
  if (result.pinned === true) flags.pinned = true;
  if (result.cached === true) flags.cached = true;
  if (result.mode === "campus" || (result.sources || []).some((s) => s?.campus)) flags.campus = true;
  if (result.termBasis?.label) flags.term = true;
  return {
    question: cut(question, ANSWER_REPORT_LIMITS.question),
    answer: cut(result.answer, ANSWER_REPORT_LIMITS.answer),
    sources: urls,
    lang: lang === "en" ? "en" : "ko",
    flags,
  };
}

// 서버 응답 → 화면 문구 키. { key, ok }
export function answerReportResultMessage(status, body) {
  if (status === 200 && body?.result === "received") return { key: "answerReportDone", ok: true };
  if (status === 429) return { key: "answerReportLimit", ok: false };
  if (status === 401 || status === 403) return { key: "answerReportGuest", ok: false };
  return { key: "answerReportFail", ok: false };
}

function mockScenario() {
  try {
    return new URLSearchParams(window.location.search).get("mock");
  } catch {
    return null;
  }
}

// 가짜 로그인용: 서버 없이 접수(200) 또는 ?mock=error면 실패(500)
async function mockSend() {
  const scenario = mockScenario();
  await new Promise((r) => setTimeout(r, scenario === "slow" ? 3000 : 400));
  return scenario === "error" ? { status: 500, body: { error: "mock" } } : { status: 200, body: { result: "received" } };
}

// 제보를 보냅니다. → { status, body }. 토큰이 없으면 { status: 401 }, 네트워크 오류 · 시간 초과면 { status: 0 }.
export async function sendAnswerReport(payload, { fetchImpl = fetch, token, authMode = AUTH_MODE } = {}) {
  if (authMode !== "real") return mockSend();
  const accessToken = token === undefined ? await getAccessToken().catch(() => null) : token;
  if (!accessToken) return { status: 401, body: null };
  try {
    const response = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const type = response.headers?.get?.("content-type") || "";
    const body = type.includes("json") ? await response.json().catch(() => null) : null;
    return { status: response.status, body };
  } catch {
    return { status: 0, body: null };
  }
}
