/*
 * 검색 경험치용 서명 영수증(12/2 PM 결정: 이종헌). docs/PROGRESS_API.md 4장 ⑤
 *
 * 왜 필요한가: api/ask.js는 "어떤 질문에 어떤 종류의 답(ai · evidence · none)이 나갔는지"를 어디에도 기록하지 않습니다
 * (질문 내용을 남기지 않는 개인정보 규칙). 그래서 경험치를 주는 서버 함수(api/search-reward.js)가 "근거 있는 답을 받았는지"를
 * 알 수 있도록, ask.js가 답을 줄 때 서버 비밀 키로 서명한 영수증을 응답에 한 칸 덧붙입니다. DB 쓰기는 없습니다.
 *
 * 영수증 = base64url(JSON 내용) + "." + HMAC-SHA256 서명(16진수)
 *   내용: { a: 계정 해시, d: 한국 날짜, q: 질문 해시, m: "ai" | "evidence", t: 발급 시각(ms) }
 *   - 계정 해시: 검색창 사용량 제한(usageLimit.js)과 같은 값 = SHA-256(ASK_IP_SALT + 한국 날짜 + "user:<id>")
 *   - 질문 해시: SHA-256("search-question:" + ASK_IP_SALT + ":" + 계정 해시 + ":" + 정리한 질문)
 *     정리 = 답변 캐시와 같은 규칙(앞뒤 · 연속 공백, 끝의 물음표 · 마침표, 영문 대소문자). 소금 · 계정 · 날짜가 섞여
 *     다른 사람 · 다른 날의 같은 질문과 이어 볼 수 없고, 해시에서 질문을 되찾을 수 없습니다.
 *   - 서명 키: "search-reward:" + ASK_IP_SALT (용도 접두어를 붙여 IP 해시용 소금과 섞이지 않게, 새 환경 변수 없음)
 *   질문 내용 · 이메일 · user id · 토큰은 영수증에 들어가지 않고, 영수증은 로그에 남기지 않습니다.
 * 유효: 발급 뒤 10분, 발급한 한국 날짜 당일, 발급받은 계정만. 로그인 학생의 ai · evidence 답에만 발급합니다.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { SEARCH_REWARD_MODES, kstToday } from "../../shared/progressRules.js";
import { normalizeQuestion } from "./answerCache.js";
import { ipHash } from "./usageLimit.js";

export const SEARCH_RECEIPT_TTL_MS = 10 * 60 * 1000;
const KEY_PREFIX = "search-reward:";
const HEX64 = /^[0-9a-f]{64}$/;

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const sign = (body, salt) => createHmac("sha256", `${KEY_PREFIX}${salt}`).update(body).digest("hex");

// 로그인 학생의 계정 해시(usageLimit.js가 사용량을 셀 때 쓰는 값과 같음)
export const accountHashFor = (userId, salt, day) => ipHash(`user:${userId}`, salt, day);
export const questionHashFor = (question, accountHash, salt) => sha256(`search-question:${salt}:${accountHash}:${normalizeQuestion(question)}`);

/*
 * 영수증을 만듭니다(api/ask.js). 조건이 안 맞으면 null — 게스트 · eval, ai · evidence가 아닌 답, 소금 없음.
 * who · accountHash는 usageLimit.js가 이미 확인한 값(checkMemoryAskLimit의 who · _hash)을 그대로 받습니다.
 */
export function issueSearchReceipt({ who, accountHash, question, mode, env = process.env, now = new Date() }) {
  const salt = env.ASK_IP_SALT;
  if (who !== "student" || !salt || !HEX64.test(String(accountHash ?? "")) || !SEARCH_REWARD_MODES.includes(mode)) return null;
  const payload = { a: accountHash, d: kstToday(now), q: questionHashFor(question, accountHash, salt), m: mode, t: now.getTime() };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body, salt)}`;
}

/*
 * 영수증을 확인합니다(api/search-reward.js). userId는 로그인 토큰으로 확인한 계정입니다.
 * → { ok: true, questionHash, mode } 또는 { ok: false, reason }
 *   reason: "malformed"(모양이 다름 · 소금 없음) · "signature"(위조 · 내용을 고침) · "account"(다른 계정의 영수증)
 *           · "date"(오늘 한국 날짜가 아님) · "expired"(10분 지남 · 미래 시각) · "mode"(ai · evidence가 아님)
 */
export function verifySearchReceipt(receipt, { userId, env = process.env, now = new Date() }) {
  const fail = (reason) => ({ ok: false, reason });
  const salt = env.ASK_IP_SALT;
  if (!salt || typeof receipt !== "string" || receipt.length > 600) return fail("malformed");
  const [body, signature, extra] = receipt.split(".");
  if (!body || !HEX64.test(signature ?? "") || extra !== undefined) return fail("malformed");
  // 서명부터 확인합니다(시간 차이가 나지 않게 비교). 서명이 맞아야 내용을 믿습니다.
  if (!timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(sign(body, salt), "hex"))) return fail("signature");
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return fail("malformed");
  }
  if (!payload || !HEX64.test(String(payload.a ?? "")) || !HEX64.test(String(payload.q ?? "")) || !Number.isFinite(payload.t)) return fail("malformed");
  if (!SEARCH_REWARD_MODES.includes(payload.m)) return fail("mode");
  const today = kstToday(now);
  if (payload.d !== today) return fail("date");
  if (payload.a !== accountHashFor(userId, salt, today)) return fail("account");
  const age = now.getTime() - payload.t;
  if (age < -60_000 || age > SEARCH_RECEIPT_TTL_MS) return fail("expired");
  return { ok: true, questionHash: payload.q, mode: payload.m };
}
