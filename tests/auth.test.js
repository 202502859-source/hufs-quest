// 학교 이메일 로그인 형식 규칙과 가짜 인증이 약속대로 동작하는지 확인합니다. 실행: npm test
// 아이디는 실제 학번 · 메일이 아닌 예시 값(123456789, hufsquest25 등)만 씁니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AuthError,
  EMAIL_DOMAINS,
  MAIL_ID_MAX_LENGTH,
  MOCK_FAST_EXPIRY_SECONDS,
  OTP_EXPIRY_SECONDS,
  buildEmail,
  isValidCode,
  isValidMailId,
  mailIdProblem,
  normalizeMailId,
  onlyDigits,
  rejectedReason,
  resendWaitSeconds,
  splitMailInput,
} from "../src/data/authRules.js";
import { createMockAuth } from "../src/data/authMock.js";

const ID = "123456789";
const EMAIL = `${ID}@hufs.ac.kr`;

// 시계를 마음대로 옮길 수 있는 가짜 인증. random은 고정 순서로 숫자를 냅니다.
function setup({ expirySeconds } = {}) {
  let time = Date.parse("2026-11-19T01:00:00Z");
  let seed = 0;
  const auth = createMockAuth({ now: () => time, random: () => ((seed++ * 7 + 3) % 10) / 10, expirySeconds });
  return { auth, advance: (seconds) => (time += seconds * 1000) };
}

const rejectsWith = (fn, code) => assert.throws(fn, (e) => e instanceof AuthError && e.code === code);

test("메일 아이디 통과: 9자리 숫자, 영문 소문자·대문자 섞임, 한 글자, 64자", () => {
  assert.equal(MAIL_ID_MAX_LENGTH, 64);
  for (const id of ["123456789", "hufsquest25", "HufsQuest25", "a", "a".repeat(64)]) {
    assert.equal(isValidMailId(id), true, id);
    assert.equal(mailIdProblem(id), null, id);
  }
});

// 12/1 규칙 변경(종헌 · 교수님 미팅 요청): 마침표 · 밑줄 · 하이픈을 허용합니다. 그 전에는 "a.b" · "_" · "-"가 "chars"로 거절됐습니다.
test("메일 아이디 통과(12/1 특수문자 허용): 마침표 · 밑줄 · 하이픈", () => {
  for (const id of ["a.b", "hong_gildong", "kim-01", "A.B_c-1", "_", "-", "a_", "-a", "a.b.c", `${"a".repeat(31)}.${"b".repeat(32)}`]) {
    assert.equal(isValidMailId(id), true, id);
    assert.equal(mailIdProblem(id), null, id);
  }
  assert.equal(buildEmail("a.b", "hufs.ac.kr"), "a.b@hufs.ac.kr");
  assert.equal(buildEmail("A.B_c-1", "hufs.ac.kr"), "a.b_c-1@hufs.ac.kr", "이메일은 소문자로");
  assert.equal(buildEmail("hong_gildong", "hufs.ac.kr"), "hong_gildong@hufs.ac.kr");
});

test("메일 아이디 거절: 65자, 빈 값, 마침표 위치(맨 앞 · 맨 뒤 · 연달아), 한글, 공백, +, @", () => {
  const cases = {
    ["a".repeat(65)]: "chars",
    "": "empty",
    ".": "dot",
    ".a": "dot",
    "a.": "dot",
    "a..b": "dot",
    "..": "dot",
    "a.b.": "dot",
    "a+b": "chars",
    "a b": "chars",
    "외대": "chars",
    "외대생": "chars",
    "hufs quest": "chars",
    "hufs+quest": "chars",
    "hufs@quest": "chars",
    "a,b": "chars",
    "a'b": "chars",
    "a/b": "chars",
    "a.+": "chars", // 허용하지 않는 글자가 마침표 위치보다 먼저
  };
  for (const [id, problem] of Object.entries(cases)) {
    assert.equal(isValidMailId(id), false, id);
    assert.equal(mailIdProblem(id), problem, id);
    rejectsWith(() => buildEmail(id, "hufs.ac.kr"), "invalid");
  }
  assert.equal(isValidMailId(123456789), false); // 숫자형은 받지 않음
  assert.equal(mailIdProblem(null), "empty");
});

