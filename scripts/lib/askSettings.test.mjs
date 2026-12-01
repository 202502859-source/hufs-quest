// api/ask.js 검색 설정 읽기 · 검색 요약 테스트(API 호출 없음).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readAskSettings, applyGap, onPage, summarizeRetrieval } from "./askSettings.mjs";

const source = readFileSync(new URL("../../api/ask.js", import.meta.url), "utf8");

test("api/ask.js에서 검색 설정을 읽는다(값을 따로 적어 두지 않음)", () => {
  const s = readAskSettings(source);
  for (const key of ["matchCount", "minSimilarity", "similarityGap", "rewriteMaxTokens"]) {
    assert.ok(Number.isFinite(s[key]) && s[key] > 0, key);
  }
  assert.ok(Number.isInteger(s.matchCount));
  assert.ok(s.minSimilarity < 1 && s.similarityGap < 1);
  assert.match(s.rewriteModel, /^HCX-/);
  assert.ok(s.rewriteSystem.includes("검색어"));
  assert.ok(s.rewriteSystem.includes('{"queries"'));
});

test("소스의 값이 바뀌면 바뀐 값을 읽고, 이름이 없으면 멈춘다", () => {
  const changed = source.replace(/^const MIN_SIMILARITY = [0-9.]+;/m, "const MIN_SIMILARITY = 0.61;").replace(/^const MATCH_COUNT = \d+;/m, "const MATCH_COUNT = 9;");
  const s = readAskSettings(changed);
  assert.equal(s.minSimilarity, 0.61);
  assert.equal(s.matchCount, 9);
  assert.throws(() => readAskSettings(source.replace("const SIMILARITY_GAP", "const GAP")), /SIMILARITY_GAP/);
  assert.throws(() => readAskSettings(source.replace("const REWRITE_SYSTEM = [", "const REWRITE = [")), /REWRITE_SYSTEM/);
});

test("REWRITE_SYSTEM에 문자열이 아닌 줄이 있으면 실행하지 않는다", () => {
  const bad = source.replace('const REWRITE_SYSTEM = [\n', 'const REWRITE_SYSTEM = [\n  process.exit(1),\n');
  assert.throws(() => readAskSettings(bad), /문자열이 아닌/);
});

test("유사도 차이 거르기: 1등보다 gap 넘게 낮은 조각을 빼고 개수 상한을 지킨다", () => {
  const rows = [{ id: "a", similarity: 0.7 }, { id: "b", similarity: 0.65 }, { id: "c", similarity: 0.6 }, { id: "d", similarity: 0.5 }];
  assert.deepEqual(applyGap(rows, { similarityGap: 0.08, matchCount: 6 }).map((r) => r.id), ["a", "b"]);
  assert.deepEqual(applyGap(rows, { similarityGap: 0.5, matchCount: 3 }).map((r) => r.id), ["a", "b", "c"]);
  assert.deepEqual(applyGap(null, { similarityGap: 0.08, matchCount: 6 }), []);
});

test("정답 페이지 판정: 주소 또는 id 앞부분", () => {
  assert.equal(onPage({ id: "11384-03", url: "https://www.hufs.ac.kr/hufs/11384/subview.do" }, ["11384"]), true);
  assert.equal(onPage({ id: "11384-03" }, ["11384"]), true);
  assert.equal(onPage({ id: "113840-01" }, ["11384"]), false);
  assert.equal(onPage({ id: "11254-03", url: "https://www.hufs.ac.kr/hufs/11254/subview.do" }, ["11384", "11385"]), false);
});

test("검색 요약: 근거 개수 · 정답 등수 · 엉뚱한 조각 수", () => {
  const lists = [
    [{ id: "11254-03" }, { id: "11384-03" }, { id: "11384-01" }],
    [{ id: "11385-01" }, { id: "11384-03" }],
  ];
  // core 문항: 정답 조각 id의 등수(하위 질문 중 가장 좋은 등수)
  assert.deepEqual(summarizeRetrieval(lists, { evidenceIds: ["11384-03"], pages: ["11384", "11385"] }), {
    count: 4, rank: 2, rankBasis: "조각", offTarget: 1, ids: [["11254-03", "11384-03", "11384-01"], ["11385-01", "11384-03"]],
  });
  // 기존 문항: 정답 페이지 조각 가운데 가장 높은 등수
  const legacy = summarizeRetrieval(lists, { pages: ["11385"] });
  assert.equal(legacy.rank, 1);
  assert.equal(legacy.rankBasis, "페이지");
  assert.equal(legacy.offTarget, 3);
  // 못 찾으면 null, 범위 밖 문항(pages 없음)은 엉뚱한 조각 수를 세지 않음
  assert.equal(summarizeRetrieval(lists, { evidenceIds: ["x-01"], pages: ["11384"] }).rank, null);
  assert.equal(summarizeRetrieval([[]], {}).offTarget, null);
});
