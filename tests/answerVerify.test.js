// 답변 검증 단계(api/_lib/answerVerify.js) 순수 함수 + api/ask.js 모의 API 테스트. 실제 NCP는 부르지 않습니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";
import {
  splitSentences,
  parseVerifyResult,
  removeSentences,
  buildVerifyRequest,
  isVerifyRequest,
  verifyAnswer,
  VERIFY_URL,
} from "../api/_lib/answerVerify.js";

// ---------- 순수 함수 ----------

test("문장 나누기: 인용 번호는 앞 문장에 붙고, 날짜 마침표에서는 나누지 않음", () => {
  assert.deepEqual(
    splitSentences("휴학은 최대 3년입니다. [1] 개강은 2027.03.02입니다 [2]. 확인해 주세요"),
    ["휴학은 최대 3년입니다. [1]", "개강은 2027.03.02입니다 [2].", "확인해 주세요"],
  );
  assert.deepEqual(splitSentences("Classes begin on March 2, 2027. [1] Check notices."), ["Classes begin on March 2, 2027. [1]", "Check notices."]);
  assert.deepEqual(splitSentences(""), []);
});

test("검증 결과 읽기: 범위 안 정수만 중복 없이, 형식 오류는 null", () => {
  assert.deepEqual(parseVerifyResult('{"unsupported": [3, 1, 1]}', 3), [1, 3]);
  assert.deepEqual(parseVerifyResult('```json\n{"unsupported": ["2"]}\n```', 3), [2]);
  assert.deepEqual(parseVerifyResult('{"unsupported": [0, 4, 1.5, -1]}', 3), []);
  assert.deepEqual(parseVerifyResult('{"unsupported": []}', 3), []);
  assert.equal(parseVerifyResult("문장 2가 근거 없음", 3), null);
  assert.equal(parseVerifyResult('{"bad": [1]}', 3), null);
});

test("문장 빼기", () => {
  assert.equal(removeSentences(["가. [1]", "나. [2]", "다."], [2]), "가. [1] 다.");
  assert.equal(removeSentences(["가."], [1]), "");
});

test("검증 요청: 학생 질문 없이 근거와 번호 붙은 문장만, 출력 토큰 상한", () => {
  const body = buildVerifyRequest(["가. [1]", "나."], [{ title: "휴학", text: "최대 3년" }]);
  assert.equal(body.messages.length, 2);
  assert.match(body.messages[1].content, /\[1\] 휴학\n최대 3년/);
  assert.match(body.messages[1].content, /문장1: 가\. \[1\]\n문장2: 나\./);
  assert.ok(body.maxTokens > 0 && body.maxTokens <= 100);
  assert.equal(body.temperature, 0);
});

test("켜는 조건: eval 인증 + x-eval-verify: on 일 때만", () => {
  assert.equal(isVerifyRequest({ headers: { "x-eval-verify": "on" } }, true), true);
  assert.equal(isVerifyRequest({ headers: { "x-eval-verify": " ON " } }, true), true);
  assert.equal(isVerifyRequest({ headers: { "x-eval-verify": "on" } }, false), false);
  assert.equal(isVerifyRequest({ headers: { "x-eval-verify": "off" } }, true), false);
  assert.equal(isVerifyRequest({ headers: {} }, true), false);
});

test("verifyAnswer: 2초 넘으면 timeout, 원래 답 유지", async () => {
  const slow = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  });
  const r = await verifyAnswer({ answer: "가. [1]", docs: [{ title: "t", text: "x" }], apiKey: "k", fetchImpl: slow, timeoutMs: 50 });
  assert.equal(r.status, "timeout");
  assert.equal(r.answer, "가. [1]");
  assert.equal(r.removed, 0);
});

test("verifyAnswer: 본문 읽기가 늦어도 timeout", async () => {
  const slowBody = async () => ({ ok: true, json: () => new Promise(() => {}) });
  const r = await verifyAnswer({ answer: "가. [1]", docs: [], apiKey: "k", fetchImpl: slowBody, timeoutMs: 50 });
  assert.equal(r.status, "timeout");
});

