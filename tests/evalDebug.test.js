import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";

const ENV = {
  ASK_IP_SALT: "test-salt",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_SERVICE_KEY: "test-service-key",
  CLOVA_API_KEY: "test-clova-key",
  ASK_EVAL_TOKEN: "test-eval-token",
  CHUNKS_RPC: "match_chunks",
  RERANKER: "off",
};

const DOC = {
  id: "11387-03",
  title: "휴학 안내",
  url: "https://www.hufs.ac.kr/hufs/11387/subview.do",
  text: "휴학은 최대 3년까지 할 수 있습니다.",
  similarity: 0.9,
};

async function call({
  token,
  serverToken = "test-eval-token",
  scenario = "normal",
  override,
  trace = [],
  customQuestion,
  customAnswer,
} = {}) {
  const saved = Object.fromEntries(
    Object.keys(ENV).map((key) => [key, process.env[key]])
  );

  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;
  const unexpected = [];

  Object.assign(process.env, ENV);
  process.env.ASK_EVAL_TOKEN = serverToken;
  resetMemoryLimit();

  console.log = () => {};
  console.error = () => {};

  const question = customQuestion ?? (
    scenario === "empty"
      ? "zzzxxyyqq"
      : scenario === "keyword"
        ? "이중전공 신청 언제야?"
        : "휴학은 최대 몇 년이야?");

  const json = (body) => ({
    ok: true,
    status: 200,
    json: async () => body,
  });

  globalThis.fetch = async (url, init) => {
    const u = String(url);

    if (u.endsWith("/rpc/get_answer_cache")) {
      return json([]);
    }

    if (u.endsWith("/rpc/set_answer_cache")) {
      return json(null);
    }

    if (u.endsWith("/rpc/ask_hit")) {
      return json([
        { allowed: true, reason: null, retry_after: 0 }
      ]);
    }

    if (u.includes("HCX-DASH-002")) {
      trace.push({ type: "rewrite" });
      if (scenario === "rewrite_failure") {
        throw new Error("mock rewrite failure");
      }
      return json({
        result: {
          message: {
            content: JSON.stringify({ queries: [question] })
          }
        }
      });
    }

    if (u.includes("/embedding/v2")) {
      trace.push({ type: "embedding" });
      if (scenario === "keyword") {
        throw new Error("mock embedding failure");
      }

      return json({
        result: { embedding: [0.1, 0.2] }
      });
    }

    if (u.endsWith("/rpc/match_chunks")) {
      const body = JSON.parse(init.body);
      trace.push({
        type: "vector",
        count: body.match_count,
      });

      if (scenario.startsWith("rerank_")) {
        const docs = Array.from({ length: 12 }, (_, i) => ({
          ...DOC,
          id: `fixture-${i + 1}`,
          text: `${DOC.text} 시험용 근거 ${i + 1}`,
          similarity: 0.9 - i * 0.015,
        }));

        return json(docs.slice(0, body.match_count));
      }

      return json(scenario === "empty" ? [] : [DOC]);
    }

    if (u.includes("/api-tools/reranker")) {
      const body = JSON.parse(init.body);

      trace.push({
        type: "reranker",
        count: body.documents.length,
      });

      if (scenario === "rerank_failure") {
        return { ok: false, status: 503 };
      }

      return json({
        status: { code: "20000" },
        result: {
          citedDocuments: [
            { id: body.documents.at(-1).id }
          ],
          usage: { totalTokens: 100 }
        }
      });
    }

    if (new URL(u).pathname === "/rest/v1/chunks") {
      return json([
        {
          id: DOC.id,
          collected_at: "2026-11-20T03:00:00Z"
        }
      ]);
    }

    if (u.includes("HCX-005")) {
      trace.push({ type: "generation" });
      if (scenario === "failure") {
        throw new Error("mock generation failure");
      }

      let answer = "휴학은 최대 3년까지 가능합니다. [1]";

      if (scenario === "guard") {
        answer = "2099년 3월 2일입니다. [1]";
      }

      if (scenario === "keyword") {
        answer = "종합정보시스템에서 신청합니다. [1]";
      }

      return json({
        result: {
          message: { content: customAnswer ?? answer },
          finishReason: "stop"
        }
      });
    }

    unexpected.push(u);
    throw new Error("unexpected fetch");
  };

  try {
    const headers = {
      "x-forwarded-for": "203.0.113.99"
    };

    if (token !== undefined) {
      headers["x-ask-eval-token"] = token;
    }

    if (override !== undefined) {
      headers["x-eval-reranker"] = override;
    }

    const res = {
      headers: {},
      setHeader(k, v) {
        this.headers[k] = v;
      },
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      }
    };

    await handler({
      method: "POST",
      headers,
      body: { question, lang: "ko" }
    }, res);

    assert.deepEqual(unexpected, []);
    assert.equal(res.code, 200);

    return res.body;
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
    console.error = originalError;

    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }

    resetMemoryLimit();
  }
}

