// 검색창 서버 함수(api/ask.js)의 요청 형식 검사(12/3): Content-Type이 application/json이 아니면 415.
// 화면(src/data/askApi.js)과 eval 스크립트가 보내는 요청은 그대로 통과하는지도 확인합니다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler, { isJsonRequest } from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";
import { askQuestion } from "../src/data/askApi.js";

const fakeRes = () => ({
  headers: {},
  setHeader(k, v) { this.headers[k] = v; },
  status(code) { this.code = code; return this; },
  json(body) { this.body = body; return this; },
});

// 서버 함수를 부르고, 그동안 밖으로 나간 요청(사용량 카운터 · AI 등) 주소를 모읍니다.
async function callAsk(headers, body) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    throw new Error("network disabled in test");
  };
  resetMemoryLimit();
  try {
    const res = fakeRes();
    await handler({ method: "POST", headers: { "x-forwarded-for": "203.0.113.150", ...headers }, body }, res);
    return { res, calls };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("isJsonRequest: application/json(대소문자 · charset 포함)만 통과", () => {
  const req = (value) => ({ headers: value === undefined ? {} : { "content-type": value } });
  assert.equal(isJsonRequest(req("application/json")), true);
  assert.equal(isJsonRequest(req("application/json; charset=utf-8")), true);
  assert.equal(isJsonRequest(req("Application/JSON")), true);
  assert.equal(isJsonRequest(req(" application/json ;charset=UTF-8")), true);
  assert.equal(isJsonRequest(req(["application/json"])), true);
  assert.equal(isJsonRequest(req("text/plain;charset=UTF-8")), false);
  assert.equal(isJsonRequest(req("application/x-www-form-urlencoded")), false);
  assert.equal(isJsonRequest(req("multipart/form-data; boundary=x")), false);
  assert.equal(isJsonRequest(req("application/jsonp")), false);
  assert.equal(isJsonRequest(req("")), false);
  assert.equal(isJsonRequest(req(undefined)), false);
  assert.equal(isJsonRequest({}), false);
  assert.equal(isJsonRequest(null), false);
});

test("JSON이 아닌 요청은 415이고 사용량 카운터 · AI를 부르지 않음", async () => {
  const question = JSON.stringify({ question: "휴학은 최대 몇 년이야?", lang: "ko" });
  for (const headers of [
    { "content-type": "text/plain;charset=UTF-8" },
    { "content-type": "application/x-www-form-urlencoded" },
    {},
  ]) {
    const { res, calls } = await callAsk(headers, question);
    assert.equal(res.code, 415, JSON.stringify(headers));
    assert.deepEqual(res.body, { error: "content-type must be application/json" });
    assert.deepEqual(calls, [], "415 전에 바깥 요청이 없어야 함");
  }
});

test("GET은 지금처럼 405(형식 검사보다 먼저)", async () => {
  const res = fakeRes();
  await handler({ method: "GET", headers: {} }, res);
  assert.equal(res.code, 405);
});

test("application/json(charset 포함) 요청은 형식 검사를 통과해 다음 검사로 감", async () => {
  for (const type of ["application/json", "application/json; charset=utf-8"]) {
    // 빈 질문 → 400 question is required: 형식 검사는 통과했고 질문 검사에서 멈춤(바깥 요청 없음)
    const { res, calls } = await callAsk({ "content-type": type }, { question: "", lang: "ko" });
    assert.equal(res.code, 400, type);
    assert.equal(res.body.error, "question is required");
    assert.deepEqual(calls, []);
  }
  const { res } = await callAsk({ "content-type": "application/json" }, { question: "가".repeat(201), lang: "ko" });
  assert.equal(res.code, 400);
  assert.equal(res.body.error, "question too long");
});

test("화면(askApi.askQuestion)은 Content-Type: application/json으로 보내고 서버 형식 검사를 통과", async () => {
  const originalFetch = globalThis.fetch;
  let sent = null;
  globalThis.fetch = async (url, init) => {
    sent = { url: String(url), init };
    return { ok: true, status: 200, json: async () => ({ mode: "none", answer: null, sources: [] }) };
  };
  try {
    const result = await askQuestion("휴학은 최대 몇 년이야?", "ko");
    assert.equal(result.mode, "none");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(sent.url, "/api/ask");
  assert.equal(sent.init.method, "POST");
  // Node 서버는 헤더 이름을 소문자로 받습니다.
  const headers = Object.fromEntries(Object.entries(sent.init.headers).map(([k, v]) => [k.toLowerCase(), v]));
  assert.equal(isJsonRequest({ headers }), true);
  assert.deepEqual(JSON.parse(sent.init.body), { question: "휴학은 최대 몇 년이야?", lang: "ko" });
});

test("eval 스크립트 3개는 /api/ask에 Content-Type: application/json을 보냄", () => {
  for (const file of ["eval.mjs", "eval-variants.mjs", "eval-repeat.mjs"]) {
    const source = readFileSync(new URL(`../scripts/${file}`, import.meta.url), "utf8");
    assert.match(source, /\/api\/ask/, `${file}: /api/ask 호출`);
    assert.match(source, /"Content-Type":\s*"application\/json"/, `${file}: JSON 형식 헤더`);
  }
});