test("verifyAnswer: 키가 없으면 호출하지 않음", async () => {
  let called = 0;
  const r = await verifyAnswer({ answer: "가.", docs: [], apiKey: "", fetchImpl: async () => { called += 1; } });
  assert.equal(r.status, "skipped");
  assert.equal(called, 0);
});

// ---------- api/ask.js 모의 API ----------

const ENV = {
  ASK_IP_SALT: "test-salt",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_SERVICE_KEY: "test-service-key",
  CLOVA_API_KEY: "test-clova-key",
  ASK_EVAL_TOKEN: "test-eval-token",
  CHUNKS_RPC: "match_chunks",
};

const DOCS = [
  { id: "11387-03", title: "휴학 안내", url: "https://www.hufs.ac.kr/hufs/11387/subview.do", text: "휴학은 최대 3년까지 할 수 있습니다.", similarity: 0.9 },
  { id: "11387-04", title: "휴학 신청", url: "https://www.hufs.ac.kr/hufs/11388/subview.do", text: "휴학은 종합정보시스템에서 신청합니다.", similarity: 0.88 },
];

const TWO_SENTENCES = "휴학은 최대 3년까지 가능합니다. [1] 종합정보시스템에서 신청합니다. [2]";

/*
 * verify: 모의 검증기의 반응. "pass" · "drop2" · "dropAll" · "drop1" · "slow" · "fail" · "garbage"
 * question/answer: 답변 모델(HCX-005)이 낼 답
 */
async function ask({ verifyHeader, token = ENV.ASK_EVAL_TOKEN, verify = "pass", question = "휴학은 최대 몇 년이고 어디서 신청해?", answer = TWO_SENTENCES } = {}) {
  const saved = Object.fromEntries(Object.keys(ENV).map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;
  const calls = { verify: 0, rewrite: 0 };
  const logs = [];
  Object.assign(process.env, ENV);
  resetMemoryLimit();
  console.log = (line) => logs.push(line);
  console.error = () => {};
  const json = (body) => ({ ok: true, status: 200, json: async () => body });

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith("/rpc/get_answer_cache")) return json([]);
    if (u.endsWith("/rpc/set_answer_cache")) return json(null);
    if (u.endsWith("/rpc/ask_hit")) return json([{ allowed: true, reason: null, retry_after: 0 }]);
    if (u === VERIFY_URL && JSON.parse(init.body).messages[0].content.includes("근거 검증기")) {
      calls.verify += 1;
      const body = JSON.parse(init.body);
      // 학생 질문은 검증기에 보내지 않습니다.
      assert.ok(!body.messages[1].content.includes(question));
      if (verify === "fail") throw new Error("mock verify failure");
      if (verify === "slow") {
        return new Promise((resolve, reject) => {
          init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "TimeoutError" })));
        });
      }
      const content = {
        pass: '{"unsupported": []}',
        drop1: '{"unsupported": [1]}',
        drop2: '{"unsupported": [2]}',
        dropAll: '{"unsupported": [1, 2]}',
        garbage: "문장 2는 근거가 없습니다",
      }[verify];
      return json({ result: { message: { content }, finishReason: "stop", usage: { promptTokens: 300, completionTokens: 8 } } });
    }
    if (u.includes("HCX-DASH-002")) {
      calls.rewrite += 1;
      return json({ result: { message: { content: JSON.stringify({ queries: [question] }) } } });
    }
    if (u.includes("/embedding/v2")) return json({ result: { embedding: [0.1, 0.2] } });
    if (u.endsWith("/rpc/match_chunks")) return json(DOCS);
    if (new URL(u).pathname === "/rest/v1/chunks") return json([]);
    if (u.includes("HCX-005")) return json({ result: { message: { content: answer }, finishReason: "stop" } });
    throw new Error(`unexpected fetch ${u}`);
  };

  try {
    const headers = { "x-forwarded-for": "203.0.113.77" };
    if (token) headers["x-ask-eval-token"] = token;
    if (verifyHeader !== undefined) headers["x-eval-verify"] = verifyHeader;
    const res = {
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await handler({ method: "POST", headers, body: { question, lang: "ko" } }, res);
    assert.equal(res.code, 200);
    return { body: res.body, calls, logs };
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
    console.error = originalError;
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetMemoryLimit();
  }
}