test("인증된 eval 요청은 검색 조각 ID와 점수를 반환", async () => {
  const result = await call({ token: ENV.ASK_EVAL_TOKEN });

  assert.equal(result.mode, "ai");
  assert.deepEqual(result.debug, {
    reranker: {
      enabled: false,
      status: "off",
      candidateCount: 0,
      candidateIds: [],
      selectedIds: [],
      ms: 0,
      usage: null,
    },
    rewriteSuccess: true,
    rewriteFormat: "json",
    retrievalMethod: "vector",
    retrievalMethods: ["vector"],
    rpc: "match_chunks",
    generationStatus: "success",
    fallbackReason: null,
    finishReason: "stop",
    fallbackIds: [],
    seed: 42,
    retrieved: [{ id: DOC.id, score: 0.9, method: "vector" }]
  });
});

test("일반 사용자 응답 구조는 기존과 동일", async () => {
  const result = await call();

  assert.equal(result.mode, "ai");
  assert.deepEqual(
    Object.keys(result).sort(),
    ["answer", "mode", "sources"]
  );
});

test("잘못된 eval 토큰에는 debug 미반환", async () => {
  const result = await call({ token: "wrong-token" });
  assert.equal(result.mode, "ai");
  assert.equal(Object.hasOwn(result, "debug"), false);
});

test("서버 eval 토큰 미설정 시 debug 미반환", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    serverToken: ""
  });

  assert.equal(result.mode, "ai");
  assert.equal(Object.hasOwn(result, "debug"), false);
});

test("검색 결과가 없으면 retrieved 빈 배열", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "empty"
  });

  assert.equal(result.mode, "none");
  assert.deepEqual(result.debug.retrieved, []);
  assert.equal(result.debug.generationStatus, "skipped");
  assert.equal(result.debug.fallbackReason, "no_documents");
  assert.equal(result.debug.seed, null);
});

test("날짜 검증 실패 시에도 검색 조각 정보 유지", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "guard"
  });

  assert.equal(result.mode, "none");
  assert.deepEqual(result.debug.retrieved, [
    { id: DOC.id, score: 0.9, method: "vector" }
  ]);
});

test("답변 생성 실패 시에도 검색 조각 정보 유지", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "failure"
  });

  assert.equal(result.mode, "evidence");
  assert.deepEqual(result.debug.retrieved, [
    { id: DOC.id, score: 0.9, method: "vector" }
  ]);
});

test("키워드 검색 조각의 점수는 null", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "keyword"
  });

  assert.ok(result.debug.retrieved.length > 0);

  for (const doc of result.debug.retrieved) {
    assert.ok(doc.id.startsWith("kb:"));
    assert.equal(doc.score, null);
    assert.equal(doc.method, "keyword");
  }
});

test("일반 요청의 검색 실패 및 fallback에도 debug 미반환", async () => {
  for (const scenario of ["empty", "guard", "failure", "keyword"]) {
    const result = await call({ scenario });
    assert.equal(Object.hasOwn(result, "debug"), false);
  }
});


test("검색어 변환 실패와 원래 질문 검색을 구분", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "rewrite_failure"
  });
  assert.equal(result.debug.rewriteSuccess, false);
  assert.equal(result.debug.rewriteFormat, "none");
  assert.equal(result.debug.retrievalMethod, "vector");
});

test("생성 실패와 원문 대체 이유를 기록", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "failure"
  });
  assert.equal(result.mode, "evidence");
  assert.equal(result.debug.generationStatus, "failed");
  assert.equal(result.debug.fallbackReason, "generation_error");
  assert.deepEqual(result.debug.fallbackIds, [DOC.id]);
});

