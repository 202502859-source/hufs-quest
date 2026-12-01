import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler from "../api/ask.js";
import { resetMemoryLimit } from "../api/_lib/usageLimit.js";

const raw = JSON.parse(
  readFileSync(
    new URL("../data/chunks.json", import.meta.url),
    "utf8"
  )
);

const chunks = Array.isArray(raw)
  ? raw
  : raw.chunks ?? raw.rows;

const byId = new Map(
  chunks.map(doc => [doc.id, doc])
);

const ENV = {
  ASK_IP_SALT: "test-salt",
  ASK_EVAL_TOKEN: "test-eval-token",
  CLOVA_API_KEY: "test-clova-key",
  SUPABASE_URL: "https://db.example.test",
  SUPABASE_SERVICE_KEY: "test-service-key",
  CHUNKS_RPC: "match_chunks"
};

const CASES = [
  {
    name: "일반 이중전공",
    question: "이중전공 신청은 언제 해?",
    query: "일반 이중전공 신청 시기",
    ids: ["11384-01", "11384-10", "11254-03"],
    answer: "1학년 과정 종료 전에 신청합니다. [1]",
    lang: "ko"
  },
  {
    name: "4학년 수강취소 예외",
    question: "4학년인데 12학점 아래로 수강취소 가능해?",
    query: "4학년 수강취소 학점 예외",
    ids: ["11377-05"],
    answer: "4학년은 예외이지만 전체 과목을 취소할 수는 없습니다. [1]",
    lang: "ko"
  },
  {
    name: "일반휴학",
    question: "휴학 신청은 어떻게 해?",
    query: "일반휴학 신청 방법",
    ids: ["11387-01", "11387-04"],
    answer: "2월 또는 8월 초순경 종합정보시스템에서 신청합니다. [1]",
    lang: "ko"
  },
  {
    name: "일반복학",
    question: "일반복학은 언제 신청해?",
    query: "일반복학 신청 기간",
    ids: ["11387-09", "11387-11"],
    answer: "2월 또는 8월 초순경 소정의 접수기간에 신청합니다. [1]",
    lang: "ko"
  },
  {
    name: "교내장학금",
    question: "교내장학금은 어떻게 신청해?",
    query: "교내장학 신청 방법",
    ids: ["11393-01", "11395-01"],
    answer: "장학 종류별 신청 공지사항을 확인해야 합니다. [1]",
    lang: "ko"
  },
  {
    name: "졸업이수학점",
    question: "서울캠퍼스 비사범대 2025학번 졸업학점은?",
    query: "서울캠퍼스 2025학번 비사범대 졸업학점",
    ids: ["11373-01", "11391-01", "11390-01"],
    answer: "졸업학점은 126학점입니다. [1]",
    lang: "ko"
  },
  {
    name: "영어 일반휴학",
    question: "How do I apply for a leave of absence?",
    query: "일반휴학 신청 방법",
    ids: ["11387-01", "11387-04"],
    answer: "Apply through the university information system. [1]",
    lang: "en"
  },
  {
    name: "영어 후기 이중전공",
    question: "When can I apply for a late double major?",
    query: "후기 이중전공 신청 시기",
    ids: ["11384-10", "11384-01"],
    answer: "Applications are accepted in April. [1]",
    lang: "en"
  }
];

