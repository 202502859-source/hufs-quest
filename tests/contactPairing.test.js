import { test } from "node:test";
import assert from "node:assert/strict";

import {
  unsupportedContacts,
  unsupportedContactPairs,
  sanitizeContactPairs
} from "../api/_lib/contactGuard.js";

const URL =
  "https://www.hufs.ac.kr/hufs/11159/subview.do";

const DOCS = [
  {
    id: "11159-20",
    title: "서울",
    url: URL,
    text: [
      "[서울 > 교무처]",
      "수업 | 2108, 2111",
      "학적 | 2112"
    ].join("\n")
  },
  {
    id: "11159-21",
    title: "서울",
    url: URL,
    text: [
      "[서울 > 학생ㆍ인재 개발처]",
      "학생지원 | 2133, 2134",
      "장학 | 2136, 2137, 2138",
      "장학팀 | 장학 팀장 | 2135"
    ].join("\n")
  }
];

test("정상 학적 내선 허용", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "학적 문의는 내선 2112입니다.",
      DOCS
    ),
    []
  );
});

test("학적과 학생지원 내선 혼동 차단", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "학적 문의는 내선 2133입니다.",
      DOCS
    ),
    [{
      kind: "extension",
      task: "학적",
      value: "2133"
    }]
  );
});

test("정상 학생지원 내선 2개 각각 허용", () => {
  for (const number of ["2133", "2134"]) {
    assert.deepEqual(
      unsupportedContactPairs(
        `학생지원 문의는 내선 ${number}입니다.`,
        DOCS
      ),
      []
    );
  }
});

test("정상 장학 내선 3개 각각 허용", () => {
  for (const number of ["2136", "2137", "2138"]) {
    assert.deepEqual(
      unsupportedContactPairs(
        `장학 문의는 내선 ${number}입니다.`,
        DOCS
      ),
      []
    );
  }
});

test("장학과 학적 내선 혼동 차단", () => {
  assert.equal(
    unsupportedContactPairs(
      "장학 문의는 내선 2112입니다.",
      DOCS
    ).length,
    1
  );
});

test("장학팀장 번호를 일반 장학 내선으로 사용하면 검출", () => {
  assert.equal(
    unsupportedContactPairs(
      "장학 문의는 내선 2135입니다.",
      DOCS
    ).length,
    1
  );
});

test("근거가 없는 경우 잘못된 연결로 단정하지 않음", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "학적 문의는 내선 2133입니다.",
      []
    ),
    []
  );
});

test("여러 업무가 섞인 문장은 단일 업무로 추정하지 않음", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "학적 및 장학 문의는 내선 2136입니다.",
      DOCS
    ),
    []
  );
});

test("일반 날짜와 학점은 내선으로 인식하지 않음", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "2027학년도 장학 기준은 12학점입니다.",
      DOCS
    ),
    []
  );
});

test("기존 근거 없는 010 번호 차단 유지", () => {
  assert.equal(
    unsupportedContacts(
      "담당자 휴대폰은 010-1234-5678입니다.",
      DOCS
    ).length,
    1
  );
});

test("근거 없는 접두번호 생성 차단 유지", () => {
  assert.equal(
    unsupportedContacts(
      "학적 문의는 02-2173-2112입니다.",
      DOCS
    ).length,
    1
  );
});

test("전화번호라고 표현한 잘못된 내선 검출", () => {
  assert.equal(
    unsupportedContactPairs(
      "학적 문의 전화번호는 2133입니다.",
      DOCS
    ).length,
    1
  );
});

test("서울 전체 전화번호의 잘못된 연결 검출", () => {
  assert.equal(
    unsupportedContactPairs(
      "학적 문의는 02-2173-2133입니다.",
      DOCS
    ).length,
    1
  );
});

test("서울 전체 전화번호의 정상 연결 허용", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "학적 문의는 02-2173-2112입니다.",
      DOCS
    ),
    []
  );
});