test("날짜 검증 차단과 생성 실패를 구분", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "guard"
  });
  assert.equal(result.mode, "none");
  assert.equal(result.debug.generationStatus, "success");
  assert.equal(result.debug.fallbackReason, "ungrounded-date");
});

test("벡터 실패 후 키워드 검색을 기록", async () => {
  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "keyword"
  });
  assert.equal(result.debug.retrievalMethod, "keyword");
  assert.deepEqual(result.debug.retrievalMethods, ["keyword"]);
});


test("OFF는 기존 벡터 후보 6개와 최종 근거 4개 유지", async () => {
  const trace = [];

  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "rerank_success",
    override: "off",
    trace
  });

  assert.equal(result.mode, "ai");
  assert.equal(result.debug.reranker.status, "off");
  assert.equal(result.debug.retrieved.length, 4);
  assert.equal(trace.find(x => x.type === "vector").count, 6);
  assert.equal(trace.filter(x => x.type === "reranker").length, 0);
});

test("ON은 후보 12개를 검색하고 선택 근거를 우선 배치", async () => {
  const trace = [];

  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "rerank_success",
    override: "on",
    trace
  });

  assert.equal(result.mode, "ai");
  assert.equal(result.debug.reranker.status, "success");
  assert.equal(result.debug.reranker.candidateCount, 12);
  assert.equal(result.debug.retrieved.length, 6);
  assert.equal(result.debug.retrieved[0].id, "fixture-12");
  assert.equal(trace.find(x => x.type === "vector").count, 12);
  assert.equal(trace.filter(x => x.type === "reranker").length, 1);
  assert.equal(trace.find(x => x.type === "reranker").count, 12);
});

test("리랭커 API 실패 시 기존 OFF 근거와 동일", async () => {
  const off = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "rerank_success",
    override: "off"
  });

  const on = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "rerank_failure",
    override: "on"
  });

  assert.equal(on.mode, off.mode);
  assert.equal(on.answer, off.answer);
  assert.equal(on.debug.reranker.status, "request_error");
  assert.deepEqual(on.debug.retrieved, off.debug.retrieved);
});

test("미인증 요청은 리랭커 ON 헤더 무시", async () => {
  const trace = [];

  const result = await call({
    token: "wrong-token",
    scenario: "rerank_success",
    override: "on",
    trace
  });

  assert.equal(result.mode, "ai");
  assert.equal(Object.hasOwn(result, "debug"), false);
  assert.equal(trace.find(x => x.type === "vector").count, 6);
  assert.equal(trace.filter(x => x.type === "reranker").length, 0);
});

test("키워드 대체 검색에서는 리랭커 호출 생략", async () => {
  const trace = [];

  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "keyword",
    override: "on",
    trace
  });

  assert.equal(result.debug.retrievalMethod, "keyword");
  assert.equal(result.debug.reranker.status, "skipped");
  assert.equal(trace.filter(x => x.type === "reranker").length, 0);
});

test("리랭커 ON에서도 학사일정 우선 근거 보존", async () => {
  const options = {
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "rerank_success",
    customQuestion: "2027년 1학기 개강일이 언제야?",
    customAnswer: "2027년 3월 2일입니다. [1]"
  };

  const off = await call({
    ...options,
    override: "off"
  });

  const on = await call({
    ...options,
    override: "on"
  });

  assert.equal(off.mode, "ai");
  assert.equal(on.mode, "ai");
  assert.equal(on.debug.reranker.status, "success");

  assert.ok(off.debug.retrieved[0].id);
  assert.ok(!off.debug.retrieved[0].id.startsWith("fixture-"));

  assert.deepEqual(
    on.debug.retrieved[0],
    off.debug.retrieved[0]
  );
});

test("미수집 학년도는 리랭커 ON에서도 조기 반환", async () => {
  const trace = [];

  const result = await call({
    token: ENV.ASK_EVAL_TOKEN,
    scenario: "rerank_success",
    customQuestion: "2099학년도 1학기 개강일이 언제야?",
    override: "on",
    trace
  });

  assert.equal(result.mode, "none");
  assert.deepEqual(trace, []);
});