async function call(c) {
  const saved = Object.fromEntries(
    Object.keys(ENV).map(key => [
      key, process.env[key]
    ])
  );

  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;

  const seen = {
    rewrite: null,
    generation: null,
    embedding: [],
    unexpected: []
  };

  const docs = c.ids.map((id, i) => {
    const doc = byId.get(id);

    assert.ok(doc, `Missing source: ${id}`);

    return {
      ...doc,
      similarity: 0.90 - i * 0.01
    };
  });

  const json = body => ({
    ok: true,
    status: 200,
    json: async () => body
  });

  Object.assign(process.env, ENV);
  resetMemoryLimit();

  console.log = () => {};
  console.error = () => {};

  globalThis.fetch = async (url, init) => {
    const u = String(url);

    if (u.endsWith("/rpc/ask_hit")) {
      return json([
        { allowed: true, reason: null, retry_after: 0 }
      ]);
    }

    if (u.endsWith("/rpc/get_answer_cache")) {
      return json([]);
    }

    if (u.endsWith("/rpc/set_answer_cache")) {
      return json(null);
    }

    if (u.includes("HCX-DASH-002")) {
      seen.rewrite = JSON.parse(init.body);

      return json({
        result: {
          message: {
            content: JSON.stringify({
              queries: [c.query]
            })
          },
          finishReason: "stop"
        }
      });
    }

    if (u.includes("/embedding/v2")) {
      seen.embedding.push(JSON.parse(init.body));

      return json({
        result: { embedding: [0.1, 0.2] }
      });
    }

    if (u.endsWith("/rpc/match_chunks")) {
      return json(docs);
    }

    if (new URL(u).pathname === "/rest/v1/chunks") {
      return json(
        docs.map(doc => ({
          id: doc.id,
          collected_at: "2026-11-20T03:00:00Z"
        }))
      );
    }

    if (u.includes("HCX-005")) {
      seen.generation = JSON.parse(init.body);

      return json({
        result: {
          message: { content: c.answer },
          finishReason: "stop",
          usage: {
            promptTokens: 1000,
            completionTokens: 50
          }
        }
      });
    }

    seen.unexpected.push(u);

    throw new Error("unexpected fetch");
  };

  try {
    const res = {
      setHeader() {},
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
      headers: {
        "x-forwarded-for": "203.0.113.98",
        "x-ask-eval-token": ENV.ASK_EVAL_TOKEN
      },
      body: {
        question: c.question,
        lang: c.lang
      }
    }, res);

    assert.deepEqual(seen.unexpected, []);
    assert.equal(res.code, 200);

    assert.ok(seen.rewrite);
    assert.ok(seen.generation);

    return { seen, body: res.body, docs };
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

for (const c of CASES) {
  test(`제도 구분 API 연결: ${c.name}`, async () => {
    const { seen, body, docs } = await call(c);

    const rewrite = seen.rewrite.messages[0].content;
    const system = seen.generation.messages[0].content;
    const user = seen.generation.messages[1].content;

    assert.match(
      rewrite,
      /제도의 세부 유형과 예외 대상은 검색어에서도 유지/
    );

    assert.match(
      rewrite,
      /명시되지 않은 특수 제도나 신청 자격을 임의로 추가하지 않는다/
    );

    assert.equal(
      seen.rewrite.messages[1].content,
      c.question
    );

    assert.deepEqual(
      seen.embedding.map(item => item.text),
      [c.query]
    );

    if (c.lang === "ko") {
      assert.match(system, /페이지·소제목과 본문/);
      assert.match(system, /일반 제도의 근거를 우선/);
      assert.match(system, /예외와 그 제한 조건/);
      assert.match(system, /우선 선발 기준을 필수 지원 조건/);
      assert.match(system, /졸업이수학점, 학년별 수료학점/);
    } else {
      assert.match(system, /page title, section and source text/);
      assert.match(system, /prioritize the regular program/);
      assert.match(system, /exception and all its limitations/);
      assert.match(system, /priority criteria into mandatory/);
      assert.match(system, /academic-year completion credits/);
    }

    for (const doc of docs) {
      assert.ok(user.includes(doc.text));
    }

    assert.ok(user.includes(c.question));

    assert.equal(seen.generation.maxTokens, 400);
    assert.equal(seen.generation.temperature, 0);
    assert.equal(seen.generation.topP, 0.8);
    assert.equal(seen.generation.repetitionPenalty, 1.1);

    assert.equal(
      Object.hasOwn(seen.generation, "seed"),
      false
    );

    assert.equal(body.mode, "ai");
    assert.equal(body.debug.rpc, "match_chunks");

    assert.deepEqual(
      body.debug.retrieved.map(doc => doc.id),
      c.ids
    );
  });
}