test("복수 내선 중 두 번째 잘못된 번호 검출", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "장학 문의는 내선 2136, 2112입니다.",
      DOCS
    ),
    [{
      kind: "extension",
      task: "장학",
      value: "2112"
    }]
  );
});

test("복수 정상 내선 허용", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "장학 문의는 내선 2136, 2137, 2138입니다.",
      DOCS
    ),
    []
  );
});

test("글로벌 연락처에 서울 내선 기준을 적용하지 않음", () => {
  assert.deepEqual(
    unsupportedContactPairs(
      "글로벌캠퍼스 장학 문의는 내선 4037입니다.",
      DOCS
    ),
    []
  );
});

test("전체 전화번호의 짝이 맞아도 기존 접두번호 검증 유지", () => {
  const answer = "학적 문의는 02-2173-2112입니다.";

  assert.deepEqual(
    unsupportedContactPairs(answer, DOCS),
    []
  );

  assert.equal(
    unsupportedContacts(answer, DOCS).length,
    1
  );
});

test("잘못된 연락처 문장만 안전 문구로 대체", () => {
  const answer = [
    "학적 문의는 내선 2133입니다.",
    "장학 문의는 내선 2136입니다."
  ].join("\n");

  assert.deepEqual(
    sanitizeContactPairs(answer, DOCS),
    {
      answer: [
        "정확한 문의처는 출처에서 확인해 주세요.",
        "장학 문의는 내선 2136입니다."
      ].join("\n"),
      replaced: 1
    }
  );
});

test("정상 답변은 공백과 줄바꿈까지 그대로 유지", () => {
  const answer =
    "학적 문의는 내선 2112입니다.\n\n장학 문의는 내선 2136입니다.";

  assert.deepEqual(
    sanitizeContactPairs(answer, DOCS),
    { answer, replaced: 0 }
  );
});

test("전체 전화번호 연결 오류도 문장 대체", () => {
  assert.deepEqual(
    sanitizeContactPairs(
      "학적 문의는 02-2173-2133입니다.",
      DOCS
    ),
    {
      answer: "정확한 문의처는 출처에서 확인해 주세요.",
      replaced: 1
    }
  );
});

test("복수 내선 중 잘못된 연결이 있으면 해당 문장 대체", () => {
  assert.deepEqual(
    sanitizeContactPairs(
      "장학 문의는 내선 2136, 2112입니다.",
      DOCS
    ),
    {
      answer: "정확한 문의처는 출처에서 확인해 주세요.",
      replaced: 1
    }
  );
});

test("문장을 대체해도 인용 번호 보존", () => {
  const result = sanitizeContactPairs(
    "학적 문의는 내선 2133입니다. [1]",
    DOCS
  );

  assert.equal(result.replaced, 1);
  assert.match(result.answer, /\[1\]/);
  assert.doesNotMatch(result.answer, /2133/);
});

test("잘못된 문장 두 개는 각각 대체", () => {
  const result = sanitizeContactPairs(
    "학적 문의는 내선 2133입니다.\n장학 문의는 내선 2112입니다.",
    DOCS
  );

  assert.equal(result.replaced, 2);
  assert.doesNotMatch(result.answer, /2133|2112/);
});

test("직접 근거가 없으면 정상 여부를 추정하지 않음", () => {
  const answer = "학적 문의는 내선 2133입니다.";

  assert.deepEqual(
    sanitizeContactPairs(answer, []),
    { answer, replaced: 0 }
  );
});

test("연락처와 무관한 학사 답변은 변경하지 않음", () => {
  const answer =
    "2027학년도 제1학기 개강일은 3월 2일입니다.";

  assert.deepEqual(
    sanitizeContactPairs(answer, DOCS),
    { answer, replaced: 0 }
  );
});

