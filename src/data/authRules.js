// 학교 이메일 로그인의 형식 규칙입니다. 화면(loginOverlay)과 가짜 인증(authMock), 테스트가 같이 씁니다.
// 화면에서 막아도 우회할 수 있으므로, 실제로 다른 도메인을 막는 일은 서버(Supabase Auth Hook, 진행 API의 403)가 합니다.

// 학교 메일 아이디(@ 앞부분) 규칙(12/1 종헌 · 교수님 미팅 요청으로 특수문자 허용):
//   영문 대 · 소문자, 숫자, 마침표(.), 밑줄(_), 하이픈(-)만, 1~64자. 9자리 학번도 그대로 통과합니다.
//   마침표는 맨 앞 · 맨 뒤에 올 수 없고 연달아 쓸 수 없습니다(이메일 형식).
//   허용하지 않음: +(같은 사람이 "아이디+1" 식으로 계정을 여러 개 만드는 데 쓰일 수 있음), 공백, 한글, @ 등 그 밖의 글자.
// 64자는 구글(Google Workspace) 상한입니다. 학교 공식 상한은 확인하지 못했습니다.
// 입력칸에는 친 그대로(대문자 포함) 보여 주고, 이메일을 만들 때(buildEmail) 소문자로 바꿉니다.
// 서버는 도메인(@hufs.ac.kr)만 확인합니다(supabase/004_auth_hook_hufs_only.sql, api/_lib/progressServer.js) — 아이디 글자 검사는 여기뿐입니다.
export const MAIL_ID_MAX_LENGTH = 64;
const MAIL_ID_CHARS = /^[A-Za-z0-9._-]+$/;
const MAIL_ID_NOT_ALLOWED = /[^A-Za-z0-9._-]/g; // 위 허용 글자가 아닌 것
// 로그인에 쓸 수 있는 학교 메일 도메인. 나중에 다른 도메인을 허용하면 여기에 추가합니다(서버 Auth Hook도 같이).
export const EMAIL_DOMAINS = ["hufs.ac.kr"];
export const CODE_LENGTH = 6;
export const RESEND_SECONDS = 60; // 같은 주소로 코드를 다시 받으려면 기다려야 하는 시간 (Supabase 기본값과 같음)
export const OTP_EXPIRY_SECONDS = 600; // 인증 코드 유효 시간 10분. Supabase 대시보드의 Email OTP Expiration과 같은 값으로 맞춥니다.
export const MOCK_FAST_EXPIRY_SECONDS = 20; // 가짜 모드에서 ?mockotp=fast를 붙였을 때의 유효 시간 (만료 확인용)

// 로그인 실패 이유. 메일 아이디·이메일 같은 개인 정보는 절대 메시지에 넣지 않습니다.
//   wrong 코드가 다름 · expired 코드가 만료됨 · rate_limited 너무 자주 요청함(retryAfter초 뒤 가능)
//   no_code 받은 코드가 없음 · invalid 형식이 맞지 않음 · not_configured 서버 설정 없음 · network · unknown
export class AuthError extends Error {
  constructor(code, { retryAfter = 0 } = {}) {
    super(`auth error: ${code}`);
    this.name = "AuthError";
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export const onlyDigits = (value) => String(value ?? "").replace(/\D/g, "");

// 입력칸 정리: 허용 글자(영문 · 숫자 · . _ -)가 아닌 글자는 지우고, 64자까지만 남깁니다. 대 · 소문자는 친 그대로 둡니다.
// 마침표 위치(맨 앞 · 맨 뒤 · 연달아)는 여기서 지우지 않습니다 — "a."까지 친 상태를 지워 버리면 "a.b"를 칠 수 없습니다.
// 그 규칙은 mailIdProblem이 "dot"으로 알려 줍니다.
export const normalizeMailId = (value) =>
  String(value ?? "")
    .replace(MAIL_ID_NOT_ALLOWED, "")
    .slice(0, MAIL_ID_MAX_LENGTH);

// 아이디가 규칙에 맞지 않는 이유. 맞으면 null.
//   "empty" 비어 있음 · "chars" 허용하지 않는 글자가 있거나 64자 초과 · "dot" 마침표가 맨 앞 · 맨 뒤에 있거나 연달아 있음
export function mailIdProblem(value) {
  if (typeof value !== "string" || value === "") return "empty";
  if (value.length > MAIL_ID_MAX_LENGTH || !MAIL_ID_CHARS.test(value)) return "chars";
  if (value.startsWith(".") || value.endsWith(".") || value.includes("..")) return "dot";
  return null;
}

export const isValidMailId = (value) => mailIdProblem(value) === null;

// "아이디@도메인" 전체를 붙여 넣었을 때: 목록에 있는 도메인이면 아이디와 도메인을 나눠 돌려주고, 아니면 foreign: true.
// @가 없거나 @ 뒤가 비어 있으면(아직 도메인을 안 친 상태) 아이디만 정리해서 돌려줍니다.
// → { id, domain(목록에 있을 때만, 아니면 null), foreign }
export function splitMailInput(raw) {
  const text = String(raw ?? "").trim();
  const at = text.indexOf("@");
  if (at === -1) return { id: normalizeMailId(text), domain: null, foreign: false };
  const domain = text.slice(at + 1).trim().toLowerCase();
  const id = normalizeMailId(text.slice(0, at));
  if (!domain) return { id, domain: null, foreign: false };
  return EMAIL_DOMAINS.includes(domain) ? { id, domain, foreign: false } : { id, domain: null, foreign: true };
}

export const isValidCode = (value) => typeof value === "string" && /^\d{6}$/.test(value);

// 최종 이메일은 "메일 아이디 + 선택한 도메인"으로만 만듭니다. 규칙에 맞지 않는 아이디나 목록에 없는 도메인은 거절합니다.
// 아이디는 소문자로 바꿔 보냅니다. Supabase는 이메일을 소문자로 저장하고 구글 메일은 대 · 소문자를 구분하지 않으므로,
// "HufsQuest25"와 "hufsquest25"가 서로 다른 계정으로 나뉘지 않게 합니다.
export function buildEmail(mailId, domain) {
  if (!isValidMailId(mailId)) throw new AuthError("invalid");
  if (!EMAIL_DOMAINS.includes(domain)) throw new AuthError("invalid");
  return `${mailId.toLowerCase()}@${domain}`;
}

// 코드를 보낸 뒤 다시 받기까지 남은 초. 0이면 바로 다시 받을 수 있습니다.
export function resendWaitSeconds(sentAtMs, nowMs) {
  if (sentAtMs == null) return 0;
  return Math.max(0, Math.ceil((sentAtMs + RESEND_SECONDS * 1000 - nowMs) / 1000));
}

export const isExpired = (sentAtMs, nowMs, expirySeconds = OTP_EXPIRY_SECONDS) => nowMs > sentAtMs + expirySeconds * 1000;

// Supabase는 틀린 코드와 만료된 코드를 같은 오류로 돌려줍니다. 코드를 보낸 시각으로 둘을 나눕니다.
export const rejectedReason = (sentAtMs, nowMs, expirySeconds = OTP_EXPIRY_SECONDS) =>
  isExpired(sentAtMs, nowMs, expirySeconds) ? "expired" : "wrong";
