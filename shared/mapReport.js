/*
 * 게임 안 지도 신고("실제와 달라요") 입력 검사 (순수 함수, 서버 api/map-report.js와 화면 src/ui/mapReportOverlay.js가 함께 씁니다)
 * - 전화번호 · 이메일 · 카카오 링크 검사(contactProblem · urlProblem)는 11/28 행사 기능 삭제 때 shared/eventReport.js에서 이 파일로 옮겼습니다.
 * - 학교 부서 전화번호가 다르다는 신고는 분류 "phone"만 고르고 번호는 쓰지 않습니다(번호를 쓰면 거절).
 * - 거절하면 어떤 칸이 왜 문제인지 코드만 돌려줍니다. 신고 내용은 로그에 남기지 않습니다.
 */
// 무엇이 다른지: 위치 · 이름 · 운영시간 · 전화번호 · 하는 일 · 기타
export const MAP_REPORT_KINDS = ["location", "name", "hours", "phone", "does", "other"];
export const MAP_REPORT_LIMITS = Object.freeze({ description: 200, url: 300 });
const BUILDING_ID = /^[a-z0-9-]{1,40}$/;

// 숫자 사이 구분자로 쓰이는 문자(하이픈 · 대시 · 점 · 가운뎃점 · 공백 · 괄호 · 밑줄 · 슬래시는 날짜 때문에 제외)
const PHONE_SEPARATORS = /[\s\-‐‑‒–—―.·・_()]/g;
// 구분자를 지운 뒤의 전화번호 모양: 0으로 시작하는 9~11자리(010 · 02 · 031 · 070 …), +82 국제 표기, 15xx · 16xx · 18xx 대표번호
const PHONE_DIGITS = /(?:^|\D)(?:0\d{8,10}|82\d{9,10}|1[568]\d{6})(?!\d)/;
// 이메일: @ 앞뒤 공백 · 전각 @ · 점 앞뒤 공백도 잡음
const EMAIL_LIKE = /[\w.+-]+\s*[@＠]\s*[\w-]+(?:\s*\.\s*[\w-]+)+/i;
// 카카오: kakao.com · kakao.co.kr · 오픈채팅 · 카카오 단축 주소
const KAKAO_TEXT = /kakao\.(?:com|co\.kr)|open\.kakao|pf\.kakao|kko\.to|kakaolink/i;
const KAKAO_HOST = /(^|\.)kakao\.com$|(^|\.)kakao\.co\.kr$|(^|\.)kko\.to$/;

const length = (s) => [...s].length;

// 글 하나에 연락처 · 카카오 링크가 있으면 그 코드("phone" · "email" · "kakao"), 없으면 null.
export function contactProblem(text) {
  if (typeof text !== "string" || !text) return null;
  const normalized = text.normalize("NFKC");
  if (PHONE_DIGITS.test(normalized.replace(PHONE_SEPARATORS, ""))) return "phone";
  if (EMAIL_LIKE.test(normalized)) return "email";
  if (KAKAO_TEXT.test(normalized)) return "kakao";
  return null;
}

// 근거 주소 검사(https://만, 계정 정보 · 카카오 금지). 문제 코드 또는 null.
export function urlProblem(raw) {
  if (length(raw) > MAP_REPORT_LIMITS.url) return "too_long";
  let url;
  try {
    url = new URL(raw);
  } catch {
    return "format";
  }
  if (url.protocol !== "https:" || !raw.startsWith("https://")) return "https_only";
  if (url.username || url.password) return "format";
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!host.includes(".")) return "format";
  if (KAKAO_HOST.test(host)) return "kakao";
  return null;
}

/*
 * input: { buildingId, kind, description, url? }
 * options.buildingIds: 있으면 buildingId가 이 목록(src/data/buildingInfo.js 키)에 있어야 함
 * 통과: { ok: true, value: { buildingId, kind, description, url } } — 앞뒤 공백만 지운 원문, url 없으면 null
 * 거절: { ok: false, problems: [{ field, code }] } — code: required · type · too_long · phone · email · kakao · format · https_only · unknown
 */
export function validateMapReport(input, { buildingIds = null } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, problems: [{ field: "body", code: "type" }] };
  const problems = [];
  const add = (field, code) => problems.push({ field, code });
  const value = {};

  const buildingId = input.buildingId;
  if (buildingId === undefined || buildingId === null || buildingId === "") add("buildingId", "required");
  else if (typeof buildingId !== "string" || !BUILDING_ID.test(buildingId)) add("buildingId", "format");
  else if (buildingIds && !buildingIds.includes(buildingId)) add("buildingId", "unknown");
  else value.buildingId = buildingId;

  if (!MAP_REPORT_KINDS.includes(input.kind)) add("kind", input.kind ? "unknown" : "required");
  else value.kind = input.kind;

  const raw = input.description;
  if (raw === undefined || raw === null || (typeof raw === "string" && !raw.trim())) add("description", "required");
  else if (typeof raw !== "string") add("description", "type");
  else {
    const text = raw.trim();
    if ([...text].length > MAP_REPORT_LIMITS.description) add("description", "too_long");
    const contact = contactProblem(text);
    if (contact) add("description", contact);
    value.description = text;
  }

  const url = typeof input.url === "string" ? input.url.trim() : input.url;
  if (url === undefined || url === null || url === "") value.url = null;
  else if (typeof url !== "string") add("url", "type");
  else {
    const code = urlProblem(url) ?? contactProblem(url);
    if (code) add("url", code);
    else value.url = url;
  }

  if (problems.length) return { ok: false, problems };
  return { ok: true, value };
}