test("contact pairing API integration", async () => {
  const ENV = {
    ASK_IP_SALT: "test-salt",
    SUPABASE_URL: "https://db.example.test",
    SUPABASE_SERVICE_KEY: "test-service-key",
    CLOVA_API_KEY: "test-clova-key"
  };

  const saved = Object.fromEntries(
    Object.keys(ENV).map(
      k => [k, process.env[k]]
    )
  );

  Object.assign(process.env, ENV);

  const answers = [
    "학적 문의는 내선 2133입니다. [1]\n장학 문의는 내선 2136입니다. [2]",
    "학적 문의는 내선 2112입니다. [1]",
    "장학 문의는 내선 2136입니다. [2]",
    "담당자 휴대전화는 010-1234-5678입니다. [1]"
  ];

  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const originalError = console.error;

  const logs = [];

  let generationCalls = 0;
  let cacheWrites = 0;

  globalThis.fetch = async (url) => {
    const u = String(url);

    const json = body => ({
      ok: true,
      status: 200,
      json: async () => body
    });

    if (u.includes("/rpc/ask_hit")) {
      return json([{
        allowed: true,
        reason: null,
        retry_after: 0,
        minute_hits: 1,
        day_hits: 1,
        global_hits: 1
      }]);
    }

    if (u.includes("/rpc/get_answer_cache")) {
      return json([]);
    }

    if (u.includes("/rpc/set_answer_cache")) {
      cacheWrites += 1;
      return json(true);
    }

    if (u.includes("HCX-DASH-002")) {
      return json({
        result: {
          message: {
            content: '{"queries":["학사 연락처 문의"]}'
          },
          finishReason: "stop"
        }
      });
    }

    if (u.includes("/embedding/v2")) {
      return json({
        result: {
          embedding: [0.1]
        }
      });
    }

    if (u.includes("/rpc/match_chunks")) {
      return json(
        DOCS.map((doc, i) => ({
          ...doc,
          similarity: 0.8 - i * 0.01
        }))
      );
    }

    if (u.includes("HCX-005")) {
      generationCalls += 1;

      return json({
        result: {
          message: {
            content: answers.shift()
          },
          finishReason: "stop",
          usage: {
            promptTokens: 10,
            completionTokens: 5
          }
        }
      });
    }

    return {
      ok: false,
      status: 404,
      json: async () => ({})
    };
  };

  console.log = (...args) => {
    logs.push(args.join(" "));
  };

  console.error = () => {};

  try {
    const { default: handler } =
      await import("../api/ask.js");

    const call = async (question, ip) => {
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
        headers: {
          "x-forwarded-for": ip
        },
        body: {
          question,
          lang: "ko"
        }
      }, res);

      assert.equal(res.code, 200);
      return res.body;
    };

    const wrong = await call(
      "학적 및 장학 문의 전화번호",
      "203.0.113.201"
    );

    assert.equal(wrong.mode, "ai");

    assert.match(
      wrong.answer,
      /정확한 문의처는 출처에서 확인해 주세요/
    );

    assert.doesNotMatch(wrong.answer, /2133/);
    assert.match(wrong.answer, /2136/);

    assert.equal(cacheWrites, 0);
    assert.equal(generationCalls, 1);

    const firstLog = JSON.parse(logs.at(-1));

    assert.equal(firstLog.contactPairReplaced, 1);

    const correct = await call(
      "학적 문의 전화번호",
      "203.0.113.202"
    );

    assert.equal(correct.mode, "ai");
    assert.match(correct.answer, /2112/);
    assert.equal(cacheWrites, 1);

    const scholarship = await call(
      "장학 문의 전화번호",
      "203.0.113.203"
    );

    assert.equal(scholarship.mode, "ai");
    assert.match(scholarship.answer, /2136/);
    assert.equal(cacheWrites, 2);

    const mobile = await call(
      "담당자 전화번호",
      "203.0.113.204"
    );

    assert.equal(mobile.mode, "evidence");
    assert.doesNotMatch(
      mobile.answer,
      /010-1234-5678/
    );

    assert.equal(cacheWrites, 2);
    assert.equal(generationCalls, 4);

    assert.equal(
      /010-1234-5678|학적 문의|장학 문의/.test(
        logs.join("\n")
      ),
      false
    );

  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
    console.error = originalError;

    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
