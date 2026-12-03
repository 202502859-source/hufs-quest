import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import handler from "../api/ask.js";
import { narrowCreditQueries, isGraduationCreditQuestion } from "../api/_lib/decompose.js";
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
    name: "교외장학금 공개선발과 학교추천",
    question: "교외장학금은 어떻게 신청해?",
    query: "교외장학금 신청 방법",
    ids: ["11395-01", "11393-06"],
    answer: "공개선발은 해당 장학재단에 신청하고 재단이 선발합니다. [1] 학교추천은 학교 장학 담당 부서에서 신청을 접수하고 추천한 뒤 해당 재단이 최종 선발합니다. [1]",
    lang: "ko"
  },
  {
    name: "영어 교외장학금 신청 방법",
    question: "How do I apply for external scholarships?",
    query: "교외장학금 신청 방법",
    ids: ["11395-01", "11393-06"],
    answer: "For open selection, apply to the scholarship foundation, which selects the recipients. [1] For university recommendation, apply through the university scholarship office for a recommendation, and the foundation makes the final selection. [1]",
    lang: "en"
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
  },
  // 12/1 야간 평가 나빠진 문항 1(종헌 대리 수정): 검색어 정리가 졸업요건 · 수료학점으로 옮겨 가도 졸업학점으로 검색해야 함
  {
    name: "졸업 학점 질문은 졸업학점 검색어",
    question: "2025학번 졸업하려면 몇 학점 필요해?",
    rewriteOut: "2025학번 졸업요건 수료학점",
    query: "2025학번 졸업학점",
    ids: ["11373-01", "11373-02"],
    answer: "2025학년도 이후 입학생의 졸업학점 합계는 126학점입니다. [1]",
    lang: "ko"
  },
  {
    name: "수료 질문은 수료학점 검색어 유지",
    question: "2학년 수료하려면 몇 학점 필요해?",
    rewriteOut: "2학년 수료학점",
    query: "2학년 수료학점",
    ids: ["11391-01"],
    answer: "126학점 졸업자 기준 2학년 수료학점은 63학점 이상입니다. [1]",
    lang: "ko"
  },
  // 12/1 야간 평가 나빠진 문항 2(core C12 한영혼합, 종헌 대리 수정): 한글이 섞여 한국어 지시문으로 답함.
  // 영어 제도명 뒤 한국어 병기 · 근거 없는 시기 설명 금지 지시가 들어가야 함
  {
    name: "한영혼합 double major · minor 신청 시기",
    question: "double major랑 minor는 각각 언제 신청해?",
    query: "이중전공 부전공 신청 시기",
    ids: ["11384-01", "11385-01"],
    answer: "Double Major(이중전공)와 Minor(부전공)는 각각 1학년 과정 종료 전에 신청합니다. [1] [2]",
    lang: "ko"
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
              queries: [c.rewriteOut ?? c.query]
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
        "content-type": "application/json",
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

    assert.match(
      rewrite,
      /'수료학점'·'학년별 수료'는 질문에 '수료'가 있을 때만/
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
      assert.match(system, /공개선발과 학교추천을 각각 명시/);
      assert.match(system, /각 신청 경로와 최종 선발 주체/);
      assert.match(system, /예외와 그 제한 조건/);
      assert.match(system, /우선 선발 기준을 필수 지원 조건/);
      assert.match(system, /졸업이수학점, 학년별 수료학점/);
      assert.match(system, /영어 제도 이름\(double major, minor 등\)이 있으면 답에서 그 이름 뒤에 한국어 제도명을 괄호로/);
      assert.match(system, /Double Major\(이중전공\), Minor\(부전공\)/);
      assert.match(system, /질문에 없고 \[자료\]에도 없는 시기·학년·자격 설명/);
    } else {
      assert.match(system, /page title, section and source text/);
      assert.match(system, /prioritize the regular program/);
      assert.match(system, /both open selection and university recommendation/);
      assert.match(system, /where to apply and who makes the final selection/);
      assert.match(system, /exception and all its limitations/);
      assert.match(system, /priority criteria into mandatory/);
      assert.match(system, /academic-year completion credits/);
      assert.match(system, /Korean name in parentheses right after the English name/);
      assert.match(system, /Double Major\(이중전공\), Minor\(부전공\)/);
      assert.match(system, /Do not add timing, eligibility or other conditions that the question does not ask about and the sources do not state/);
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

// 검색어 좁히기 순수 함수(종헌 대리 수정, 12/1 야간 평가 나빠진 문항 1)
test("졸업 학점 질문: 수료 · 졸업요건 검색어를 졸업학점으로 좁힘", () => {
  const q = "2025학번 졸업하려면 몇 학점 필요해?";
  assert.equal(isGraduationCreditQuestion(q), true);
  assert.deepEqual(narrowCreditQueries(q, ["2025학번 졸업요건 수료학점"]), ["2025학번 졸업학점"]);
  assert.deepEqual(narrowCreditQueries(q, ["2025학번 학년별 수료학점"]), ["2025학번 졸업학점"]);
  assert.deepEqual(narrowCreditQueries(q, ["2025학번 졸업학점"]), ["2025학번 졸업학점"]);
  assert.deepEqual(narrowCreditQueries("졸업에 학점 필요한 거 얼마야?", ["졸업 이수 학점"]), ["졸업 이수 학점"]);
});

test("수료 질문: 수료학점 검색어를 그대로 둠", () => {
  const q = "2학년 수료하려면 몇 학점 필요해?";
  assert.equal(isGraduationCreditQuestion(q), false);
  assert.deepEqual(narrowCreditQueries(q, ["2학년 수료학점"]), ["2학년 수료학점"]);
  assert.deepEqual(narrowCreditQueries("졸업이랑 수료 학점 차이가 뭐야?", ["졸업학점", "수료학점"]), ["졸업학점", "수료학점"]);
});

test("졸업요건을 직접 묻거나 학점과 무관한 질문은 졸업요건 검색어 유지", () => {
  assert.deepEqual(narrowCreditQueries("졸업요건이 뭐야?", ["졸업요건"]), ["졸업요건"]);
  assert.deepEqual(narrowCreditQueries("졸업 요건 학점이 몇 학점이야?", ["졸업요건 학점"]), ["졸업요건 학점"]);
  assert.deepEqual(narrowCreditQueries("휴학은 최대 몇 년이야?", ["휴학 최대 기간"]), ["휴학 최대 기간"]);
  assert.equal(narrowCreditQueries("졸업학점은?", null), null);
});
