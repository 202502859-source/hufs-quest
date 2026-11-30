import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCacheKey } from "../api/_lib/answerCache.js";

import {
  rerankerEnabled,
  rerankCandidates,
  selectRerankedDocs,
  rerankDocs
} from "../api/_lib/reranker.js";

const docs = Array.from({ length: 12 }, (_, i) => ({
  id: `test-${i + 1}`,
  title: "Test",
  url: `https://example.test/${i + 1}`,
  text: `Fixture ${i + 1}`
}));

const baseline = docs.slice(0, 4);

test("기본값은 OFF", () => {
  assert.equal(rerankerEnabled({ env: "" }), false);
});

test("환경 변수 on 활성화", () => {
  assert.equal(rerankerEnabled({ env: "on" }), true);
});

test("미인증 요청은 override 무시", () => {
  assert.equal(rerankerEnabled({
    env: "off",
    override: "on"
  }), false);
});

test("인증된 eval 요청만 override 허용", () => {
  assert.equal(rerankerEnabled({
    env: "off",
    evalMode: true,
    override: "on"
  }), true);
});

test("인증된 eval 요청은 끌 수 있음", () => {
  assert.equal(rerankerEnabled({
    env: "on",
    evalMode: true,
    override: "off"
  }), false);
});

test("후보 중복 제거 및 12개 제한", () => {
  assert.deepEqual(
    rerankCandidates(baseline, [docs, docs]),
    docs
  );
});

test("인용된 문서 우선 및 원본 보존", () => {
  const result = selectRerankedDocs(docs, [
    { id: "doc9", doc: "잘못된 본문" },
    { id: "doc7" }
  ]);

  assert.equal(result[0], docs[8]);
  assert.equal(result[1], docs[6]);
  assert.equal(result.length, 6);
});

test("빈 인용은 실패로 처리", () => {
  assert.equal(selectRerankedDocs(docs, []), null);
});

test("알 수 없는 ID 차단", () => {
  assert.equal(selectRerankedDocs(docs, [
    { id: "unknown" }
  ]), null);
});

test("중복 인용 제거", () => {
  const result = selectRerankedDocs(docs, [
    { id: "doc9" },
    { id: "doc9" }
  ]);

  assert.equal(result.length, 6);
  assert.equal(result.filter(d => d === docs[8]).length, 1);
});

test("정상 API 응답", async () => {
  const result = await rerankDocs(
    "시험 질문",
    docs,
    baseline,
    {
      apiKey: "mock",
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          status: { code: "20000" },
          result: {
            citedDocuments: [{ id: "doc10" }],
            usage: { totalTokens: 100 }
          }
        })
      })
    }
  );

  assert.equal(result.status, "success");
  assert.equal(result.docs[0], docs[9]);
  assert.equal(result.usage.totalTokens, 100);
});

test("API 오류 시 기존 근거 반환", async () => {
  const result = await rerankDocs(
    "시험 질문", docs, baseline,
    {
      apiKey: "mock",
      fetchImpl: async () => ({ ok: false })
    }
  );

  assert.equal(result.status, "request_error");
  assert.equal(result.docs, baseline);
});

test("2초 제한 동작의 단축 모의 시험", async () => {
  const result = await rerankDocs(
    "시험 질문", docs, baseline,
    {
      apiKey: "mock",
      timeoutMs: 10,
      fetchImpl: () => new Promise(() => {})
    }
  );

  assert.equal(result.status, "timeout");
  assert.equal(result.docs, baseline);
});

test("빈 인용 응답은 기존 근거 반환", async () => {
  const result = await rerankDocs(
    "시험 질문", docs, baseline,
    {
      apiKey: "mock",
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          status: { code: "20000" },
          result: { citedDocuments: [] }
        })
      })
    }
  );

  assert.equal(result.status, "invalid_selection");
  assert.equal(result.docs, baseline);
});


test("리랭커 ON/OFF 캐시 키 분리", () => {
  assert.notEqual(
    buildCacheKey("시험 질문", "ko", true),
    buildCacheKey("시험 질문", "ko", false)
  );
});

test("기본 캐시 키와 OFF는 동일", () => {
  assert.equal(
    buildCacheKey("시험 질문", "ko"),
    buildCacheKey("시험 질문", "ko", false)
  );
});