test("입력칸 정리: 허용 글자(영문 · 숫자 · . _ -)가 아닌 글자는 지우고 64자까지만, 대·소문자는 친 그대로", () => {
  assert.equal(normalizeMailId("HufsQuest25"), "HufsQuest25");
  // 12/1: 마침표 · 밑줄 · 하이픈은 남깁니다(그 전에는 지웠음)
  assert.equal(normalizeMailId("hufs.quest_25-x"), "hufs.quest_25-x");
  assert.equal(normalizeMailId("hufs quest+1!"), "hufsquest1");
  // 마침표 위치는 입력 중에 지우지 않습니다("a."까지 친 상태가 지워지면 "a.b"를 칠 수 없음) — mailIdProblem이 "dot"으로 알려 줌
  assert.equal(normalizeMailId("a."), "a.");
  assert.equal(normalizeMailId(".a"), ".a");
  assert.equal(normalizeMailId("a..b"), "a..b");
  assert.equal(normalizeMailId("a+b c@d"), "abcd");
  assert.equal(normalizeMailId("외대hufs"), "hufs");
  assert.equal(normalizeMailId("a".repeat(70)), "a".repeat(64));
  assert.equal(normalizeMailId(null), "");
});

test("붙여 넣은 전체 주소: 목록에 있는 도메인이면 아이디만(친 그대로), 아니면 거절", () => {
  assert.deepEqual(splitMailInput("ABC@hufs.ac.kr"), { id: "ABC", domain: "hufs.ac.kr", foreign: false });
  assert.deepEqual(splitMailInput("  HufsQuest25@HUFS.AC.KR "), { id: "HufsQuest25", domain: "hufs.ac.kr", foreign: false });
  assert.deepEqual(splitMailInput("abc@gmail.com"), { id: "abc", domain: null, foreign: true });
  assert.deepEqual(splitMailInput("abc@hufs.ac.kr.evil.com"), { id: "abc", domain: null, foreign: true });
  assert.deepEqual(splitMailInput("hufsquest25"), { id: "hufsquest25", domain: null, foreign: false });
  // @까지만 친 상태는 거절하지 않고 아이디만 남김(도메인은 드롭다운에서 고름)
  assert.deepEqual(splitMailInput("abc@"), { id: "abc", domain: null, foreign: false });
});

test("코드 칸 정리: 숫자가 아닌 글자는 지운다", () => {
  assert.equal(onlyDigits("12-34 56"), "123456");
  assert.equal(onlyDigits("１２３"), ""); // 전각 숫자도 받지 않음
  assert.equal(onlyDigits(null), "");
});

test("이메일은 메일 아이디 + 목록에 있는 도메인으로만 조립", () => {
  assert.deepEqual(EMAIL_DOMAINS, ["hufs.ac.kr"]);
  assert.equal(buildEmail(ID, "hufs.ac.kr"), EMAIL);
  // 보낼 때는 소문자로 바꿔 같은 계정이 둘로 나뉘지 않게 함
  assert.equal(buildEmail("HufsQuest25", "hufs.ac.kr"), "hufsquest25@hufs.ac.kr");
  assert.equal(buildEmail("hufsquest25", "hufs.ac.kr"), "hufsquest25@hufs.ac.kr");
  rejectsWith(() => buildEmail(ID, "gmail.com"), "invalid");
  rejectsWith(() => buildEmail(ID, "hufs.ac.kr.evil.com"), "invalid");
  rejectsWith(() => buildEmail(ID, "@hufs.ac.kr"), "invalid");
  rejectsWith(() => buildEmail("evil@gmail.com#", "hufs.ac.kr"), "invalid");
  // 12/1: "a.b"는 이제 통과(특수문자 허용). 마침표 위치가 틀리거나 +가 있으면 거절
  assert.equal(buildEmail("a.b", "hufs.ac.kr"), "a.b@hufs.ac.kr");
  rejectsWith(() => buildEmail("a..b", "hufs.ac.kr"), "invalid");
  rejectsWith(() => buildEmail("a.", "hufs.ac.kr"), "invalid");
  rejectsWith(() => buildEmail("a+b", "hufs.ac.kr"), "invalid");
  rejectsWith(() => buildEmail("", "hufs.ac.kr"), "invalid");
  rejectsWith(() => buildEmail("a".repeat(65), "hufs.ac.kr"), "invalid");
});

