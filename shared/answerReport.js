/*
 * 검색 답변 "틀린 내용 제보하기" 입력 검사 (순수 함수, 서버 api/answer-report.js와 화면 src/data/answerReportApi.js가 함께 씁니다, 12/4 PM 결정)
 * - 지도 신고(shared/mapReport.js)와 같은 모양: 통과하면 { ok, value }, 거절하면 칸 · 코드만 돌려줍니다.
 * - 질문에 전화번호 · 이메일 · 카카오 링크가 있으면 거절합니다(contactProblem 재사용). 답변 · 출처는 학교 공개 문서에서 온 글이라
 *   부서 대표 전화가 들어 있을 수 있어 연락처 검사를 하지 않습니다.
 * - flags는 답변에 이미 있던 표시만 받습니다(아래 ANSWER_REPORT_FLAGS). 모르는 키는 버리지 않고 거절해 저장 내용이 예측 가능하게 합니다.
 * - 질문에 학번처럼 보이는 숫자(20으로 시작하는 연속 9자리, 앞뒤에 다른 숫자 없음)가 있으면 "student_id"로 거절합니다(12/4 검토).
 * - 제보 내용은 로그에 남기지 않습니다.
 */
import { contactProblem, urlProblem } from "./mapReport.js";

export const ANSWER_REPORT_LIMITS = Object.freeze({ question: 200, answer: 3000, sources: 5, url: 300 });
export const ANSWER_REPORT_LANGS = ["ko", "en"];
// 검색 답변 종류(src/data/askApi.js의 mode). 답 글이 있는 것만 제보 버튼이 나옵니다(DialogScene).
export const ANSWER_REPORT_MODES = ["ai", "evidence", "local", "campus"];
// flags에 넣을 수 있는 값: mode(위 목록) + 참/거짓 표시. evidence(근거 원문만 보여 준 답) · pinned · cached · campus(글로벌캠퍼스 안내) · term(학기 기준 표시)
export const ANSWER_REPORT_BOOL_FLAGS = ["evidence", "pinned", "cached", "campus", "term"];

const length = (s) => [...s].length;
// 학번 모양: 20으로 시작하는 연속 9자리(전각 숫자도 NFKC로 바꿔 봄). 10자리 이상 숫자 안의 9자리는 잡지 않습니다.
const STUDENT_ID = /(?<!\d)20\d{7}(?!\d)/;
export const studentIdProblem = (text) => (typeof text === "string" && STUDENT_ID.test(text.normalize("NFKC")) ? "student_id" : null);

function checkText(input, field, max, add, value) {
  const raw = input[field];
  if (raw === undefined || raw === null || (typeof raw === "string" && !raw.trim())) return add(field, "required");
  if (typeof raw !== "string") return add(field, "type");
  const text = raw.trim();
  if (length(text) > max) return add(field, "too_long");
  value[field] = text;
}

/*
 * input: { question, answer, sources?, lang, flags? }
 * 통과: { ok: true, value: { question, answer, sources: [url…], lang, flags: { mode?, evidence?, … } } }
 * 거절: { ok: false, problems: [{ field, code }] } — code: required · type · too_long · too_many · student_id · phone · email · kakao · format · https_only · unknown
 */
export function validateAnswerReport(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, problems: [{ field: "body", code: "type" }] };
  const problems = [];
  const add = (field, code) => {
    problems.push({ field, code });
  };
  const value = {};

  checkText(input, "question", ANSWER_REPORT_LIMITS.question, add, value);
  if (value.question) {
    const contact = studentIdProblem(value.question) ?? contactProblem(value.question);
    if (contact) {
      add("question", contact);
      delete value.question;
    }
  }
  checkText(input, "answer", ANSWER_REPORT_LIMITS.answer, add, value);

  const sources = input.sources ?? [];
  if (!Array.isArray(sources)) add("sources", "type");
  else if (sources.length > ANSWER_REPORT_LIMITS.sources) add("sources", "too_many");
  else {
    const urls = [];
    for (const raw of sources) {
      if (typeof raw !== "string") {
        add("sources", "type");
        break;
      }
      const url = raw.trim();
      const code = urlProblem(url);
      if (code) {
        add("sources", code);
        break;
      }
      if (!urls.includes(url)) urls.push(url);
    }
    value.sources = urls;
  }

  if (!ANSWER_REPORT_LANGS.includes(input.lang)) add("lang", input.lang ? "unknown" : "required");
  else value.lang = input.lang;

  const flags = input.flags ?? {};
  if (!flags || typeof flags !== "object" || Array.isArray(flags)) add("flags", "type");
  else {
    const clean = {};
    for (const [key, v] of Object.entries(flags)) {
      if (key === "mode" && ANSWER_REPORT_MODES.includes(v)) clean.mode = v;
      else if (ANSWER_REPORT_BOOL_FLAGS.includes(key) && typeof v === "boolean") {
        if (v) clean[key] = true;
      } else {
        add("flags", "unknown");
        break;
      }
    }
    value.flags = clean;
  }

  if (problems.length) return { ok: false, problems };
  return { ok: true, value };
}