test("기본은 꺼짐: 헤더가 없으면 검증 호출 없이 기존 답, debug 형식도 그대로", async () => {
  const { body, calls } = await ask();
  assert.equal(calls.verify, 0);
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, TWO_SENTENCES);
  assert.equal("verifyStatus" in body.debug, false);
});

test("eval 인증 없이 헤더만 보내면 켜지지 않음", async () => {
  const { body, calls } = await ask({ verifyHeader: "on", token: null, verify: "dropAll" });
  assert.equal(calls.verify, 0);
  assert.equal(body.mode, "ai");
  assert.equal(body.debug, undefined);
});

test("켬 + 뺄 문장 없음: 답 그대로, verifyStatus pass", async () => {
  const { body, calls } = await ask({ verifyHeader: "on", verify: "pass" });
  assert.equal(calls.verify, 1);
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, TWO_SENTENCES);
  assert.equal(body.debug.verifyStatus, "pass");
  assert.equal(body.debug.removedSentences, 0);
  assert.equal(typeof body.debug.verifyMs, "number");
});

test("켬 + 근거 없는 문장 1개: 그 문장만 빼고 출처도 남은 인용만", async () => {
  const { body, logs } = await ask({ verifyHeader: "on", verify: "drop2" });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, "휴학은 최대 3년까지 가능합니다. [1]");
  assert.equal(body.debug.verifyStatus, "removed");
  assert.equal(body.debug.removedSentences, 1);
  assert.deepEqual(body.sources.map((s) => s.refs), [[1]]);
  // 로그에는 개수 · 시간만 남고 답 내용은 없음
  const line = logs.find((l) => String(l).includes('"verifyStatus"'));
  assert.ok(line);
  assert.ok(!line.includes("휴학"));
});

test("켬 + 모든 문장이 근거 없음: 원문 대체(evidence)", async () => {
  const { body } = await ask({ verifyHeader: "on", verify: "dropAll" });
  assert.equal(body.mode, "evidence");
  assert.equal(body.debug.fallbackReason, "verify_removed_all");
  assert.equal(body.debug.removedSentences, 2);
});

test("켬 + 학사일정 바로 찾기 날짜 문장이 빠지면 원문 대체", async () => {
  const { body } = await ask({
    verifyHeader: "on",
    verify: "drop1",
    question: "2027학년도 1학기 개강 언제야?",
    answer: "2027학년도 1학기 개강은 2027년 3월 2일입니다. [1] 휴학은 최대 3년까지 가능합니다. [2]",
  });
  assert.equal(body.mode, "evidence");
  assert.equal(body.debug.fallbackReason, "verify_calendar_lost");
  assert.equal(body.debug.fallbackIds[0], "calendar:2027-1:semesterStart");
});

test("켬 + 학사일정 날짜가 남으면 나머지 문장만 빼고 AI 답", async () => {
  const { body } = await ask({
    verifyHeader: "on",
    verify: "drop2",
    question: "2027학년도 1학기 개강 언제야?",
    answer: "2027학년도 1학기 개강은 2027년 3월 2일입니다. [1] 휴학은 최대 3년까지 가능합니다. [2]",
  });
  assert.equal(body.mode, "ai");
  assert.equal(body.answer, "2027학년도 1학기 개강은 2027년 3월 2일입니다. [1]");
  assert.equal(body.termBasis, undefined);
});

for (const [verify, status] of [["slow", "timeout"], ["fail", "error"], ["garbage", "parse_error"]]) {
  test(`켬 + 검증 ${status}: 검증을 건너뛰고 원래 답`, async () => {
    const { body } = await ask({ verifyHeader: "on", verify });
    assert.equal(body.mode, "ai");
    assert.equal(body.answer, TWO_SENTENCES);
    assert.equal(body.debug.verifyStatus, status);
    assert.equal(body.debug.removedSentences, 0);
    if (status === "timeout") assert.ok(body.debug.verifyMs >= 1900 && body.debug.verifyMs < 3000, String(body.debug.verifyMs));
  });
}