test("오류 메시지에 아이디·이메일이 들어가지 않는다", () => {
  assert.throws(
    () => buildEmail("secret..id", "hufs.ac.kr"),
    (error) => !error.message.includes("secret") && !error.message.includes("hufs.ac.kr"),
  );
  const { auth } = setup();
  auth.sendCode(EMAIL);
  try {
    auth.verifyCode(EMAIL, "000000");
  } catch (error) {
    assert.equal(/\d{9}|@/.test(error.message), false);
  }
});

test("인증 코드는 숫자 6자리만 통과", () => {
  assert.equal(isValidCode("012345"), true);
  assert.equal(isValidCode("12345"), false);
  assert.equal(isValidCode("1234567"), false);
  assert.equal(isValidCode("12345a"), false);
  assert.equal(isValidCode(123456), false);
});

test("가짜 모드: 받은 코드와 같으면 로그인, 같은 코드는 다시 못 씀", () => {
  const { auth } = setup();
  const { code } = auth.sendCode(EMAIL);
  assert.match(code, /^\d{6}$/);
  assert.deepEqual(auth.verifyCode(EMAIL, code), { ok: true });
  rejectsWith(() => auth.verifyCode(EMAIL, code), "no_code");
});

test("가짜 모드: 틀린 코드는 wrong으로 거절, 다시 맞는 코드를 넣으면 통과", () => {
  const { auth } = setup();
  const { code } = auth.sendCode(EMAIL);
  const wrong = code === "000000" ? "111111" : "000000";
  rejectsWith(() => auth.verifyCode(EMAIL, wrong), "wrong");
  rejectsWith(() => auth.verifyCode(EMAIL, "12a456"), "invalid");
  assert.deepEqual(auth.verifyCode(EMAIL, code), { ok: true });
});

test("가짜 모드: 10분이 지나면 맞는 코드도 expired로 거절", () => {
  const { auth, advance } = setup();
  const { code } = auth.sendCode(EMAIL);
  advance(OTP_EXPIRY_SECONDS); // 정확히 10분까지는 유효
  advance(1);
  rejectsWith(() => auth.verifyCode(EMAIL, code), "expired");
});

test("가짜 모드 ?mockotp=fast: 20초 뒤 만료", () => {
  const { auth, advance } = setup({ expirySeconds: MOCK_FAST_EXPIRY_SECONDS });
  const { code } = auth.sendCode(EMAIL);
  advance(MOCK_FAST_EXPIRY_SECONDS + 1);
  rejectsWith(() => auth.verifyCode(EMAIL, code), "expired");
});

test("가짜 모드: 같은 주소는 60초 안에 다시 못 받고, 새 코드를 받으면 옛 코드는 무효", () => {
  const { auth, advance } = setup();
  const first = auth.sendCode(EMAIL);
  advance(30);
  assert.throws(() => auth.sendCode(EMAIL), (e) => e.code === "rate_limited" && e.retryAfter === 30);
  advance(30);
  const second = auth.sendCode(EMAIL);
  assert.notEqual(second.code, first.code);
  rejectsWith(() => auth.verifyCode(EMAIL, first.code), "wrong");
  assert.deepEqual(auth.verifyCode(EMAIL, second.code), { ok: true });
});

test("가짜 모드: 코드를 받은 주소와 다른 주소로는 확인할 수 없음", () => {
  const { auth } = setup();
  const { code } = auth.sendCode(EMAIL);
  rejectsWith(() => auth.verifyCode("987654321@hufs.ac.kr", code), "no_code");
});

test("재발송 대기 시간과 틀림·만료 구분(진짜 모드에서 쓰는 규칙)", () => {
  const sent = Date.parse("2026-11-19T01:00:00Z");
  assert.equal(resendWaitSeconds(null, sent), 0);
  assert.equal(resendWaitSeconds(sent, sent), 60);
  assert.equal(resendWaitSeconds(sent, sent + 59_001), 1);
  assert.equal(resendWaitSeconds(sent, sent + 60_000), 0);
  assert.equal(rejectedReason(sent, sent + 599_000), "wrong");
  assert.equal(rejectedReason(sent, sent + 601_000), "expired");
});
